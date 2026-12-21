const fs = require("fs");
const path = require("path");
const { pipeline } = require("stream/promises");
const live = require("../lib/live");
const { liveLink } = require("../lib/publicUrl");
const { liveDir } = require("../lib/storage");

const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,200}$/;

const wrap = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) res.status(500).json({ error: "Internal server error" });
  }
};

const createRun = wrap(async (req, res) => {
  const { name, project, type } = req.body || {};
  if (!name) return res.status(400).json({ error: "name is required" });
  const run = await live.createRun({ name, project, type });
  res.status(201).json({ ...run, live_url: liveLink(req, run.id) });
});

const listRuns = wrap(async (req, res) => {
  res.json(await live.listRuns());
});

const getRun = wrap(async (req, res) => {
  const snap = await live.snapshot(req.params.id);
  if (!snap) return res.status(404).json({ error: "Run not found" });
  res.json(snap);
});

const streamList = (req, res) => live.subscribeList(res);

const streamRun = wrap(async (req, res) => {
  const info = await live.runInfo(req.params.id);
  if (!info) return res.status(404).json({ error: "Run not found" });
  live.subscribeRun(req.params.id, res);
  res.write(`event: snapshot\ndata: ${JSON.stringify(info)}\n\n`);
});

// GET /live/:id/tests?offset=0&limit=50&status=failed&q=login
const listTests = wrap(async (req, res) => {
  const page = await live.listTests(req.params.id, req.query);
  if (!page) return res.status(404).json({ error: "Run not found" });
  res.json(page);
});

// GET /live/:id/tests/:uuid
const getTest = wrap(async (req, res) => {
  const test = await live.getTest(req.params.id, req.params.uuid);
  if (!test) return res.status(404).json({ error: "Test not found" });
  res.json(test);
});

const putFile = wrap(async (req, res) => {
  const { id, name } = req.params;
  if (!SAFE_NAME.test(name)) return res.status(400).json({ error: "Invalid file name" });

  const run = await live.getRun(id);
  if (!run) return res.status(404).json({ error: "Run not found" });
  if (run.status !== "running") return res.status(409).json({ error: "Run is not active" });

  const dir = liveDir(id);
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, name);
  const tmp = `${target}.part`;
  await pipeline(req, fs.createWriteStream(tmp));
  fs.renameSync(tmp, target);

  await live.onFile(id, name);
  res.status(204).end();
});

const getFile = (req, res) => {
  const { id, name } = req.params;
  if (!SAFE_NAME.test(name)) return res.status(400).end();
  res.sendFile(path.join(liveDir(id), name), (err) => {
    if (err && !res.headersSent) res.status(404).end();
  });
};

const heartbeat = wrap(async (req, res) => {
  const ok = await live.heartbeat(req.params.id);
  res.status(ok ? 204 : 409).end();
});

const finishRun = wrap(async (req, res) => {
  const status = req.body?.status === "aborted" ? "aborted" : "finished";
  const run = await live.finishRun(req.params.id, status);
  if (!run) return res.status(404).json({ error: "Run not found" });
  res.json(run);
});

const deleteRun = wrap(async (req, res) => {
  await live.deleteRun(req.params.id);
  res.json({ message: "Run deleted" });
});

module.exports = {
  createRun,
  listRuns,
  getRun,
  streamList,
  streamRun,
  listTests,
  getTest,
  putFile,
  getFile,
  finishRun,
  heartbeat,
  deleteRun,
};

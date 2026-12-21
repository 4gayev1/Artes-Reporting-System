const fs = require("fs");
const path = require("path");
const { v4: uuidv4 } = require("uuid");
const pool = require("../db/db");
const { dirs, liveDir, rmQuiet } = require("./storage");

const STALE_MINUTES = 15; // running run with no traffic for this long becomes "aborted" (clients without heartbeat)
const HEARTBEAT_STALE_SECONDS = 120; // clients that send a heartbeat (every 30 s): a missing one means the job is gone
const KEEP_HOURS = 24; // finished runs without an uploaded report are kept this long

// runId -> Map(testUuid -> summary)
const tests = new Map();
// runId -> Map(testUuid -> attachments created in Before/After hooks)
// allure-cucumberjs stores those in a separate *-container.json, not in the test result.
const fixtures = new Map();
// runId -> Map(testUuid -> { message, trace, name }) of a Before/After hook that failed
const hookErrors = new Map();
// runId -> Set(res)
const runSubs = new Map();
// Set(res) for the run list
const listSubs = new Set();

async function migrate() {
  for (let i = 0; i < 30; i++) {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS live_runs (
          id          UUID PRIMARY KEY,
          name        VARCHAR(255) NOT NULL,
          project     VARCHAR(100) DEFAULT 'other',
          type        VARCHAR(50)  DEFAULT 'other',
          status      VARCHAR(20)  DEFAULT 'running',
          started_at  TIMESTAMP DEFAULT NOW(),
          updated_at  TIMESTAMP DEFAULT NOW(),
          finished_at TIMESTAMP,
          report_id   UUID
        );`);
      await pool.query("ALTER TABLE live_runs ADD COLUMN IF NOT EXISTS heartbeat_at TIMESTAMP");
      return;
    } catch (err) {
      if (i === 29) throw err;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

// ---- summaries -------------------------------------------------------------

function labelValues(labels, name) {
  return (labels || []).filter((l) => l.name === name).map((l) => l.value);
}

function withSize(a, dir) {
  let size = null;
  try {
    if (dir) size = fs.statSync(path.join(dir, a.source)).size;
  } catch {
    /* not uploaded yet */
  }
  return { name: a.name, source: a.source, type: a.type, size };
}

/**
 * Steps as a tree, like Allure shows them. Allure wraps every attachment in a
 * step of its own (same name, no status): those are marked `attachment` so the
 * page shows them as attachment rows under the step that made them.
 */
function stepTree(steps, dir, budget, depth = 0) {
  const out = [];
  for (const st of steps || []) {
    if (budget.left <= 0) break;
    budget.left--;
    const node = { name: st.name, status: st.status || null, start: st.start || null, stop: st.stop || null };
    const atts = (st.attachments || []).map((x) => withSize(x, dir));
    const children = depth < 8 ? stepTree(st.steps, dir, budget, depth + 1) : [];
    if (atts.length) node.attachments = atts;
    if (children.length) node.steps = children;
    if (!st.status && !children.length && atts.length) node.attachment = true;
    out.push(node);
  }
  return out;
}

function collectAttachments(node, out = []) {
  for (const a of node?.attachments || []) {
    out.push({ name: a.name, source: a.source, type: a.type });
  }
  for (const step of node?.steps || []) collectAttachments(step, out);
  return out;
}

function mergeAttachments(...lists) {
  const seen = new Set();
  const out = [];
  for (const list of lists) {
    for (const a of list || []) {
      if (!a.source || seen.has(a.source)) continue;
      seen.add(a.source);
      out.push(a);
    }
  }
  return out.slice(0, 100);
}

function summarize(file, json, hookAttachments = [], hookError = null, dir = null) {
  const attachments = mergeAttachments(json.attachments, hookAttachments).map((x) => withSize(x, dir));

  return {
    uuid: json.uuid || file.replace(/-result\.json$/, ""),
    name: json.name || json.fullName || file,
    fullName: json.fullName || null,
    status: json.status || "unknown",
    start: json.start || null,
    stop: json.stop || null,
    feature: labelValues(json.labels, "feature")[0] || labelValues(json.labels, "suite")[0] || null,
    tags: labelValues(json.labels, "tag"),
    message: (json.statusDetails?.message || (hookError && `${hookError.name} hook failed: ${hookError.message}`))?.slice(0, 2000) || null,
    trace: (json.statusDetails?.trace || hookError?.trace)?.slice(0, 4000) || null,
    steps: stepTree(json.steps, dir, { left: 600 }),
    attachments,
  };
}

function counts(map) {
  const c = { passed: 0, failed: 0, broken: 0, skipped: 0, unknown: 0, total: 0 };
  for (const t of map.values()) {
    c[t.status in c ? t.status : "unknown"]++;
    c.total++;
  }
  return c;
}

/** Remember the attachments hooks created for each test of this container. */
function readContainer(runId, container) {
  const atts = [];
  let error = null;
  for (const [kind, list] of [["Before", container.befores], ["After", container.afters]]) {
    for (const fx of list || []) {
      collectAttachments(fx, atts);
      if (!error && (fx.status === "broken" || fx.status === "failed") && fx.statusDetails?.message) {
        error = { name: kind, message: fx.statusDetails.message, trace: fx.statusDetails.trace };
      }
    }
  }
  if (error) {
    if (!hookErrors.has(runId)) hookErrors.set(runId, new Map());
    for (const child of container.children || []) hookErrors.get(runId).set(child, error);
  }
  if (!fixtures.has(runId)) fixtures.set(runId, new Map());
  const byTest = fixtures.get(runId);
  for (const child of container.children || []) {
    byTest.set(child, mergeAttachments(byTest.get(child), atts));
  }
  return container.children || [];
}

function loadTests(runId) {
  if (tests.has(runId)) return tests.get(runId);
  const map = new Map();
  const dir = liveDir(runId);
  if (fs.existsSync(dir)) {
    const names = fs.readdirSync(dir);
    for (const f of names.filter((n) => n.endsWith("-container.json"))) {
      try {
        readContainer(runId, JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
      } catch {
        /* partially written file, ignored */
      }
    }
    for (const f of names) {
      if (!f.endsWith("-result.json")) continue;
      try {
        const json = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
        const s = summarize(f, json, fixtures.get(runId)?.get(json.uuid), hookErrors.get(runId)?.get(json.uuid), dir);
        map.set(s.uuid, s);
      } catch {
        /* partially written file, ignored */
      }
    }
  }
  tests.set(runId, map);
  return map;
}

// ---- pub/sub ---------------------------------------------------------------

function send(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function publishRun(runId, event, data) {
  for (const res of runSubs.get(runId) || []) send(res, event, data);
}

function publishList(event, data) {
  for (const res of listSubs) send(res, event, data);
}

function sseHeaders(res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.write("retry: 3000\n\n");
}

function subscribeRun(runId, res) {
  sseHeaders(res);
  if (!runSubs.has(runId)) runSubs.set(runId, new Set());
  runSubs.get(runId).add(res);
  res.on("close", () => runSubs.get(runId)?.delete(res));
}

function subscribeList(res) {
  sseHeaders(res);
  listSubs.add(res);
  res.on("close", () => listSubs.delete(res));
}

setInterval(() => {
  for (const set of [listSubs, ...runSubs.values()]) {
    for (const res of set) res.write(": ping\n\n");
  }
}, 15000).unref();

// ---- operations ------------------------------------------------------------

async function getRun(id) {
  const { rows } = await pool.query("SELECT * FROM live_runs WHERE id = $1", [id]);
  return rows[0] || null;
}

function withCounts(run) {
  return { ...run, counts: counts(loadTests(run.id)) };
}

async function createRun({ name, project, type }) {
  const id = uuidv4();
  const { rows } = await pool.query(
    `INSERT INTO live_runs (id, name, project, type) VALUES ($1,$2,$3,$4) RETURNING *`,
    [id, name, project || "other", type || "other"],
  );
  fs.mkdirSync(liveDir(id), { recursive: true });
  tests.set(id, new Map());
  const run = withCounts(rows[0]);
  publishList("run", run);
  return run;
}

async function listRuns() {
  const { rows } = await pool.query(
    `SELECT * FROM live_runs
      WHERE status = 'running'
      ORDER BY started_at DESC
      LIMIT 500`,
  );
  return rows.map(withCounts);
}

/** What the run page list needs for one row. Steps and attachments load when a row is opened. */
function light(t) {
  return { uuid: t.uuid, name: t.name, status: t.status, start: t.start, stop: t.stop, feature: t.feature };
}

const byNewest = (a, b) => (b.stop || b.start || 0) - (a.stop || a.start || 0) || (a.uuid < b.uuid ? -1 : 1);

/** One page of tests, newest first, filtered by status and by name. */
async function listTests(id, { offset = 0, limit = 50, status = "", q = "" } = {}) {
  const run = await getRun(id);
  if (!run) return null;
  const map = loadTests(id);
  const needle = String(q || "").trim().toLowerCase();
  let rows = [...map.values()];
  if (status && status !== "all") rows = rows.filter((t) => t.status === status);
  if (needle) rows = rows.filter((t) => (t.name || "").toLowerCase().includes(needle) || (t.feature || "").toLowerCase().includes(needle));
  rows.sort(byNewest);
  const size = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const from = Math.max(Number(offset) || 0, 0);
  return { total: rows.length, offset: from, tests: rows.slice(from, from + size).map(light), counts: counts(map) };
}

/** Everything about one test: steps, attachments, error. */
async function getTest(id, uuid) {
  const run = await getRun(id);
  if (!run) return null;
  return loadTests(id).get(uuid) || null;
}

/** The run with its counts, without the tests (first message of the run page). */
async function runInfo(id) {
  const run = await getRun(id);
  if (!run) return null;
  return { run: { ...run, counts: counts(loadTests(id)) } };
}

async function snapshot(id) {
  const run = await getRun(id);
  if (!run) return null;
  const map = loadTests(id);
  return {
    run: { ...run, counts: counts(map) },
    tests: [...map.values()].sort((a, b) => (a.start || 0) - (b.start || 0)),
  };
}

/** Called after a file has been written to disk. */
async function onFile(runId, filename) {
  await pool.query("UPDATE live_runs SET updated_at = NOW() WHERE id = $1", [runId]);

  if (filename.endsWith("-container.json")) {
    let container;
    try {
      container = JSON.parse(fs.readFileSync(path.join(liveDir(runId), filename), "utf8"));
    } catch {
      return;
    }
    const map = loadTests(runId);
    for (const child of readContainer(runId, container)) {
      const known = map.get(child);
      if (!known) continue; // the result file arrives later and picks the attachments up
      known.attachments = mergeAttachments(known.attachments, fixtures.get(runId)?.get(child)).map((x) => withSize(x, liveDir(runId)));
      const err = hookErrors.get(runId)?.get(child);
      if (err && !known.message) {
        known.message = `${err.name} hook failed: ${err.message}`.slice(0, 2000);
        known.trace = err.trace?.slice(0, 4000) || known.trace;
      }
      publishRun(runId, "test", { test: light(known), counts: counts(map) });
    }
    return;
  }

  if (!filename.endsWith("-result.json")) return;

  let json;
  try {
    json = JSON.parse(fs.readFileSync(path.join(liveDir(runId), filename), "utf8"));
  } catch {
    return;
  }
  const map = loadTests(runId);
  const s = summarize(filename, json, fixtures.get(runId)?.get(json.uuid), hookErrors.get(runId)?.get(json.uuid), liveDir(runId));
  map.set(s.uuid, s);
  const c = counts(map);
  publishRun(runId, "test", { test: light(s), counts: c });
  publishList("counts", { id: runId, counts: c });
}

/** The client is still running. Returns false when the run is not running anymore. */
async function heartbeat(id) {
  const { rows } = await pool.query(
    "UPDATE live_runs SET heartbeat_at = NOW() WHERE id = $1 AND status = 'running' RETURNING id",
    [id],
  );
  return rows.length > 0;
}

async function finishRun(id, status = "finished") {
  const { rows } = await pool.query(
    `UPDATE live_runs SET status = $2, finished_at = NOW(), updated_at = NOW()
      WHERE id = $1 AND status = 'running' RETURNING *`,
    [id, status],
  );
  const run = rows[0] || (await getRun(id));
  if (!run) return null;
  if (run.report_id) return withCounts(run); // already replaced by its report
  const full = withCounts(run);
  publishRun(id, "finished", { run: full });
  publishList("removed", { id });
  return full;
}

/** The final report was uploaded: the live view is replaced by the report. */
async function attachReport(liveId, reportId) {
  const { rows } = await pool.query(
    `UPDATE live_runs
        SET report_id = $2, status = 'finished',
            finished_at = COALESCE(finished_at, NOW())
      WHERE id = $1 RETURNING *`,
    [liveId, reportId],
  );
  if (!rows.length) return;
  publishRun(liveId, "report", { report_id: reportId });
  publishList("removed", { id: liveId });
  // the report holds everything now; the row stays (removed by housekeeping) so the run link opens the report
  removeRunFiles(liveId);
}

function removeRunFiles(id) {
  fixtures.delete(id);
  hookErrors.delete(id);
  rmQuiet(liveDir(id));
  tests.delete(id);
}

async function deleteRun(id) {
  await pool.query("DELETE FROM live_runs WHERE id = $1", [id]);
  removeRunFiles(id);
  publishList("removed", { id });
}

async function housekeeping() {
  try {
    const stale = await pool.query(
      `SELECT id FROM live_runs
        WHERE status = 'running'
          AND (
            (heartbeat_at IS NULL AND updated_at < NOW() - ($1 || ' minutes')::interval)
            OR heartbeat_at < NOW() - ($2 || ' seconds')::interval
          )`,
      [String(STALE_MINUTES), String(HEARTBEAT_STALE_SECONDS)],
    );
    for (const r of stale.rows) await finishRun(r.id, "aborted");

    const old = await pool.query(
      `DELETE FROM live_runs
        WHERE status <> 'running'
          AND COALESCE(finished_at, updated_at) < NOW() - ($1 || ' hours')::interval
        RETURNING id`,
      [String(KEEP_HOURS)],
    );
    for (const r of old.rows) {
      removeRunFiles(r.id);
      publishList("removed", { id: r.id });
    }

    // upload leftovers from crashed requests
    const cutoff = Date.now() - 6 * 3600 * 1000;
    for (const f of fs.readdirSync(dirs.uploads)) {
      const p = path.join(dirs.uploads, f);
      if (fs.statSync(p).mtimeMs < cutoff) rmQuiet(p);
    }
  } catch (err) {
    console.warn("live housekeeping failed:", err.message);
  }
}

function start() {
  migrate()
    .then(() => {
      housekeeping();
      setInterval(housekeeping, 60 * 1000).unref();
    })
    .catch((err) => console.error("live_runs migration failed:", err));
}

module.exports = {
  start,
  createRun,
  listRuns,
  snapshot,
  runInfo,
  listTests,
  getTest,
  getRun,
  onFile,
  finishRun,
  heartbeat,
  attachReport,
  deleteRun,
  subscribeRun,
  subscribeList,
};

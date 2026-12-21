/**
 * End to end smoke test that needs no Docker.
 * Real express app, in memory Postgres (pg-mem), MinIO replaced by the filesystem.
 *
 *   npm test                 -> ~60 MB report
 *   BIG_MB=1500 npm test     -> large report, checks memory stays flat
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const crypto = require("crypto");
const Module = require("module");
const { pipeline } = require("stream/promises");
const yazl = require("yazl");

const BIG_MB = Number(process.env.BIG_MB || 60);
const work = fs.mkdtempSync(path.join(os.tmpdir(), "artes-smoke-"));
process.env.DATA_DIR = path.join(work, "data");

// ---- stand-ins for postgres and minio -------------------------------------
const { newDb } = require("pg-mem");
const mem = newDb();
mem.public.none(fs.readFileSync(path.join(__dirname, "../../db/init.sql"), "utf8").replace(/CREATE EXTENSION[^;]+;/, ""));
const { Pool } = mem.adapters.createPg();
const fakePool = new Pool();

const objects = path.join(work, "minio");
fs.mkdirSync(objects, { recursive: true });
const meta = {};
const fakeMinio = {
  minioClient: {
    fPutObject: async (_b, name, file, md) => {
      if (md && md["Content-Type"]) meta[name] = md["Content-Type"];
      const dest = path.join(objects, name.replace(/[\\/:]/g, "_"));
      await pipeline(fs.createReadStream(file), fs.createWriteStream(dest));
    },
    fGetObject: async (_b, name, file) => {
      await pipeline(fs.createReadStream(path.join(objects, name.replace(/[\\/:]/g, "_"))), fs.createWriteStream(file));
    },
    removeObject: async () => {},
    statObject: async (_b, name) => {
      const p = path.join(objects, name.replace(/[\\/:]/g, "_"));
      if (!fs.existsSync(p)) throw Object.assign(new Error("Not Found"), { code: "NotFound" });
      const st = fs.statSync(p);
      return { size: st.size, etag: String(st.mtimeMs), lastModified: st.mtime, metaData: { "content-type": meta[name] || "application/zip" } };
    },
    getObject: async (_b, name) => fs.createReadStream(path.join(objects, name.replace(/[\\/:]/g, "_"))),
    bucketExists: async () => true,
    makeBucket: async () => {},
    setBucketPolicy: async () => {},
    putObject: async () => {},
    listObjectsV2: () => ({ [Symbol.asyncIterator]: async function* () {}, on() {} }),
  },
  MinioConf: { port: 9000, endPoint: "minio" },
  whenMinioReady: async () => {},
  REPORTS_BUCKET: "artes-reports",
};
const origLoad = Module._load;
Module._load = function (request, parent, ...rest) {
  if (/db\/db$/.test(request)) return fakePool;
  if (/minioClient$/.test(request)) return fakeMinio;
  return origLoad.call(this, request, parent, ...rest);
};

// ---- helpers ---------------------------------------------------------------
let failures = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`);
  if (!cond) failures++;
};

function request(port, method, url, { body, headers } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ port, method, path: url, headers }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on("error", reject);
    if (body && typeof body.pipe === "function") body.pipe(req);
    else req.end(body);
  });
}

async function buildZip(file, mb) {
  const zip = new yazl.ZipFile();
  const out = fs.createWriteStream(file);
  zip.outputStream.pipe(out);
  const root = "allure-report/";
  zip.addBuffer(Buffer.from("<html>allure</html>"), root + "index.html");
  zip.addBuffer(Buffer.from("launch_status_failed 2\nlaunch_status_passed 7\nlaunch_status_broken 1\n"), root + "export/prometheusData.txt");
  zip.addBuffer(Buffer.from(JSON.stringify([{ type: "jenkins", buildName: "b1", buildOrder: 4 }])), root + "widgets/executors.json");
  zip.addBuffer(Buffer.from(JSON.stringify([{ name: "Browser_Name", values: ["chromium"] }, { name: "OS_Name", values: ["linux"] }])), root + "widgets/environment.json");
  zip.addBuffer(Buffer.from('{"exitCode":1}'), root + "widgets/process-status.json");
  // many attachment sized files, incompressible so the zip really is big
  const chunk = crypto.randomBytes(1024 * 1024);
  for (let i = 0; i < mb; i++) zip.addBuffer(chunk, `${root}data/attachments/${i}.bin`, { compress: false });
  zip.end();
  await new Promise((r) => out.on("close", r));
}

(async () => {
  const express = require("express");
  const cors = require("cors");
  const app = express();
  app.set("trust proxy", true);
  app.use(cors());
  app.use(express.json());
  const router = require("../routes/reports");
  const { dirs } = require("../lib/storage");
  await fakePool.query(`CREATE TABLE IF NOT EXISTS live_runs (
    id UUID PRIMARY KEY, name VARCHAR(255) NOT NULL, project VARCHAR(100) DEFAULT 'other',
    type VARCHAR(50) DEFAULT 'other', status VARCHAR(20) DEFAULT 'running',
    started_at TIMESTAMP DEFAULT NOW(), updated_at TIMESTAMP DEFAULT NOW(),
    finished_at TIMESTAMP, report_id UUID, heartbeat_at TIMESTAMP)`);
  app.use("/", router);
  app.use("/preview", express.static(dirs.reports, { index: false }));
  const server = app.listen(0);
  const port = server.address().port;

  // ---- 1. large report via raw stream endpoint ----------------------------
  const zipPath = path.join(work, "report.zip");
  await buildZip(zipPath, BIG_MB);
  const size = fs.statSync(zipPath).size;
  console.log(`zip size: ${(size / 1048576).toFixed(0)} MB`);

  let peak = 0;
  const timer = setInterval(() => (peak = Math.max(peak, process.memoryUsage().rss)), 50);
  const t0 = Date.now();
  const up = await request(port, "PUT", "/report/stream?name=big&project=p&type=Artes&ext=zip", {
    body: fs.createReadStream(zipPath),
    headers: { "Content-Type": "application/octet-stream" },
  });
  clearInterval(timer);
  const upJson = JSON.parse(up.body.toString());
  console.log(`upload took ${((Date.now() - t0) / 1000).toFixed(1)}s, peak RSS ${(peak / 1048576).toFixed(0)} MB`);
  ok(up.status === 200 && upJson.report?.id, "stream upload returns the report");
  ok(upJson.status.failed === 2 && upJson.status.passed === 7 && upJson.status.broken === 1, "counts read from prometheusData.txt");
  ok(upJson.status.pipeline_status === 1, "exit code read from process-status.json");
  ok(upJson.report.browser_name === "chromium" && upJson.report.os_name === "linux", "environment read from widgets");
  ok(peak < 400 * 1048576, `memory stayed under 400 MB (zip was ${(size / 1048576).toFixed(0)} MB)`);

  const id = upJson.report.id;
  const open = await request(port, "GET", `/preview/${id}`);
  ok(open.status === 302 && open.headers.location.endsWith(`/preview/report-${id}/index.html`), "opening redirects to the extracted report");
  ok(!fs.existsSync(path.join(dirs.reports, `report-${id}`, "allure-report")), "single wrapper folder was stripped");

  const page = await request(port, "GET", `/preview/report-${id}/index.html`);
  ok(page.status === 200 && page.body.toString().includes("allure"), "index.html is served");

  const ranged = await request(port, "GET", `/preview/report-${id}/data/attachments/0.bin`, { headers: { Range: "bytes=0-99" } });
  ok(ranged.status === 206 && ranged.body.length === 100, "range requests work on large files");

  // links follow the address users use, also behind an https proxy
  const behindTls = { "X-Forwarded-Proto": "https", "X-Forwarded-Host": "ars.example.com" };
  const listed = JSON.parse((await request(port, "GET", "/reports", { headers: behindTls })).body).reports.find((r) => r.id === id);
  ok(listed.report === `https://ars.example.com/api/preview/${id}`, "report link is https behind an https proxy");
  ok(listed.minio === `https://ars.example.com/api/download/${id}`, "download link goes through the service, not MinIO port 9000");
  const plain = JSON.parse((await request(port, "GET", "/reports")).body).reports.find((r) => r.id === id);
  ok(plain.report.startsWith("http://") && plain.report.endsWith(`/api/preview/${id}`), "report link is http without a proxy");
  const logo = JSON.parse((await request(port, "GET", "/logo-url", { headers: behindTls })).body);
  ok(/^https:\/\/ars\.example\.com\/api\/logo\?v=/.test(logo.url), "logo link is https behind an https proxy");

  const dl = await request(port, "GET", `/download/${id}`);
  ok(dl.status === 200 && dl.body.length === size, "download streams the original zip");
  ok(/attachment; filename="big\.zip"/.test(dl.headers["content-disposition"] || ""), "download is saved as <report name>.zip");
  ok((await request(port, "GET", "/download/not-a-uuid")).status === 404, "unknown download id is a 404");

  // ---- 2. rehydrate after cache loss (old reports, volume loss) ------------
  fs.rmSync(path.join(dirs.reports, `report-${id}`), { recursive: true, force: true });
  const again = await request(port, "GET", `/preview/${id}`);
  ok(again.status === 302 && fs.existsSync(path.join(dirs.reports, `report-${id}`, "index.html")), "report is restored from storage on demand");

  // ---- 3. multipart upload still works ------------------------------------
  const boundary = "----t" + Date.now();
  const small = path.join(work, "small.html");
  fs.writeFileSync(small, "<html>single</html>");
  const head = `--${boundary}\r\nContent-Disposition: form-data; name="name"\r\n\r\nsingle\r\n--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="r.html"\r\nContent-Type: text/html\r\n\r\n`;
  const mp = await request(port, "POST", "/report", {
    body: Buffer.concat([Buffer.from(head), fs.readFileSync(small), Buffer.from(`\r\n--${boundary}--\r\n`)]),
    headers: { "Content-Type": `multipart/form-data; boundary=${boundary}` },
  });
  ok(mp.status === 200 && JSON.parse(mp.body).report.name === "single", "multipart upload (old clients and UI) still works");

  // ---- 4. zip slip ---------------------------------------------------------
  const evil = new yazl.ZipFile();
  const evilPath = path.join(work, "evil.zip");
  evil.outputStream.pipe(fs.createWriteStream(evilPath));
  evil.addBuffer(Buffer.from("x"), "index.html");
  evil.addBuffer(Buffer.from("pwn"), "AAAAAAAAA/escaped.txt");
  evil.end();
  await new Promise((r) => setTimeout(r, 300));
  // yazl refuses ".." names, so patch the bytes: same length, so offsets stay valid
  fs.writeFileSync(evilPath, Buffer.from(fs.readFileSync(evilPath).toString("latin1").split("AAAAAAAAA/").join("../../..//"), "latin1"));
  const bad = await request(port, "PUT", "/report/stream?name=evil&ext=zip", { body: fs.createReadStream(evilPath) });
  ok(bad.status === 500 && !fs.existsSync(path.join(work, "escaped.txt")), "path traversal in archive is rejected");

  // ---- 4b. logo: default, change through the API, cache-busting version
  const logo1 = await request(port, "GET", "/logo");
  const bundled = fs.readFileSync(path.join(__dirname, "../assets/ars-logo.png"));
  ok(logo1.status === 200 && logo1.headers["content-type"] === "image/png" && logo1.body.equals(bundled), "default logo is served on a fresh install");
  const v1 = JSON.parse((await request(port, "GET", "/logo-url")).body).url;
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>');
  const lb = "----logo" + Date.now();
  const logoBody = Buffer.concat([
    Buffer.from(`--${lb}\r\nContent-Disposition: form-data; name="file"; filename="brand.svg"\r\nContent-Type: image/svg+xml\r\n\r\n`),
    svg,
    Buffer.from(`\r\n--${lb}--\r\n`),
  ]);
  const logoUp = await request(port, "POST", "/logo", { body: logoBody, headers: { "Content-Type": `multipart/form-data; boundary=${lb}` } });
  ok(logoUp.status === 200, "logo can be changed through the API");
  const logo2 = await request(port, "GET", "/logo");
  ok(logo2.headers["content-type"] === "image/svg+xml" && logo2.body.equals(svg), "the new logo is served after the change");
  const v2 = JSON.parse((await request(port, "GET", "/logo-url")).body).url;
  ok(v1 !== v2 && /\/api\/logo\?v=/.test(v2), "logo URL changes with the logo, so browsers show the new one at once");
  const badB = "----bad" + Date.now();
  const badLogo = await request(port, "POST", "/logo", {
    body: Buffer.from(`--${badB}\r\nContent-Disposition: form-data; name="file"; filename="x.exe"\r\n\r\nMZ\r\n--${badB}--\r\n`),
    headers: { "Content-Type": `multipart/form-data; boundary=${badB}` },
  });
  ok(badLogo.status === 400, "non image files are refused as logo");
  ok(fs.readdirSync(dirs.uploads).length === 0, "uploaded logo files do not stay in the upload folder");

  // ---- 5. live run ---------------------------------------------------------
  const created = JSON.parse((await request(port, "POST", "/live", { body: JSON.stringify({ name: "nightly", project: "web" }), headers: { "Content-Type": "application/json" } })).body);
  ok(created.id && created.status === "running", "live run created");
  const hb = await request(port, "POST", `/live/${created.id}/heartbeat`, { body: "{}", headers: { "Content-Type": "application/json" } });
  ok(hb.status === 204, "heartbeat accepted while the run is running");
  const hbRow = (await fakePool.query("SELECT heartbeat_at FROM live_runs WHERE id = $1", [created.id])).rows[0];
  ok(Boolean(hbRow && hbRow.heartbeat_at), "heartbeat time is stored");
  ok(/^http:\/\/[^/]+\/live\/[0-9a-f-]{36}$/.test(created.live_url || ""), "live run answer has live_url, like report_url for uploads");
  const viaTls = JSON.parse((await request(port, "POST", "/live", { body: JSON.stringify({ name: "tls check" }), headers: { "Content-Type": "application/json", "X-Forwarded-Proto": "https", "X-Forwarded-Host": "ars.example.com" } })).body);
  ok(viaTls.live_url === `https://ars.example.com/live/${viaTls.id}`, "live_url is https behind an https proxy");
  await request(port, "DELETE", `/live/${viaTls.id}`);

  const events = [];
  await new Promise((resolve) => {
    const req = http.get({ port, path: `/live/${created.id}/events` }, (res) => {
      res.setEncoding("utf8");
      res.on("data", (d) => events.push(d));
      resolve();
    });
    req.on("error", () => {});
    setTimeout(() => req.destroy(), 1500).unref();
  });

  const result = { uuid: "u1", name: "Login works", status: "failed", start: 1, stop: 2, labels: [{ name: "feature", value: "Auth" }], statusDetails: { message: "boom" }, steps: [{ name: "Given x", status: "passed" }, { name: "Then y", status: "failed", attachments: [{ name: "Screenshot", source: "s1-attachment.png", type: "image/png" }] }] };
  const put = await request(port, "PUT", `/live/${created.id}/files/u1-result.json`, { body: JSON.stringify(result) });
  ok(put.status === 204, "result file accepted");
  const shot = await request(port, "PUT", `/live/${created.id}/files/s1-attachment.png`, { body: Buffer.from("png") });
  ok(shot.status === 204, "attachment accepted");
  const traversal = await request(port, "PUT", `/live/${created.id}/files/..%2F..%2Fx.json`, { body: "x" });
  ok(traversal.status === 400 || traversal.status === 404, "file name traversal is blocked");

  await new Promise((r) => setTimeout(r, 1700));
  ok(events.join("").includes("event: snapshot"), "SSE sends a snapshot on connect");

  const snap = JSON.parse((await request(port, "GET", `/live/${created.id}`)).body);
  ok(snap.tests.length === 1 && snap.tests[0].status === "failed" && snap.tests[0].steps.length === 2, "snapshot holds parsed test with steps");
  ok(snap.run.counts.failed === 1 && snap.run.counts.total === 1, "counts are aggregated");

  const att = await request(port, "GET", `/live/${created.id}/files/s1-attachment.png`);
  ok(att.status === 200 && att.body.toString() === "png", "live attachments can be fetched");

  // hooks (Before/After) are stored by allure-cucumberjs in a separate container file
  const container = {
    uuid: "c-1",
    children: ["u1"],
    befores: [],
    afters: [
      {
        status: "passed",
        steps: [
          { name: "Screenshot", attachments: [{ name: "Screenshot", source: "s1-attachment.png", type: "image/png" }] },
          { name: "Screenrecord", attachments: [{ name: "Screenrecord", source: "v1-attachment.webm", type: "video/webm" }] },
          { name: "Trace", attachments: [{ name: "Trace", source: "t1-attachment.zip", type: "application/vnd.allure.playwright-trace" }] },
        ],
      },
    ],
  };
  const cput = await request(port, "PUT", `/live/${created.id}/files/c-1-container.json`, { body: JSON.stringify(container) });
  ok(cput.status === 204, "container file accepted");
  const withHooks = JSON.parse((await request(port, "GET", `/live/${created.id}`)).body);
  const kinds = (withHooks.tests[0].attachments || []).map((a) => a.type);
  ok(
    kinds.includes("image/png") && kinds.includes("video/webm") && kinds.includes("application/vnd.allure.playwright-trace"),
    "screenshot, video and trace from After hooks are attached to the test",
  );
  ok(withHooks.tests[0].attachments.filter((a) => a.source === "s1-attachment.png").length === 1, "the same attachment is not listed twice");

  // container that arrives BEFORE its result file
  await request(port, "PUT", `/live/${created.id}/files/c-2-container.json`, {
    body: JSON.stringify({ uuid: "c-2", children: ["u2"], afters: [{ steps: [{ name: "Screenshot", attachments: [{ name: "Screenshot", source: "s2-attachment.png", type: "image/png" }] }] }] }),
  });
  await request(port, "PUT", `/live/${created.id}/files/u2-result.json`, {
    body: JSON.stringify({ uuid: "u2", name: "Second", status: "passed", start: 5, stop: 6, steps: [] }),
  });
  const second = JSON.parse((await request(port, "GET", `/live/${created.id}`)).body).tests.find((t) => t.uuid === "u2");
  ok(second && second.attachments.some((a) => a.source === "s2-attachment.png"), "attachments are found when the container arrives first");

  // ---- paged test list: big runs are never sent whole
  const big = JSON.parse((await request(port, "POST", "/live", { body: JSON.stringify({ name: "paging run" }), headers: { "Content-Type": "application/json" } })).body);
  for (let i = 0; i < 130; i++) {
    const st = i % 10 === 0 ? "failed" : "passed";
    const res = { uuid: `p${i}`, name: i % 25 === 0 ? `Checkout flow ${i}` : `Scenario ${i}`, status: st, start: 1000 + i, stop: 2000 + i, labels: [{ name: "feature", value: "Paging" }], steps: [{ name: "Given a step", status: st, attachments: [] }] };
    await request(port, "PUT", `/live/${big.id}/files/p${i}-result.json`, { body: JSON.stringify(res) });
  }
  const page1 = JSON.parse((await request(port, "GET", `/live/${big.id}/tests?limit=50`)).body);
  ok(page1.total === 130 && page1.tests.length === 50, "first page holds 50 of 130 tests");
  ok(page1.tests[0].uuid === "p129" && page1.tests[49].uuid === "p80", "newest first");
  ok(page1.tests.every((x) => !("steps" in x) && !("attachments" in x)), "list rows carry no steps or attachments");
  const page3 = JSON.parse((await request(port, "GET", `/live/${big.id}/tests?offset=100&limit=50`)).body);
  ok(page3.tests.length === 30 && page3.tests[29].uuid === "p0", "last page holds the rest");
  const failedOnly = JSON.parse((await request(port, "GET", `/live/${big.id}/tests?status=failed&limit=200`)).body);
  ok(failedOnly.total === 13 && failedOnly.tests.every((x) => x.status === "failed"), "status filter runs on the server");
  const named = JSON.parse((await request(port, "GET", `/live/${big.id}/tests?q=checkout`)).body);
  ok(named.total === 6 && named.tests.every((x) => /checkout/i.test(x.name)), "name search runs on the server (case insensitive)");
  const byFeature = JSON.parse((await request(port, "GET", `/live/${big.id}/tests?q=paging&limit=1`)).body);
  ok(byFeature.total === 130 && byFeature.tests.length === 1, "search also matches the feature, limit is respected");
  const one = JSON.parse((await request(port, "GET", `/live/${big.id}/tests/p7`)).body);
  ok(one.uuid === "p7" && one.steps.length === 1, "one test with its steps loads on demand");
  ok((await request(port, "GET", `/live/${big.id}/tests/nope`)).status === 404, "unknown test is a 404");
  const firstMsg = await new Promise((resolve) => {
    let buf = "";
    const r = http.get({ port, path: `/live/${big.id}/events` }, (res) => {
      res.setEncoding("utf8");
      res.on("data", (d) => {
        buf += d;
        const m = buf.match(/event: snapshot\ndata: (.*)\n/);
        if (m) {
          r.destroy();
          resolve(JSON.parse(m[1]));
        }
      });
    });
    r.on("error", () => {});
  });
  ok(firstMsg.run && firstMsg.run.counts.total === 130 && !("tests" in firstMsg), "the run page's first live message has counts, not the tests");
  await request(port, "DELETE", `/live/${big.id}`);

  // finish by uploading the final report linked to the run
  const fin = await request(port, "PUT", `/report/stream?name=nightly&ext=html&live_id=${created.id}`, { body: Buffer.from("<html>final</html>") });
  ok(fin.status === 200, "final report upload with live_id succeeds");
  const list = JSON.parse((await request(port, "GET", "/live")).body);
  ok(!list.some((r) => r.id === created.id), "run leaves the live list once its report exists");
  const afterReport = JSON.parse((await request(port, "GET", `/live/${created.id}`)).body);
  ok(Boolean(afterReport.run.report_id) && afterReport.tests.length === 0, "the run now points to its report, live data is gone");
  ok(!fs.existsSync(path.join(dirs.live, created.id)), "live files are deleted as soon as the report arrives");

  // a run that ends without a report also leaves the Live screen at once
  const ended = JSON.parse((await request(port, "POST", "/live", { body: JSON.stringify({ name: "ends without report" }), headers: { "Content-Type": "application/json" } })).body);
  ok(JSON.parse((await request(port, "GET", "/live")).body).some((r) => r.id === ended.id), "a running run is listed");
  await request(port, "POST", `/live/${ended.id}/finish`, { body: "{}", headers: { "Content-Type": "application/json" } });
  ok(!JSON.parse((await request(port, "GET", "/live")).body).some((r) => r.id === ended.id), "a finished run leaves the live list at once");

  // ---- 6. the real Artes client (set CLIENT_DIR to the Artes or artes-mobile folder) ----
  if (process.env.CLIENT_DIR) {
    const { spawn } = require("child_process");
    const resultsDir = path.join(work, "client-results");
    fs.mkdirSync(resultsDir, { recursive: true });
    const htmlPath = path.join(work, "client.html");
    fs.writeFileSync(htmlPath, "<html>client</html>");
    const outFile = path.join(work, "client-out.json");
    const url = `http://127.0.0.1:${port}/report`;

    const child = spawn(process.execPath, [path.join(__dirname, "client-run.js"), process.env.CLIENT_DIR, url, resultsDir, htmlPath, outFile], { stdio: ["ignore", "pipe", "inherit"] });
    let clientOut = "";
    child.stdout.on("data", (d) => {
      clientOut += d;
      process.stdout.write(d);
    });
    const exited = new Promise((r) => child.on("exit", r));

    // mid-run check, while the client is still writing results
    while (!fs.existsSync(path.join(resultsDir, "mid.flag"))) await new Promise((r) => setTimeout(r, 200));
    const live = JSON.parse((await request(port, "GET", "/live")).body).find((x) => x.name === "client run");
    ok(Boolean(live), "client creates a live run");
    const mid = live && JSON.parse((await request(port, "GET", `/live/${live.id}`)).body);
    ok(mid && mid.tests.some((x) => x.name === "From client"), "watcher process streams results while tests run");

    // after the final sweep, before the upload replaces the live data
    while (!fs.existsSync(path.join(resultsDir, "stopped.flag"))) await new Promise((r) => setTimeout(r, 200));
    const swept = JSON.parse((await request(port, "GET", `/live/${live.id}`)).body);
    ok(swept.tests && swept.tests.length === 2, "final sweep on stop uploads the last results");

    const code = await exited;
    ok(code === 0, "client process (sync stop, upload, finish) exits cleanly");
    const printed = clientOut.match(/^Live URL: (\S+)$/m);
    ok(Boolean(printed) && printed[1].endsWith(`/live/${live.id}`), "client prints the Live URL from the server when the run starts");
    ok(/^Report URL: /m.test(clientOut) && clientOut.indexOf("Live URL:") < clientOut.indexOf("Report URL:"), "Live URL is printed before the Report URL");
    const out = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, "utf8")) : {};
    ok(Boolean(out.reportUrl), "client streams the final upload");
    const after = JSON.parse((await request(port, "GET", "/live")).body);
    ok(!after.some((x) => x.id === out.runId), "finished run with report stays out of the live list");
  }

  server.close();
  fs.rmSync(work, { recursive: true, force: true });
  console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
  process.exit(failures ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});

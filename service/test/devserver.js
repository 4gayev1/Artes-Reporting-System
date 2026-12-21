/**
 * Run the whole app without Docker, for UI work and demos:
 *   cd ui && npm run build && cd ../service && node test/devserver.js
 * Open http://localhost:4080. Data is in memory and in a temp folder.
 * API: real express routes. Postgres: pg-mem. MinIO: plain files.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const Module = require("module");
const { pipeline } = require("stream/promises");
const yazl = require("yazl");

const work = fs.mkdtempSync(path.join(os.tmpdir(), "artes-dev-"));
process.env.DATA_DIR = path.join(work, "data");

const { newDb } = require("pg-mem");
const mem = newDb();
mem.public.none(fs.readFileSync(path.join(__dirname, "../../db/init.sql"), "utf8").replace(/CREATE EXTENSION[^;]+;/, ""));
const { Pool } = mem.adapters.createPg();
const pool = new Pool();

const store = path.join(work, "minio");
fs.mkdirSync(store, { recursive: true });
const key = (n) => path.join(store, n.replace(/[\\/:]/g, "_"));
const minio = {
  minioClient: {
    fPutObject: async (_b, n, f) => pipeline(fs.createReadStream(f), fs.createWriteStream(key(n))),
    fGetObject: async (_b, n, f) => pipeline(fs.createReadStream(key(n)), fs.createWriteStream(f)),
    removeObject: async () => {},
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
const load = Module._load;
Module._load = function (req, ...rest) {
  if (/db\/db$/.test(req)) return pool;
  if (/minioClient$/.test(req)) return minio;
  return load.call(this, req, ...rest);
};

const call = (port, method, url, body, headers) =>
  new Promise((resolve, reject) => {
    const r = http.request({ port, method, path: url, headers }, (res) => {
      const c = [];
      res.on("data", (d) => c.push(d));
      res.on("end", () => resolve(Buffer.concat(c)));
    });
    r.on("error", reject);
    r.end(body);
  });

(async () => {
  const express = require("express");
  const app = express();
  app.use(express.json());
  const { dirs } = require("../lib/storage");
  await pool.query(`CREATE TABLE IF NOT EXISTS live_runs (
    id UUID PRIMARY KEY, name VARCHAR(255) NOT NULL, project VARCHAR(100) DEFAULT 'other',
    type VARCHAR(50) DEFAULT 'other', status VARCHAR(20) DEFAULT 'running',
    started_at TIMESTAMP DEFAULT NOW(), updated_at TIMESTAMP DEFAULT NOW(),
    finished_at TIMESTAMP, report_id UUID, heartbeat_at TIMESTAMP)`);

  const api = express.Router();
  api.get("/logo-url", (req, res) => res.json({ url: "/ars-logo.png" }));
  api.use("/", require("../routes/reports"));
  api.use("/preview", express.static(dirs.reports, { index: false }));
  app.use("/api", api);

  const ui = path.join(__dirname, "../../ui/build");
  app.use(express.static(ui));
  app.use((req, res) => res.sendFile(path.join(ui, "index.html")));

  const PORT = Number(process.env.PORT || 4080);
  const server = app.listen(PORT, async () => {
    console.log(`Artes dev server: http://localhost:${PORT}`);
    const port = server.address().port;
    const callApi = (p, m, u, b, h) => call(p, m, "/api" + u, b, h);

    const seeds = [
      { name: "Checkout regression", project: "shop web", type: "Regression", passed: 182, failed: 6, broken: 2, skipped: 4, os: "Linux", browser: "chromium", env: "staging", ci: "github", exit: 1, build: 412 },
      { name: "Smoke after deploy", project: "shop web", type: "Smoke", passed: 24, failed: 0, broken: 0, skipped: 0, os: "macOS", browser: "firefox", env: "production", ci: "jenkins", exit: 0, build: 88 },
      { name: "Payments API", project: "payments", type: "API", passed: 340, failed: 0, broken: 1, skipped: 12, os: "Linux", browser: "none", env: "qa", ci: "gitlab", exit: 0, build: 1290 },
      { name: "Mobile onboarding", project: "app android", type: "Mobile", passed: 41, failed: 3, broken: 0, skipped: 2, os: "Android", browser: "chrome", env: "staging", ci: "local", exit: 1, build: 3 },
    ];
    for (const s of seeds) {
      const file = path.join(work, `${s.name}.zip`);
      const zip = new yazl.ZipFile();
      const out = fs.createWriteStream(file);
      zip.outputStream.pipe(out);
      zip.addBuffer(Buffer.from(`<html><body style="font-family:sans-serif"><h1>${s.name}</h1></body></html>`), "index.html");
      zip.addBuffer(Buffer.from(`launch_status_failed ${s.failed}\nlaunch_status_broken ${s.broken}\nlaunch_status_passed ${s.passed}\nlaunch_status_skipped ${s.skipped}\n`), "export/prometheusData.txt");
      zip.addBuffer(Buffer.from(JSON.stringify([{ type: s.ci, buildName: `${s.ci} pipeline`, buildOrder: s.build, buildUrl: "https://ci.example.com/job" }])), "widgets/executors.json");
      zip.addBuffer(Buffer.from(JSON.stringify([{ name: "OS_Name", values: [s.os] }, { name: "Browser_Name", values: [s.browser] }, { name: "Environment", values: [s.env] }])), "widgets/environment.json");
      zip.addBuffer(Buffer.from(JSON.stringify({ exitCode: s.exit })), "widgets/process-status.json");
      zip.end();
      await new Promise((r) => out.on("close", r));
      const q = new URLSearchParams({ name: s.name, project: s.project, type: s.type, ext: "zip" });
      await callApi(port, "PUT", `/report/stream?${q}`, fs.readFileSync(file), { "Content-Type": "application/octet-stream" });
    }

    // a live run that keeps producing results
    const run = JSON.parse(
      await callApi(port, "POST", "/live", JSON.stringify({ name: "Nightly web suite", project: "shop web", type: "Regression" }), { "Content-Type": "application/json" }),
    );
    console.log(`Live run: http://localhost:${PORT}/live/${run.id}`);
    const names = ["User can log in", "Cart keeps items after refresh", "Checkout with saved card", "Coupon code rejects expired codes", "Order history paginates", "Profile photo upload", "Password reset email", "Search filters by price"];
    let i = 0;
    const timer = setInterval(async () => {
      if (i >= 24) {
        clearInterval(timer);
        return;
      }
      const status = i % 7 === 3 ? "failed" : i % 11 === 5 ? "broken" : i % 9 === 4 ? "skipped" : "passed";
      const now = Date.now();
      const result = {
        uuid: `t${i}`,
        name: `${names[i % names.length]} ${Math.floor(i / names.length) ? "(" + Math.floor(i / names.length) + ")" : ""}`.trim(),
        status,
        start: now - 4000 - (i % 5) * 900,
        stop: now,
        labels: [{ name: "feature", value: ["Authentication", "Cart", "Checkout"][i % 3] }],
        statusDetails: status === "failed" ? { message: "Expected '/orders/confirmed' but the page stayed on '/checkout'" } : undefined,
        steps: [
          { name: "Given the shopper is signed in", status: "passed" },
          { name: "When the shopper submits the form", status: status === "failed" ? "passed" : status },
          { name: "Then the confirmation page is shown", status: status === "failed" ? "failed" : status === "passed" ? "passed" : "skipped" },
        ],
      };
      await callApi(port, "PUT", `/live/${run.id}/files/t${i}-result.json`, JSON.stringify(result));
      i++;
    }, 1500);
  });
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

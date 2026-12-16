const fs = require("fs");
const path = require("path");
const { pipeline } = require("stream/promises");
const { v4: uuidv4 } = require("uuid");
const pool = require("../db/db");
const { minioClient, MinioConf } = require("../minioClient");
const { materialize } = require("../lib/reportFiles");
const { readAllureMeta } = require("../lib/allureMeta");
const { dirs, rmQuiet } = require("../lib/storage");
const live = require("../lib/live");
const { reportLink, downloadLink } = require("../lib/publicUrl");

const ALLOWED_EXT = new Set(["zip", "html", "htm"]);

/**
 * Shared by the multipart (browser/old clients) and raw stream (new clients)
 * endpoints. `filePath` is already on disk, nothing is held in memory.
 */
async function ingest(req, { filePath, ext, fields }) {
  const {
    type,
    name,
    project,
    failed,
    broken,
    passed,
    skipped,
    unknown,
    pipeline_url,
    pipeline_name,
    pipeline_build_order,
    live_id,
  } = fields;

  const id = uuidv4();
  const date = new Date().toISOString();
  const t = type || "unknown";
  const proj = project || "unknown";

  let statusFields = {
    failed: Number(failed) || 0,
    broken: Number(broken) || 0,
    passed: Number(passed) || 0,
    skipped: Number(skipped) || 0,
    unknown: Number(unknown) || 0,
  };
  let executor = {
    buildName: pipeline_name ?? null,
    buildUrl: pipeline_url ?? null,
    buildOrder: pipeline_build_order ?? null,
    type: null,
  };
  let environment = { os_name: null, browser_name: null, environment: null };
  let pipelineStatus = 0;

  const dir = await materialize(id, filePath, ext);

  try {
    if (ext === "zip") {
      const meta = readAllureMeta(dir);
      if (meta.statusFields) statusFields = meta.statusFields;
      if (meta.executor) executor = meta.executor;
      if (meta.environment) environment = meta.environment;
      if (meta.pipelineStatus != null) pipelineStatus = meta.pipelineStatus;
    }

    const objectName = `${t}/${proj}/${name}-${date}.${ext}`;
    // fPutObject streams the file from disk using multipart upload.
    await minioClient.fPutObject("artes-reports", objectName, filePath, {
      "Content-Type":
        ext === "zip" ? "application/zip" : "text/html; charset=utf-8",
    });

    const minioUrl = `${req.protocol}://${req.hostname}:${MinioConf.port}/artes-reports/${objectName}`;
    const reportUrl = reportLink(req, id);

    const reportResult = await pool.query(
      `INSERT INTO reports (id, type, name, minio_url, report_url, project, os_name, browser_name, environment, executor)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *;`,
      [
        id,
        t,
        name,
        minioUrl,
        reportUrl,
        proj,
        environment.os_name,
        environment.browser_name,
        environment.environment,
        executor.type,
      ],
    );

    const statusResult = await pool.query(
      `INSERT INTO status
         (id, failed, broken, passed, skipped, unknown,
          pipeline_status, pipeline_url, pipeline_name, pipeline_build_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *;`,
      [
        id,
        statusFields.failed,
        statusFields.broken,
        statusFields.passed,
        statusFields.skipped,
        statusFields.unknown,
        pipelineStatus,
        executor.buildUrl,
        executor.buildName,
        executor.buildOrder,
      ],
    );

    if (live_id) await live.attachReport(live_id, id).catch(() => {});

    return {
      report: { ...reportResult.rows[0], download_url: downloadLink(req, id) },
      status: statusResult.rows[0],
    };
  } catch (err) {
    rmQuiet(dir);
    throw err;
  }
}

// POST /report  (multipart, kept for the UI and older Artes versions)
async function uploadReport(req, res) {
  const file = req.file;
  try {
    if (!req.body.name) return res.status(400).json({ error: "name is required" });
    if (!file) return res.status(400).json({ error: "file is required" });

    const ext = file.originalname.split(".").pop().toLowerCase();
    if (!ALLOWED_EXT.has(ext)) {
      return res.status(400).json({ error: "Only .zip and .html files are supported" });
    }

    const result = await ingest(req, {
      filePath: file.path,
      ext,
      fields: req.body,
    });
    res.json({ message: "Report uploaded successfully", ...result });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Upload failed" });
  } finally {
    if (file) rmQuiet(file.path);
  }
}

// PUT /report/stream?name=...&ext=zip  (raw body, no multipart parsing)
async function uploadReportStream(req, res) {
  const q = req.query;
  const ext = String(q.ext || "zip").toLowerCase();
  const tmp = path.join(dirs.uploads, `${uuidv4()}.${ext}`);
  try {
    if (!q.name) return res.status(400).json({ error: "name is required" });
    if (!ALLOWED_EXT.has(ext)) {
      return res.status(400).json({ error: "ext must be zip or html" });
    }

    await pipeline(req, fs.createWriteStream(tmp));

    const result = await ingest(req, { filePath: tmp, ext, fields: q });
    res.json({ message: "Report uploaded successfully", ...result });
  } catch (err) {
    console.error(err);
    if (!res.headersSent) res.status(500).json({ error: "Upload failed" });
  } finally {
    rmQuiet(tmp);
  }
}

module.exports = { uploadReport, uploadReportStream };

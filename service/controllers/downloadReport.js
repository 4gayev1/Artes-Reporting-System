const { pipeline } = require("stream/promises");
const pool = require("../db/db");
const { minioClient } = require("../minioClient");
const { parseMinioUrl } = require("../lib/storage");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function safeFileName(name, ext) {
  const base = String(name || "report").replace(/[\\/:*?"<>|\r\n]+/g, "_").trim() || "report";
  return `${base}.${ext}`;
}

/**
 * GET /download/:id streams the original uploaded file through the service,
 * so users never need to reach MinIO (port 9000) directly.
 */
async function downloadReport(req, res) {
  try {
    const { id } = req.params;
    if (!UUID.test(id)) return res.status(404).send("Report not found");

    const { rows } = await pool.query("SELECT name, minio_url FROM reports WHERE id = $1", [id]);
    if (!rows.length) return res.status(404).send("Report not found");

    const { bucket, objectName } = parseMinioUrl(rows[0].minio_url);
    const ext = objectName.split(".").pop().toLowerCase();
    const stat = await minioClient.statObject(bucket, objectName);
    const fileName = safeFileName(rows[0].name, ext);

    res.setHeader("Content-Type", stat.metaData?.["content-type"] || "application/octet-stream");
    res.setHeader("Content-Length", stat.size);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${fileName.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    );

    const stream = await minioClient.getObject(bucket, objectName);
    await pipeline(stream, res);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) res.status(err.code === "NotFound" ? 404 : 500).send("Report file not available");
  }
}

module.exports = { downloadReport };

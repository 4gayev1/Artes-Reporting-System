const fs = require("fs");
const path = require("path");
const pool = require("../db/db");
const { minioClient } = require("../minioClient");
const { extractZip } = require("./extract");
const {
  dirs,
  reportDir,
  rmQuiet,
  parseMinioUrl,
} = require("./storage");
const { v4: uuidv4 } = require("uuid");

/** Extract a zip or html file into the persistent reports folder, atomically. */
async function materialize(id, filePath, ext) {
  const finalDir = reportDir(id);
  const partial = `${finalDir}.partial-${uuidv4().slice(0, 8)}`;
  rmQuiet(partial);
  try {
    if (ext === "zip") {
      await extractZip(filePath, partial);
    } else if (ext === "html" || ext === "htm") {
      fs.mkdirSync(partial, { recursive: true });
      fs.copyFileSync(filePath, path.join(partial, "index.html"));
    } else {
      throw new Error(`Unsupported report type: ${ext}`);
    }
    rmQuiet(finalDir);
    fs.renameSync(partial, finalDir);
    return finalDir;
  } catch (err) {
    rmQuiet(partial);
    throw err;
  }
}

const inFlight = new Map();

/**
 * Make sure the report is extracted on disk. Reports uploaded before this
 * version (or whose cache was lost) are streamed back from MinIO once.
 */
function ensureExtracted(id) {
  const dir = reportDir(id);
  if (fs.existsSync(path.join(dir, "index.html"))) {
    return Promise.resolve(dir);
  }
  if (inFlight.has(id)) return inFlight.get(id);

  const job = (async () => {
    const { rows } = await pool.query(
      "SELECT minio_url FROM reports WHERE id = $1",
      [id],
    );
    if (!rows.length) return null;

    const { bucket, objectName } = parseMinioUrl(rows[0].minio_url);
    const ext = objectName.split(".").pop().toLowerCase();
    const tmp = path.join(dirs.uploads, `${uuidv4()}.${ext}`);
    try {
      await minioClient.fGetObject(bucket, objectName, tmp);
      return await materialize(id, tmp, ext);
    } finally {
      rmQuiet(tmp);
    }
  })().finally(() => inFlight.delete(id));

  inFlight.set(id, job);
  return job;
}

module.exports = { materialize, ensureExtracted };

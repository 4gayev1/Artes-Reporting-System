const fs = require("fs");
const path = require("path");
const { minioClient, whenMinioReady } = require("../minioClient");

const BUCKET = "logo";
const OBJECT = "logo";
const DEFAULT_LOGO = path.join(__dirname, "../assets/ars-logo.png");

const MIME = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

let ready = null;

/** Reads must not hang while MinIO is starting: give up after `ms` and use the default. */
function within(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error("MinIO not ready yet")), ms).unref()),
  ]);
}

/**
 * Create the logo bucket and store the default logo once. Waits for MinIO,
 * which may still be starting when the service starts (fresh installs).
 * Runs at most once at a time; a failed attempt is retried on the next call.
 */
function ensureLogo() {
  if (!ready) {
    ready = (async () => {
      await whenMinioReady();
      if (!(await minioClient.bucketExists(BUCKET))) {
        await minioClient.makeBucket(BUCKET);
        console.log(`Bucket "${BUCKET}" created`);
      }
      try {
        await minioClient.statObject(BUCKET, OBJECT);
      } catch (err) {
        if (err.code !== "NotFound") throw err;
        await minioClient.fPutObject(BUCKET, OBJECT, DEFAULT_LOGO, { "Content-Type": "image/png" });
        console.log("Default logo stored");
      }
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

/** Streams the logo. Falls back to the bundled default when MinIO has none. */
async function sendLogo(res) {
  try {
    await within(ensureLogo(), 2000);
    const stat = await minioClient.statObject(BUCKET, OBJECT);
    const stream = await minioClient.getObject(BUCKET, OBJECT);
    res.setHeader("Content-Type", stat.metaData?.["content-type"] || "image/png");
    res.setHeader("Content-Length", stat.size);
    // the URL carries a version (see logoVersion), so it can be cached for long
    res.setHeader("Cache-Control", "public, max-age=86400");
    stream.on("error", () => res.destroy());
    stream.pipe(res);
  } catch (err) {
    console.warn("Logo from storage not available, sending the default:", err.message);
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "no-cache");
    fs.createReadStream(DEFAULT_LOGO).pipe(res);
  }
}

/** Changes the logo. `filePath` is the uploaded file on disk. */
async function setLogo(filePath, originalName) {
  const ext = path.extname(originalName || "").toLowerCase();
  const type = MIME[ext];
  if (!type) {
    const err = new Error(`Only ${Object.keys(MIME).join(", ")} images are allowed`);
    err.status = 400;
    throw err;
  }
  await ensureLogo();
  await minioClient.fPutObject(BUCKET, OBJECT, filePath, { "Content-Type": type });
}

/** Changes whenever the logo changes, so browsers fetch the new one at once. */
async function logoVersion() {
  try {
    await within(ensureLogo(), 2000);
    const stat = await minioClient.statObject(BUCKET, OBJECT);
    return String(stat.etag || new Date(stat.lastModified).getTime());
  } catch {
    return "default";
  }
}

module.exports = { ensureLogo, sendLogo, setLogo, logoVersion, ALLOWED: Object.keys(MIME) };

const fs = require("fs");
const path = require("path");

// Everything that must survive a restart lives under DATA_DIR (a docker volume).
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "..", "data");

const dirs = {
  uploads: path.join(DATA_DIR, "uploads"), // incoming files, deleted after ingest
  reports: path.join(DATA_DIR, "reports"), // extracted reports, served statically
  live: path.join(DATA_DIR, "live"), // allure-results of running tests
};

for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true });

const reportDirName = (id) => `report-${id}`;
const reportDir = (id) => path.join(dirs.reports, reportDirName(id));
const liveDir = (id) => path.join(dirs.live, id);

function rmQuiet(p) {
  try {
    fs.rmSync(p, { recursive: true, force: true });
  } catch (err) {
    console.warn("cleanup failed:", p, err.message);
  }
}

// minio_url looks like http://host:9000/artes-reports/<object name>
function parseMinioUrl(minioUrl) {
  const parts = new URL(minioUrl).pathname.split("/").filter(Boolean);
  return {
    bucket: parts[0],
    objectName: decodeURIComponent(parts.slice(1).join("/")),
  };
}

module.exports = {
  DATA_DIR,
  dirs,
  reportDirName,
  reportDir,
  liveDir,
  rmQuiet,
  parseMinioUrl,
};

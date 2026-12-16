const fs = require("fs");
const path = require("path");
const yauzl = require("yauzl");
const { pipeline } = require("stream/promises");

function openZip(zipPath) {
  return new Promise((resolve, reject) => {
    yauzl.open(
      zipPath,
      { lazyEntries: true, autoClose: false, decodeStrings: true },
      (err, zip) => (err ? reject(err) : resolve(zip)),
    );
  });
}

function cleanName(name) {
  return name.replace(/\\/g, "/").replace(/^\/+/, "");
}

// Read only the central directory: cheap even for archives with 100k+ entries.
async function listEntries(zip) {
  const names = [];
  await new Promise((resolve, reject) => {
    zip.on("entry", (e) => {
      names.push(cleanName(e.fileName));
      zip.readEntry();
    });
    zip.on("end", resolve);
    zip.on("error", reject);
    zip.readEntry();
  });
  return names;
}

// If every file sits under one top level folder, return "<folder>/" so it is stripped.
function commonRoot(names) {
  const files = names.filter(
    (n) => n && !n.endsWith("/") && !n.startsWith("__MACOSX/"),
  );
  if (!files.length) return "";
  const first = files[0].split("/");
  if (first.length < 2) return "";
  const root = first[0] + "/";
  return files.every((f) => f.startsWith(root)) ? root : "";
}

/**
 * Extract zipPath into destDir one entry at a time (constant memory).
 * Protects against path traversal and strips a single wrapping folder.
 */
async function extractZip(zipPath, destDir) {
  const names = await (async () => {
    const z = await openZip(zipPath);
    try {
      return await listEntries(z);
    } finally {
      z.close();
    }
  })();
  const strip = commonRoot(names);

  fs.mkdirSync(destDir, { recursive: true });
  const base = path.resolve(destDir) + path.sep;
  const zip = await openZip(zipPath);
  let count = 0;

  try {
    await new Promise((resolve, reject) => {
      zip.on("error", reject);
      zip.on("end", resolve);
      zip.on("entry", async (entry) => {
        try {
          let name = cleanName(entry.fileName);
          if (strip && name.startsWith(strip)) name = name.slice(strip.length);

          if (!name || name.endsWith("/") || name.startsWith("__MACOSX/")) {
            return zip.readEntry();
          }

          const target = path.resolve(destDir, name);
          if (!target.startsWith(base)) {
            throw new Error(`Unsafe path in archive: ${entry.fileName}`);
          }

          fs.mkdirSync(path.dirname(target), { recursive: true });
          const read = await new Promise((res, rej) =>
            zip.openReadStream(entry, (e, s) => (e ? rej(e) : res(s))),
          );
          await pipeline(read, fs.createWriteStream(target));
          count++;
          zip.readEntry();
        } catch (err) {
          reject(err);
        }
      });
      zip.readEntry();
    });
  } finally {
    zip.close();
  }

  // Zips that wrap the report in a folder next to other files: find index.html.
  if (!fs.existsSync(path.join(destDir, "index.html"))) {
    const sub = fs
      .readdirSync(destDir, { withFileTypes: true })
      .find(
        (d) =>
          d.isDirectory() &&
          fs.existsSync(path.join(destDir, d.name, "index.html")),
      );
    if (sub) {
      const inner = path.join(destDir, sub.name);
      for (const f of fs.readdirSync(inner)) {
        fs.renameSync(path.join(inner, f), path.join(destDir, f));
      }
      fs.rmdirSync(inner);
    }
  }

  return { files: count };
}

module.exports = { extractZip };

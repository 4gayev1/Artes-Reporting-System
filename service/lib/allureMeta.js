const fs = require("fs");
const path = require("path");

const STATUS_FIELDS = ["failed", "broken", "passed", "skipped", "unknown"];

function readText(dir, rel) {
  try {
    return fs.readFileSync(path.join(dir, rel), "utf8");
  } catch {
    return null;
  }
}

function readJson(dir, rel) {
  const text = readText(dir, rel);
  if (text == null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function parsePrometheus(content) {
  const out = {};
  for (const f of STATUS_FIELDS) {
    const m = content.match(new RegExp(`launch_status_${f}\\s+(\\d+)`));
    out[f] = m ? parseInt(m[1], 10) : 0;
  }
  return out;
}

function envValue(arr, key) {
  const e = Array.isArray(arr) ? arr.find((x) => x.name === key) : null;
  return e?.values?.[0] ?? null;
}

/**
 * Pull the dashboard numbers out of an already extracted Allure report folder.
 * Only a handful of tiny files are read, so report size does not matter.
 */
function readAllureMeta(dir) {
  const prom = readText(dir, "export/prometheusData.txt");
  const statusFields = prom ? parsePrometheus(prom) : null;

  let executor = null;
  const ex = readJson(dir, "widgets/executors.json");
  if (ex) {
    const first = Array.isArray(ex) ? ex[0] : ex;
    if (first) {
      executor = {
        buildName: first.buildName ?? null,
        buildUrl: first.buildUrl ?? null,
        buildOrder: first.buildOrder ?? null,
        type: first.type ?? null,
      };
    }
  }

  let environment = null;
  const env = readJson(dir, "widgets/environment.json");
  if (env) {
    environment = {
      os_name: envValue(env, "OS_Name"),
      browser_name: envValue(env, "Browser_Name"),
      environment: envValue(env, "Environment"),
    };
  }

  let pipelineStatus = null;
  const ps = readJson(dir, "widgets/process-status.json");
  if (ps != null) {
    const code =
      typeof ps === "object" && "exitCode" in ps
        ? ps.exitCode
        : typeof ps === "number"
          ? ps
          : null;
    if (code != null && !Number.isNaN(Number(code))) {
      pipelineStatus = Number(code);
    }
  }

  return { statusFields, executor, environment, pipelineStatus };
}

module.exports = { readAllureMeta };

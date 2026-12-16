// Copies the Playwright trace viewer (a static web app shipped inside
// playwright-core) into build/trace, so traces open inside the reporting
// system without needing internet access to trace.playwright.dev.
const fs = require("fs");
const path = require("path");

const pkg = path.dirname(require.resolve("playwright-core/package.json"));
const src = path.join(pkg, "lib", "vite", "traceViewer");
const dest = path.join(__dirname, "..", "build", "trace");

if (!fs.existsSync(path.join(src, "index.html"))) {
  console.error(`Trace viewer not found in ${src}`);
  process.exit(1);
}
fs.rmSync(dest, { recursive: true, force: true });
fs.cpSync(src, dest, { recursive: true });
const { version } = require("playwright-core/package.json");
console.log(`Playwright trace viewer ${version} copied to build/trace`);

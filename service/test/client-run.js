/**
 * Runs the real Artes / Artes Mobile live client in its own process, the way
 * the CLI does: start (sync), write results, stop (sync, blocks this process),
 * then upload the final report and finish.
 *
 *   node client-run.js <clientDir> <reporterURL> <resultsDir> <htmlReport> <outJson>
 */
const fs = require("fs");
const path = require("path");
const [clientDir, url, resultsDir, htmlPath, outFile] = process.argv.slice(2);
const { startLive } = require(path.join(clientDir, "src/helper/controller/liveReporter"));
const { uploadReport } = require(path.join(clientDir, "src/helper/controller/reportUploader"));

(async () => {
  const out = {};
  const run = startLive({ reporterURL: url, projectName: "web", projectType: "Artes", reportName: "client run", resultsDir });
  out.runId = await run.getRunId();

  fs.writeFileSync(path.join(resultsDir, "c1-attachment.png"), "img");
  fs.writeFileSync(
    path.join(resultsDir, "c1-result.json"),
    JSON.stringify({ uuid: "c1", name: "From client", status: "passed", start: 1, stop: 2, steps: [] }),
  );
  await new Promise((r) => setTimeout(r, 3000));
  fs.writeFileSync(path.join(resultsDir, "mid.flag"), ""); // tells the test to check the mid-run state
  await new Promise((r) => setTimeout(r, 1500));

  fs.writeFileSync(
    path.join(resultsDir, "c2-result.json"),
    JSON.stringify({ uuid: "c2", name: "Written last", status: "failed", start: 3, stop: 4, steps: [] }),
  );
  run.stop(); // synchronous, like in the Artes CLI
  fs.writeFileSync(path.join(resultsDir, "stopped.flag"), ""); // the test checks the final sweep now
  await new Promise((r) => setTimeout(r, 1500));

  const r = await uploadReport({ reporterURL: url, projectName: "web", projectType: "Artes", reportName: "client run", reportPath: htmlPath, liveRunId: await run.getRunId() });
  out.reportUrl = r.report && r.report.report_url;
  await run.finish();
  fs.writeFileSync(outFile, JSON.stringify(out));
  setTimeout(() => process.exit(0), 300);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});

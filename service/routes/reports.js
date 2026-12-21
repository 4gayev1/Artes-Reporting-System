const express = require("express");
const multer = require("multer");

const { checkHealth } = require("../controllers/healthChecker");
const { getById } = require("../controllers/getById");
const { downloadReport } = require("../controllers/downloadReport");
const { getAll } = require("../controllers/getAll");
const { getLogoURL } = require("../controllers/getLogoURL");
const { getLogo } = require("../controllers/getLogo");
const { getTypes } = require("../controllers/getTypes");
const { getProjects } = require("../controllers/getProjects");
const { getBrowsers } = require("../controllers/getBrowsers");
const { getOS } = require("../controllers/getOS");
const { getExecutors } = require("../controllers/getExecutor");
const { getEnvironments } = require("../controllers/getEnvironment");

const { uploadLogo } = require("../controllers/uploadLogo");
const { uploadReport, uploadReportStream } = require("../controllers/uploadReport");

const { changeReportName } = require("../controllers/changeReportName");

const { deleteById } = require("../controllers/deleteById");
const { deleteAll } = require("../controllers/deleteAll");

const router = express.Router();
const { dirs } = require("../lib/storage");
const live = require("../controllers/live");

// Disk storage: large reports never sit in memory.
const upload = multer({ dest: dirs.uploads });

router.get("/", checkHealth);

router.get("/logo", getLogo);
router.get("/logo-url", getLogoURL);
router.get("/reports", getAll);
router.get("/preview/:id", getById);
router.get("/download/:id", downloadReport);
router.get("/types", getTypes);
router.get("/projects", getProjects);
router.get("/browsers", getBrowsers);
router.get("/os", getOS);
router.get("/executors", getExecutors);
router.get("/environments", getEnvironments);

router.post("/report", upload.single("file"), uploadReport);
router.put("/report/stream", uploadReportStream);
router.post("/logo", upload.single("file"), uploadLogo);

router.post("/live", live.createRun);
router.get("/live", live.listRuns);
router.get("/live/stream", live.streamList);
router.get("/live/:id", live.getRun);
router.get("/live/:id/events", live.streamRun);
router.get("/live/:id/tests", live.listTests);
router.get("/live/:id/tests/:uuid", live.getTest);
router.put("/live/:id/files/:name", live.putFile);
router.get("/live/:id/files/:name", live.getFile);
router.post("/live/:id/finish", live.finishRun);
router.post("/live/:id/heartbeat", live.heartbeat);
router.delete("/live/:id", live.deleteRun);

router.patch("/report/:id", changeReportName);

router.delete("/report/:id", deleteById);
router.delete("/reports", deleteAll);

module.exports = router;

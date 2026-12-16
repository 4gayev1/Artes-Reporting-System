const express = require("express");
const cors = require("cors");
const { dirs } = require("./lib/storage");
const { publicBase } = require("./lib/publicUrl");

const reportsRouter = require("./routes/reports");

const { apiReference } = require("@scalar/express-api-reference");
const { generateSpec } = require("./docs/openapi");

const app = express();
app.set("trust proxy", true);
app.use(cors());
app.use(express.json());

require("./lib/live").start();

app.get("/openapi.yaml", (req, res) => {
  const baseUrl = publicBase(req);
  res.json(generateSpec(baseUrl));
});

app.use(
  "/docs",
  apiReference({
    url: "/api/openapi.yaml",
    theme: "bluePlanet",
  }),
);

app.use("/", reportsRouter);
// Extracted reports. Static serving gives range requests, ETag and low memory use.
app.use(
  "/preview",
  express.static(dirs.reports, {
    maxAge: "1d",
    index: false,
    setHeaders(res, file) {
      if (file.endsWith("index.html")) res.setHeader("Cache-Control", "no-cache");
    },
  }),
);

const PORT = process.env.PORT || 4010;
app.listen(PORT, () => console.log(`Backend running on port ${PORT}`));

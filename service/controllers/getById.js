const { ensureExtracted } = require("../lib/reportFiles");
const { reportDirName } = require("../lib/storage");

async function getById(req, res) {
  try {
    const { id } = req.params;
    const dir = await ensureExtracted(id);

    if (!dir) return res.status(404).send("Report not found");

    // Files are served by express.static (range requests, ETag, no memory use).
    return res.redirect(`/api/preview/${reportDirName(id)}/index.html`);
  } catch (err) {
    console.error(err);
    res.status(500).send("Internal server error");
  }
}

module.exports = { getById };

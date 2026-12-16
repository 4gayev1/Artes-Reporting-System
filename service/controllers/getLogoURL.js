const { publicBase } = require("../lib/publicUrl");
const { logoVersion } = require("../lib/logo");

// GET /logo-url. The version makes a changed logo show at once instead of after the browser cache expires.
async function getLogoURL(req, res) {
  try {
    const v = await logoVersion();
    res.json({ url: `${publicBase(req)}/api/logo?v=${encodeURIComponent(v)}` });
  } catch (err) {
    console.error(err);
    res.status(500).send("Internal server error");
  }
}

module.exports = { getLogoURL };

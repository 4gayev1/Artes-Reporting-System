const { publicBase } = require("../lib/publicUrl");

async function getLogoURL(req, res) {
  try {
    const url = `${publicBase(req)}/api/logo`;
    return await res.json({
      url: url,
    });
  } catch (err) {
    console.error(err);
    res.status(500).send("Internal server error");
  }
}

module.exports = { getLogoURL };

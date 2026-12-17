const { sendLogo } = require("../lib/logo");

// GET /logo
async function getLogo(req, res) {
  await sendLogo(res);
}

module.exports = { getLogo };

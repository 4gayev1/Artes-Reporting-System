const { setLogo, ensureLogo } = require("../lib/logo");
const { rmQuiet } = require("../lib/storage");

// POST /logo (multipart, field "file")
async function uploadLogo(req, res) {
  try {
    if (!req.file) return res.status(400).send("No file uploaded");
    await setLogo(req.file.path, req.file.originalname);
    res.json({ message: "Logo uploaded successfully" });
  } catch (err) {
    if (err.status === 400) return res.status(400).send(err.message);
    console.error("Error in uploadLogo:", err);
    res.status(500).send("Error uploading logo");
  } finally {
    if (req.file) rmQuiet(req.file.path);
  }
}

// prepare the bucket and default logo in the background; requests retry if this fails
ensureLogo().catch((err) => console.warn("Logo setup will be retried:", err.message));

module.exports = { uploadLogo };

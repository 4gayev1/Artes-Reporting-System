/**
 * Public address of this installation, as the browser sees it.
 *
 * nginx forwards the original scheme and host (X-Forwarded-Proto/Host), and
 * keeps the values set by a proxy in front of it (for example a TLS
 * terminator). With "trust proxy" on, Express reads them into req.protocol
 * and req.host. So links are https when users reach the site over https,
 * with no setting to configure.
 */
function publicBase(req) {
  return `${req.protocol}://${req.host}`;
}

const reportLink = (req, id) => `${publicBase(req)}/api/preview/${id}`;
const downloadLink = (req, id) => `${publicBase(req)}/api/download/${id}`;
const liveLink = (req, id) => `${publicBase(req)}/live/${id}`;

module.exports = { publicBase, reportLink, downloadLink, liveLink };

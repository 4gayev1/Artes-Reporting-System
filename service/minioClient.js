const Minio = require("minio");

const MinioConf = {
  endPoint: "minio",
  port: 9000,
  useSSL: false,
  accessKey: "artes",
  secretKey: "artes123",
};

const minioClient = new Minio.Client(MinioConf);

const REPORTS_BUCKET = "artes-reports";

const bucketPolicy = {
  Version: "2012-10-17",
  Statement: [
    {
      Effect: "Allow",
      Principal: { AWS: ["*"] },
      Action: ["s3:GetObject"],
      Resource: [`arn:aws:s3:::${REPORTS_BUCKET}/*`],
    },
  ],
};

let ready = null;

/**
 * Resolves once MinIO answers and the reports bucket exists. On a fresh
 * install MinIO can need a while to start, so this keeps trying (every 3 s,
 * up to 10 minutes). Callers that run later get the same promise. If it gives
 * up, the next caller starts a new attempt.
 */
function whenMinioReady() {
  if (!ready) {
    ready = (async () => {
      const until = Date.now() + 10 * 60 * 1000;
      let logged = false;
      for (;;) {
        try {
          if (!(await minioClient.bucketExists(REPORTS_BUCKET))) {
            await minioClient.makeBucket(REPORTS_BUCKET);
            console.log(`Bucket "${REPORTS_BUCKET}" created`);
          }
          await minioClient.setBucketPolicy(REPORTS_BUCKET, JSON.stringify(bucketPolicy));
          console.log("MinIO ready");
          return;
        } catch (err) {
          if (Date.now() > until) throw err;
          if (!logged) {
            console.log(`Waiting for MinIO (${err.code || err.message})...`);
            logged = true;
          }
          await new Promise((r) => setTimeout(r, 3000));
        }
      }
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

whenMinioReady().catch((err) => console.error("MinIO not reachable:", err.message));

module.exports = { minioClient, MinioConf, whenMinioReady, REPORTS_BUCKET };

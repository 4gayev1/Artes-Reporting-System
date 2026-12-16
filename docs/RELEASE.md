# Releasing: large reports and live runs

Three things ship together. Publish them in this order.

| # | What | Where | Why this order |
|---|---|---|---|
| 1 | Reporting system images | Docker Hub `vahidaghayev/*` | `--live` and the streamed upload need the new server |
| 2 | `artes` | npm | works with old and new servers (falls back to the old upload) |
| 3 | `artes-mobile` | npm | same as artes |

Branches (already committed, not pushed):

| Repo | Branch |
|---|---|
| Artes-Reporting-System | `feat/large-reports-and-live-runs` |
| Artes | `feat/live-streaming` |
| artes-mobile | `feat/live-streaming` |

---

## 1. Reporting system

### Check before building

```powershell
cd Artes-Reporting-System\service
npm ci
npm test                                   # API, large upload, live runs, attachments
$env:CLIENT_DIR="C:\path\to\Artes"; npm test        # plus the real Artes client
$env:CLIENT_DIR="C:\path\to\artes-mobile"; npm test # plus the real Artes Mobile client
```

All lines must say `PASS` and the last line `all checks passed`.

### Build and push the images

Three images changed: **service**, **ui** and **nginx** (nginx carries `nginx.conf`). `artes-db` did not change.

```powershell
docker login

cd Artes-Reporting-System\service
docker buildx build --platform=linux/amd64,linux/arm64 `
  -t vahidaghayev/artes-report-service:2.0.0 -t vahidaghayev/artes-report-service:latest --push .

cd ..\ui
docker buildx build --platform=linux/amd64,linux/arm64 `
  -t vahidaghayev/artes-report-ui:2.0.0 -t vahidaghayev/artes-report-ui:latest --push .

cd ..\nginx
docker buildx build --platform=linux/amd64,linux/arm64 `
  -t vahidaghayev/artes-nginx:2.0.0 -t vahidaghayev/artes-nginx:latest --push .
```

The `2.0.0` tag next to `latest` lets anyone go back with one line in their compose file.

> **Behind the company proxy** BuildKit fails with `Proxy Authentication Required` while it fetches base images. Either build from a machine or CI runner without the proxy, or add your proxy credentials in Docker Desktop (Settings > Resources > Proxies). For a local, single platform build the legacy builder works: `$env:DOCKER_BUILDKIT='0'; docker compose up -d --build`.

### Push the code

```powershell
cd Artes-Reporting-System
git push -u origin feat/large-reports-and-live-runs
```

Open a pull request into `main`, merge, then tag: `git tag v2.0.0; git push origin v2.0.0`.

### Update an existing install

The compose file changes, so pulling images alone is not enough. Compare with the compose file in the README:

- service: `environment: DATA_DIR: /data` and volume `reports_data:/data` (replaces `./src/temp`)
- `reports_data:` under `volumes:`
- minio: `image: chainguard/minio` with `user: root` (`minio/minio` is no longer on Docker Hub)
- remove the `minio-init` service (the service creates the buckets itself)

Then:

```bash
docker compose pull
docker compose up -d
```

Existing reports keep working. Each is extracted from MinIO the first time it is opened.

> **Test the MinIO image swap on a copy of a real install first.** It was only tested on a fresh volume.

### Check after deploying

- `https://<server>/api/` returns `{"status":"OK"}`
- `https://<server>/trace/index.html` returns 200 (trace viewer)
- Upload a zipped Allure report in the UI, open it
- `https://<server>/api/docs` lists `PUT /api/report/stream` and the `/api/live` endpoints

The trace viewer only runs on **https** (or localhost). Behind plain http the modal offers the download instead.

---

## 2. Artes (npm)

```powershell
cd Artes
git push -u origin feat/live-streaming
```

The branch already sets the version to **1.7.29** (npm had 1.7.28). Merge the pull request, then on `main`:

```powershell
npm pack --dry-run       # the list must contain liveReporter.js and liveWatcher.js
npm publish
git tag v1.7.29; git push origin v1.7.29
```

## 3. Artes Mobile (npm)

```powershell
cd artes-mobile
git push -u origin feat/live-streaming
```

The branch already sets the version to **1.0.4** (npm had 1.0.3). Merge, then on `main`:

```powershell
npm pack --dry-run
npm publish
git tag v1.0.4; git push origin v1.0.4
```

---

## Smoke test with a real project

In a test project (QA environment), with a reporting system you own:

```bash
npx artes --live --reportSuccess -rwt --reporterURL "https://<server>/api/report"
```

1. The console prints `Live URL: https://<server>/live/<id>` when the run starts, like `Report URL:` at the end. Open it to follow the run
2. The **Live** button turns red with a count as soon as the run starts
3. Each finished test appears on the run page with its steps
4. Failed tests show screenshot, video and trace. Passed tests too with `--reportSuccess`
5. Clicking any of them opens the viewer on the same page
6. When the run ends the console prints `Report URL: ...` (no `--zip` or `--uploadReport` needed), the run leaves the Live screen, its page shows **Open report**, and the report is under **Reports**
7. The command's exit code is the same as without `--live`

Note: without `--live`, `uploadReport` needs `--zip` on the command line. The `zip` option in `artes.config.js` is not read by the Artes CLI (existing behaviour).

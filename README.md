<p align="center">
  <img alt="ARS-Logo" src="https://github.com/user-attachments/assets/d7b07237-8342-46fe-8ae7-66a03b88fb27" width="280">
</p>

<h1 align="center">Artes Reporting System</h1>

[![Docker Artes](https://img.shields.io/badge/Docker-Artes-blue?logo=docker&logoColor=white)](https://hub.docker.com/r/vahidaghayev)
[![GitHub Artes](https://img.shields.io/badge/GitHub-Artes-181717?logo=github&logoColor=white)](https://github.com/4gayev1/Artes-Reporting-System)
[![Node.js](https://img.shields.io/badge/nodejs-backend-green)](https://nodejs.org/)
[![PostgreSQL](https://img.shields.io/badge/postgres-database-blue)](https://www.postgresql.org/)
[![MinIO](https://img.shields.io/badge/minio-object--storage-orange)](https://min.io/)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://www.apache.org/licenses/LICENSE-2.0)

**Artes Reporting System** is a lightweight report hosting platform for QA and automation teams.
It allows uploading, storing, filtering, and previewing **HTML** and **Allure** reports via **UI** or **REST API**.

---

### Grid/List layout

<img width="1511" height="822" alt="preview 1" src="https://github.com/user-attachments/assets/e62a67c8-124c-4c86-9ce7-da33fb58eefd" />

<img width="1512" height="823" alt="preview 2" src="https://github.com/user-attachments/assets/e6f0de83-d924-4816-9671-404a640a75d8" />

### Dark/light mode

<img width="1510" height="820" alt="preview 3" src="https://github.com/user-attachments/assets/31bad45c-0684-49a4-a1ea-0ae91a12df11" />

## Upload Report

<img width="1919" height="955" alt="preview 4" src="https://github.com/user-attachments/assets/504e7986-5ddd-414a-a36c-fd68c855f96b" />

## Report Preview

<img width="1511" height="821" alt="preview 5" src="https://github.com/user-attachments/assets/99b5fd6c-d9e8-44d5-bb20-2762388e1ccf" />

---

## ✨ Features

- 📄 Upload and preview **HTML reports**
- 📦 Upload **Allure reports** as ZIP files
- 🌐 Browser-based report preview
- 🔍 Advanced filtering
- 🗑️ Delete single or multiple reports
- 🐳 Fully Dockerized (Backend, UI, DB, Storage)
- 📦 Multi GB Allure reports: streamed upload, extracted once, fast to open
- 📡 **Live runs**: watch Artes and Artes Mobile tests while they run

---

## 📁 Supported Report Types

### HTML Reports

Upload a single `.html` file and view it directly in the browser.

### Allure Reports

1. Generate Allure report (`allure generate`)
2. Zip the generated `allure-report` folder (or use npx artes -r --zip option to auto zip)
3. Upload the ZIP file via **UI** or **API**

---

## 📦 Large Reports

Reports of several GB upload and open without extra setup. Nothing is held in memory:

- Uploads are streamed to disk and then to MinIO (multipart)
- Each report is extracted **once**, on upload, into the `reports_data` volume
- Opening a report serves those files directly (gzip and range requests)
- Reports uploaded with an older version are restored from MinIO the first time they are opened

Artes and Artes Mobile use `PUT /report/stream` automatically. The old `POST /report` still works.

> A single file HTML report (`--singleFileReport`) of several hundred MB still has to be parsed by the browser as one document. Use the zipped report for very large runs.

---

## 📡 Live Runs

Add `--live` to an Artes or Artes Mobile command and the run appears under **Live** the moment it starts. The console prints its link, the same way it prints the report link at the end:

```text
Live URL: https://your-server/live/3f1c0e9a-...
...
Report URL: https://your-server/api/preview/8b2d...
```

 Every finished test shows up with its steps, error message and screenshots. When the run ends, `--live` generates, zips and uploads the report by itself and prints its `Report URL`. The run then leaves the Live screen and its page points to the report.

```bash
npx artes --live --reporterURL "http://your-server/api/report"
```

- `--live` needs `--reporterURL`. It turns on the report, `--zip` and `--uploadReport` by itself, so nothing else is needed
- If the server cannot be reached the tests run normally
- Evidence follows the same rules as the final report. Screenshots, videos and traces appear for failed tests, and for passed tests too when Artes runs with `--reportSuccess`. Traces need `--reportWithTrace` (`-rwt`)
- Click a screenshot, video or trace to open it in a viewer on the same page. Arrow keys move between the attachments of a test, Esc closes it
- Traces open in the Playwright trace viewer, which is built into the UI image (no internet access needed). Browsers only run it on `https` or `localhost`. On plain `http` the viewer offers the download and `npx playwright show-trace trace.zip`
- Several runs at once are fine. Each run has its own card and its own counts
- Live only shows running tests. A run leaves it as soon as it ends, and its live data is deleted once the report is uploaded
- A run with no activity for 15 minutes is marked as stopped and leaves the Live screen

---

## 🔁 CI/CD

The only change to an existing pipeline is the `--live` flag. Use the full upload URL (`http://your-server/api/report`) as `--reporterURL`.

### GitHub Actions

```yaml
jobs:
  e2e:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - run: npm ci
      - run: >
          npx artes --live
          --reporterURL "${{ secrets.ARTES_REPORTER_URL }}"
          --projectName "shop web" --projectType "Regression"
          --reportName "e2e #${{ github.run_number }}"
```

### GitLab CI

```yaml
e2e:
  image: node:20
  script:
    - npm ci
    - npx artes --live
      --reporterURL "$ARTES_REPORTER_URL"
      --projectName "shop web" --projectType "Regression"
      --reportName "e2e #$CI_PIPELINE_ID"
```

### Jenkins

```groovy
sh '''
  npx artes --live \
    --reporterURL "$ARTES_REPORTER_URL" \
    --projectName "shop web" --projectType "Regression" \
    --reportName "e2e #$BUILD_NUMBER"
'''
```

### Parallel jobs

Run the same command in each parallel job (matrix, shards, several devices). Every job creates its own live run and its own final report. Give each one a different `--reportName` so they are easy to tell apart.

---

## 🏗️ System Architecture

```text
UI(nginx)
   |
Backend (Node.js / Express)
   |
PostgreSQL (metadata) + MinIO (files) + reports_data volume (extracted reports, live results)
```

- **PostgreSQL** stores report metadata and live runs
- **MinIO** stores the original HTML & ZIP files (S3 compatible)
- **reports_data** volume holds extracted reports, which are served as static files

A diagram of the whole flow is in [docs/how-it-works.md](docs/how-it-works.md).

---

## 🗄️ Database Schema

```sql
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS reports (
  id UUID PRIMARY KEY,
  type VARCHAR(50) DEFAULT 'other',
  name VARCHAR(255) NOT NULL,
  minio_url TEXT NOT NULL,
  report_url TEXT NOT NULL,
  project VARCHAR(100) DEFAULT 'other',
  upload_date TIMESTAMP DEFAULT NOW(),
  os_name VARCHAR(50),
  browser_name VARCHAR(50),
  environment VARCHAR(50),
  executor VARCHAR(50)
);

CREATE TABLE IF NOT EXISTS status (
  id UUID PRIMARY KEY REFERENCES reports(id) ON DELETE CASCADE,
  failed          INTEGER DEFAULT 0,
  broken          INTEGER DEFAULT 0,
  passed          INTEGER DEFAULT 0,
  skipped         INTEGER DEFAULT 0,
  unknown         INTEGER DEFAULT 0,
  pipeline_status INTEGER DEFAULT 0,
  pipeline_url         VARCHAR(255),
  pipeline_name        VARCHAR(100),
  pipeline_build_order INTEGER
);

-- created by the service on start, nothing to run by hand
CREATE TABLE IF NOT EXISTS live_runs (
  id          UUID PRIMARY KEY,
  name        VARCHAR(255) NOT NULL,
  project     VARCHAR(100) DEFAULT 'other',
  type        VARCHAR(50)  DEFAULT 'other',
  status      VARCHAR(20)  DEFAULT 'running', -- running | finished | aborted
  started_at  TIMESTAMP DEFAULT NOW(),
  updated_at  TIMESTAMP DEFAULT NOW(),
  finished_at TIMESTAMP,
  report_id   UUID
);
```

### PostgreSQL Login

```bash
psql -h localhost -p 5432 -U artes -d artes_reports
```

---

## 🔌 REST API

### Health Check

```http
GET /
```

---

### API documentation

```http
GET /docs
```

---

### Get Logo URL (UI usage)

```http
GET /logo-url
```

---

### Get All Reports

```http
GET /reports
```

#### Optional Filters

| Query Param | Description               |
| ----------- | ------------------------- |
| project     | Filter by project         |
| name        | Filter by name            |
| type        | Report type (`ui`, `api`) |
| date        | Exact date                |
| fromDate    | Start date                |
| toDate      | End date                  |

Example:

```http
GET /reports?project=mobile&type=ui
```

---

### Preview Report

```http
GET /preview/:id
```

Returns a browser-viewable report URL.

---

### Upload Report

```http
POST /report
```

**Content-Type:** `multipart/form-data`

| Field                | Required  | Description                                                                   |
| -------------------- | --------  | ----------------------------------------------------------------------------- |
| name                 | ✅        | Report name                                                                   |
| file                 | ✅        | HTML file or ZIP                                                              |
| type                 | ❌        | Report type (`ui`, `api`, etc.), default: `unknown`                           |
| project              | ❌        | Project name, default: `unknown`                                              |


---

### Download Report

```http
GET /download/:id
```

Downloads the original uploaded file (`.zip` or `.html`), saved as `<report name>.zip`. The file is streamed through the service, so MinIO's port does not need to be reachable by users.

---

### Running behind https

Put the reporting system behind any https proxy (load balancer, ingress, another nginx) and send traffic to port 80. Links in the UI and in API answers use the address users see, for example `https://ars.example.com/api/preview/<id>`, as long as the proxy sets the standard `X-Forwarded-Proto` and `X-Forwarded-Host` headers. Most proxies do this by default. Nothing needs to be configured in the reporting system.

---

### Upload Report (streaming, any size)

```http
PUT /report/stream?name=my-report&project=web&type=ui&ext=zip
```

**Content-Type:** `application/octet-stream` (the raw file is the body)

| Query Param          | Required | Description                                              |
| -------------------- | -------- | -------------------------------------------------------- |
| name                 | ✅       | Report name                                              |
| ext                  | ❌       | `zip` (default) or `html`                                |
| type                 | ❌       | Report type, default: `unknown`                          |
| project              | ❌       | Project name, default: `unknown`                         |
| live_id              | ❌       | Id of a live run. The run leaves Live and points to this report |
| failed, passed, ...  | ❌       | Counts for `html` files. Allure zips carry their own     |

Returns the same JSON as `POST /report`.

---

### Live Runs

| Request                              | Description                                                     |
| ------------------------------------ | --------------------------------------------------------------- |
| `POST /live`                         | Start a run. Body: `{ "name", "project", "type" }`, returns `id` and `live_url` |
| `PUT /live/:id/files/:name`          | Send one allure result or attachment file (raw body)            |
| `POST /live/:id/finish`              | End the run. Body: `{ "status": "finished" }` or `"aborted"`      |
| `GET /live`                          | Runs that are running now                                       |
| `GET /live/:id`                      | One run with all its tests so far                               |
| `GET /live/:id/files/:name`          | Screenshot, video or other attachment of a run                  |
| `GET /live/stream`                   | Server sent events: `run`, `counts`, `removed`                  |
| `GET /live/:id/events`               | Server sent events: `snapshot`, `test`, `finished`, `report`     |
| `DELETE /live/:id`                   | Remove a run                                                    |

---

### Upload Logo

```http
POST /logo
```

- Send `multipart/form-data`
- Only field required: `file`

---

### Delete Report by ID

```http
DELETE /report/:id
```

Deletes from **PostgreSQL** and **MinIO**.

---

### Delete Reports (Bulk)

```http
DELETE /reports
```

#### Optional Filters

| Query Param | Description               |
| ----------- | ------------------------- |
| project     | Filter by project         |
| name        | Filter by name            |
| type        | Report type (`ui`, `api`) |
| date        | Exact date                |
| fromDate    | Start date                |
| toDate      | End date                  |

Example:

```http
DELETE /reports?project=mobile&type=ui
```

⚠️ **No filters = full cleanup (DB + MinIO)**

---

## 🐳 Installation (Docker)

### Docker Compose

```yaml
services:
  artes-service:
    image: vahidaghayev/artes-report-service:latest
    restart: unless-stopped
    expose:
      - "4010"
    environment:
      DATA_DIR: /data
    volumes:
      - reports_data:/data
    depends_on:
      - db
      - minio

  artes-ui:
    image: vahidaghayev/artes-report-ui:latest
    restart: unless-stopped
    expose:
      - "80"
    depends_on:
      - artes-service

  nginx:
    image: vahidaghayev/artes-nginx:latest
    restart: unless-stopped
    ports:
      - "80:80"
    depends_on:
      - artes-ui
      - artes-service

  db:
    image: vahidaghayev/artes-db:latest
    restart: unless-stopped
    ports:
      - "5432:5432"
    environment:
      POSTGRES_DB: artes_reports
      POSTGRES_USER: artes
      POSTGRES_PASSWORD: artes
    volumes:
      - db_data:/var/lib/postgresql/data

  minio:
    image: chainguard/minio # minio/minio is no longer published on Docker Hub
    user: root
    restart: unless-stopped
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: artes
      MINIO_ROOT_PASSWORD: artes123
    ports:
      - "9000:9000"
      - "9001:9001"
    volumes:
      - minio_data:/data

volumes:
  db_data:
  minio_data:
  reports_data:
```

### Run

```bash
docker compose up --build
```

---

## 🌐 Default Ports

| Service       | Ports |
| ------------- | ----- |
| Backend API   | 4010  |
| UI            | 80    |
| MinIO Console | 9001  |
| PostgreSQL    | 5432  |

---

## ⚠️ Storage Management

Artes Reporting System does not automatically clean up old reports. Over time, stored reports will consume disk space, and if left unmanaged, **the system may stop functioning** due to full storage.

To prevent this, you should adopt one of the following strategies:

### Option 1 — Scheduled Cleanup via API or function (Cron Job)

Set up a cron job to periodically delete old reports using the bulk delete endpoint:
```bash
# Example: Delete all reports from a specific project every Sunday at midnight
0 0 * * 0 curl -X DELETE "http://localhost/reports?project=my-project"
```

> ⚠️ Calling `DELETE /reports` **without any filters** will permanently remove **all reports** from both the database and MinIO.

---

### Option 2 — MinIO Bucket Lifecycle Policy

Configure an automatic expiration policy directly on your MinIO bucket so that objects are deleted after a set number of days.

#### Via MinIO Console (UI)

1. Open MinIO Console at `http://localhost:9001`
2. Login with your credentials (`artes` / `artes123` by default)
3. Navigate to **Buckets** → select **artes-reports**
4. Click on the **Lifecycle** tab
5. Click **Add Lifecycle Rule**
6. Set the following:
   - **Expiry** → toggle it on
   - **After** → enter the number of days (e.g. `30`)
7. Click **Save**

> MinIO will now automatically delete objects older than the specified number of days.

#### Via CLI
```bash
mc ilm rule add --expiry-days 30 local/artes-reports
```

This will automatically remove any report files older than 30 days at the storage level.

---

## 🐳 Docker Images

### Nginx

- **Image:** [`vahidaghayev/artes-nginx`](https://hub.docker.com/r/vahidaghayev/artes-nginx)

### Database

- **Image:** [`vahidaghayev/artes-db`](https://hub.docker.com/r/vahidaghayev/artes-db)

### Backend (API)

- **Image:** [`vahidaghayev/artes-report-service`](https://hub.docker.com/r/vahidaghayev/artes-report-service)

### Frontend (UI)

- **Image:** [`vahidaghayev/artes-report-ui`](https://hub.docker.com/r/vahidaghayev/artes-report-ui)

## 🔧 Configuration

Currently, the project **does not have a configuration file**.
If you want to change behavior, logic, UI, or defaults, you need to rebuild the Docker images.

### Steps

#### 1️⃣ Clone the Repository

```bash
git clone https://github.com/4gayev1/artes-reporting-system.git
cd artes-reporting-system
```

---

#### 2️⃣ Make Your Changes

- Update backend logic (API, storage, preview, etc.)
- Modify UI (design, fields, behavior)
- Adjust database initialization if needed

---

#### 3️⃣ Build & Push Multi-Architecture Images

> The following commands build images for **linux/amd64** and **linux/arm64** and push them to Docker Hub.

##### Nginx Image

> Rebuild this one after every change to `nginx/nginx.conf`. The large report and live run settings live there.

```bash
docker buildx build --platform=linux/amd64,linux/arm64 -t yourDockerHubUser/artes-nginx --push .
```

##### Database Image

```bash
docker buildx build --platform=linux/amd64,linux/arm64 -t yourDockerHubUser/artes-db --push .
```

##### Backend Image

```bash
docker buildx build --platform=linux/amd64,linux/arm64 -t yourDockerHubUser/artes-report-service --push .
```

##### Frontend Image

```bash
docker buildx build --platform=linux/amd64,linux/arm64 -t yourDockerHubUser/artes-report-ui --push .
```

> ⚠️ Make sure `docker buildx` is enabled and you are logged in to Docker Hub.

---

#### 4️⃣ Update Docker Compose

Replace image names in `docker-compose.yml` with your own:

```yaml
backend:
  image: yourDockerHubUser/artes-report-service

frontend:
  image: yourDockerHubUser/artes-report-ui

nginx:
  image: yourDockerHubUser/artes-nginx

db:
  image: yourDockerHubUser/artes-db
```

---

Your customized Artes Reporting System is now running with your own images 🚀

---

## 🛠️ Development

To modify or extend the project:

👉 **GitHub Repository**
[artes-reporting-system](https://github.com/4gayev1/artes-reporting-system)

---

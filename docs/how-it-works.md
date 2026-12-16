# How the Artes Reporting System works

![Overview](./how-it-works.svg)

## One run, start to finish

```mermaid
sequenceDiagram
    autonumber
    participant A as Artes / Artes Mobile
    participant W as Live watcher
    participant S as Service
    participant B as Browser (Live page)
    participant M as MinIO + Postgres

    A->>S: POST /live (name, project, type)
    S-->>A: runId
    A->>W: start watcher (separate process)
    loop every second while tests run
        W->>S: PUT /live/runId/files/name (attachments first, result json last)
        S-->>B: server sent event "test" (status, steps, counts)
    end
    A->>W: tests done, stop file
    W->>S: last sweep of the results folder
    A->>A: allure generate, zip
    A->>S: PUT /report/stream?live_id=runId (file streamed from disk)
    S->>S: extract zip once, read counts from export and widgets
    S->>M: upload original file, insert report and status rows
    S-->>B: server sent event "report" (run leaves Live, its page opens the report)
    B->>S: GET /preview/id
    S-->>B: redirect to extracted static files
```

## Several runs at once

Every run gets its own `runId` and its own folder, so runs never share state. Ten parallel CI jobs show up as ten cards on the Live page, each with its own counts. The count badge in the header shows how many are running.

```mermaid
flowchart LR
    J1[CI job 1] -->|runId a| S[Service]
    J2[CI job 2] -->|runId b| S
    J3[CI job 3] -->|runId c| S
    S --> L[(live_runs)]
    S -->|one SSE stream: run list| P[Live page]
    S -->|one SSE stream per open run| D[Run detail page]
```

## What is stored where

| Data | Where | Lifetime |
|---|---|---|
| Original zip or html | MinIO `artes-reports` | until the report is deleted |
| Extracted report | `reports_data` volume | until the report is deleted, rebuilt from MinIO if missing |
| Report metadata and counts | Postgres `reports`, `status` | until the report is deleted |
| Live results, screenshots, videos, traces | `reports_data` volume (`live/`) | deleted as soon as the final report is uploaded (the report has its own copy). Runs that end without a report: after 24 hours |
| Live run list | Postgres `live_runs` | same as above |

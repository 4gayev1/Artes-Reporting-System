import { Link } from "react-router-dom";
import { FiTrash2 } from "react-icons/fi";
import PageShell from "../components/PageShell";
import { Card, Code, Counts, Empty, RunStatus, StatusBar, useColors } from "../components/LiveParts";
import { useLiveRuns } from "../lib/liveRuns";
import { deleteLiveRun } from "../api";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";

dayjs.extend(relativeTime);

export default function LivePage() {
  const { runs, loaded, error } = useLiveRuns();
  const { t } = useColors();
  const running = runs.filter((r) => r.status === "running").length;

  return (
    <PageShell
      title="Live runs"
      subtitle={loaded ? (running ? `${running} running now` : "Nothing is running right now") : "Loading"}
    >
      {error && (
        <div role="alert" style={{ color: t.fail, marginBottom: 16, fontSize: 15 }}>
          The live runs could not be loaded.
        </div>
      )}

      {loaded && !error && runs.length === 0 && (
        <Empty title="No test run is streaming">
          Add <b>--live</b> to your Artes or Artes Mobile command. The run shows up here the moment it starts.
          <Code>{`npx artes -r --zip --live --uploadReport \\
  --reporterURL "${window.location.origin}/api/report"`}</Code>
        </Empty>
      )}

      {runs.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 16 }}>
          {runs.map((run) => (
            <Card key={run.id} style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14, position: "relative" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                <div style={{ minWidth: 0 }}>
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, overflowWrap: "anywhere" }}>
                    <Link to={`/live/${run.id}`} style={{ color: "inherit", textDecoration: "none" }}>
                      <span style={{ position: "absolute", inset: 0 }} />
                      {run.name}
                    </Link>
                  </h2>
                  <p style={{ margin: "4px 0 0", fontSize: 14, color: t.txtMut }}>
                    {run.project} · {run.type}
                  </p>
                </div>
                <RunStatus status={run.status} />
              </div>
              <StatusBar counts={run.counts} />
              <Counts counts={run.counts} />
              <p style={{ margin: 0, fontSize: 14, color: t.txtMut }}>
                {run.counts?.total ?? 0} tests so far, started {dayjs(run.started_at).fromNow()}
              </p>
              {run.status !== "running" && (
                <button
                  onClick={() => deleteLiveRun(run.id).catch(() => {})}
                  aria-label={`Remove ${run.name}`}
                  title="Remove"
                  style={{
                    position: "relative",
                    alignSelf: "flex-end",
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    border: `1.5px solid ${t.bdr}`,
                    background: t.inputBg,
                    color: t.txtSub,
                    cursor: "pointer",
                  }}
                >
                  <FiTrash2 size={15} />
                </button>
              )}
            </Card>
          ))}
        </div>
      )}
    </PageShell>
  );
}

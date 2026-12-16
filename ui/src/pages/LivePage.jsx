import { Link } from "react-router-dom";
import PageShell from "../components/PageShell";
import { Card, Code, Counts, Empty, RunStatus, StatusBar, useColors } from "../components/LiveParts";
import { useLiveRuns } from "../lib/liveRuns";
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
          Add <b>--live</b> to your Artes or Artes Mobile command. The run shows up here the moment it starts, and its report is uploaded when it ends.
          <Code>{`npx artes --live \\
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
            </Card>
          ))}
        </div>
      )}
    </PageShell>
  );
}

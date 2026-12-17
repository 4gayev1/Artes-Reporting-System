import { useEffect, useMemo, useReducer, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { FiAlertTriangle, FiArrowLeft, FiCheckCircle, FiChevronRight, FiExternalLink, FiMinusCircle, FiXCircle } from "react-icons/fi";
import PageShell from "../components/PageShell";
import { Card, Counts, Empty, RunStatus, STATUS_KEYS, STATUS_LABEL, StatusBar, passRate, useColors } from "../components/LiveParts";
import { EvidenceModal, EvidenceThumb, kindOf } from "../components/Evidence";
import { AttachmentRow, StepTree, allAttachments } from "../components/StepTree";

const ICON = { passed: FiCheckCircle, failed: FiXCircle, broken: FiAlertTriangle, skipped: FiMinusCircle, unknown: FiAlertTriangle };

function duration(ms) {
  if (ms == null || Number.isNaN(ms)) return "";
  if (ms < 1000) return `${Math.max(0, Math.round(ms))} ms`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min ${s % 60} s` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

function reducer(state, a) {
  switch (a.type) {
    case "snapshot":
      return { ...state, loaded: true, run: a.run, tests: new Map(a.tests.map((t) => [t.uuid, t])), counts: a.run.counts };
    case "test": {
      const tests = new Map(state.tests);
      tests.set(a.test.uuid, a.test);
      return { ...state, tests, counts: a.counts };
    }
    case "finished":
      return { ...state, run: a.run };
    case "report":
      return { ...state, reportId: a.reportId };
    case "missing":
      return { ...state, loaded: true, missing: true };
    default:
      return state;
  }
}

function StatusIcon({ status, size = 16 }) {
  const { status: colors } = useColors();
  const Icon = ICON[status] || FiAlertTriangle;
  return <Icon size={size} color={colors[status] || colors.unknown} aria-label={STATUS_LABEL[status] || "Unknown"} style={{ flexShrink: 0 }} />;
}

function TestRow({ runId, test }) {
  const { t, status } = useColors();
  const failing = test.status === "failed" || test.status === "broken";
  const [open, setOpen] = useState(failing);
  const [viewing, setViewing] = useState(null); // attachment shown full screen
  const ms = test.start && test.stop ? test.stop - test.start : null;

  const items = useMemo(() => allAttachments(test), [test]);
  const openAttachment = (att) => {
    const i = items.findIndex((x) => x.source === att.source);
    setViewing(i >= 0 ? i : null);
  };
  // screenshots, videos and traces from hooks keep their previews; text from hooks becomes rows
  const media = (test.attachments || []).filter((x) => ["image", "video", "trace"].includes(kindOf(x)));
  const otherTestAtts = (test.attachments || []).filter((x) => !media.includes(x));

  return (
    <li style={{ borderBottom: `1.5px solid ${t.bdr}`, listStyle: "none" }}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", padding: "14px 20px", background: "none", border: "none", color: "inherit", cursor: "pointer", textAlign: "left", fontFamily: "inherit" }}
      >
        <FiChevronRight size={14} aria-hidden style={{ flexShrink: 0, transform: open ? "rotate(90deg)" : "none", transition: "transform .3s cubic-bezier(0.22,1,0.36,1)" }} />
        <StatusIcon status={test.status} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 15, fontWeight: 600, overflowWrap: "anywhere" }}>{test.name}</span>
          {test.feature && <span style={{ display: "block", fontSize: 13, color: t.txtMut }}>{test.feature}</span>}
        </span>
        {ms != null && <span style={{ fontSize: 13, color: t.txtMut, fontVariantNumeric: "tabular-nums" }}>{duration(ms)}</span>}
      </button>

      {open && (
        <div style={{ padding: "0 20px 18px 48px", display: "flex", flexDirection: "column", gap: 12 }}>
          {test.message && (
            <pre style={{ margin: 0, padding: 12, borderRadius: 10, whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontFamily: "'Geist Mono Variable', monospace", fontSize: 13, border: `1.5px solid ${failing ? status.failed : t.bdr}`, color: failing ? status.failed : t.txtSub }}>
              {test.message}
            </pre>
          )}
          {test.steps.length > 0 && <StepTree runId={runId} steps={test.steps} onOpen={openAttachment} />}
          {(media.length > 0 || otherTestAtts.length > 0) && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: t.txtMut }}>Attachments</span>
              {media.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-start" }}>
                  {media.map((x, i) => (
                    <EvidenceThumb key={`${x.source}-${i}`} runId={runId} a={x} onOpen={() => openAttachment(x)} />
                  ))}
                </div>
              )}
              {otherTestAtts.length > 0 && (
                <ul style={{ margin: 0, padding: 0 }}>
                  {otherTestAtts.map((x, i) => (
                    <AttachmentRow key={`${x.source}-${i}`} runId={runId} a={x} onOpen={openAttachment} />
                  ))}
                </ul>
              )}
            </div>
          )}
          {test.trace && (
            <details>
              <summary style={{ cursor: "pointer", fontSize: 14, fontWeight: 600 }}>Stack trace</summary>
              <pre style={{ margin: "8px 0 0", padding: 12, borderRadius: 10, whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontFamily: "'Geist Mono Variable', monospace", fontSize: 12, border: `1.5px solid ${t.bdr}` }}>{test.trace}</pre>
            </details>
          )}
        </div>
      )}
      {viewing !== null && items[viewing] && (
        <EvidenceModal runId={runId} items={items} index={viewing} onIndex={setViewing} onClose={() => setViewing(null)} />
      )}
    </li>
  );
}

function Elapsed({ run }) {
  const [now, setNow] = useState(Date.now());
  const running = run.status === "running";
  useEffect(() => {
    if (!running) return;
    const i = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(i);
  }, [running]);
  const end = running ? now : new Date(run.finished_at || run.updated_at).getTime();
  return <>{duration(Math.max(0, end - new Date(run.started_at).getTime()))}</>;
}

export default function LiveRunPage() {
  const { id } = useParams();
  const { t, dark } = useColors();
  const [state, dispatch] = useReducer(reducer, { loaded: false, run: null, tests: new Map(), counts: {}, reportId: null, missing: false });
  const [filter, setFilter] = useState("all");
  const [reconnecting, setReconnecting] = useState(false);

  useEffect(() => {
    const source = new EventSource(`/api/live/${id}/events`);
    const on = (name, fn) => source.addEventListener(name, (e) => fn(JSON.parse(e.data)));
    on("snapshot", (s) => dispatch({ type: "snapshot", run: s.run, tests: s.tests }));
    on("test", (m) => dispatch({ type: "test", test: m.test, counts: m.counts }));
    on("finished", (m) => dispatch({ type: "finished", run: m.run }));
    on("report", (m) => dispatch({ type: "report", reportId: m.report_id }));
    source.onopen = () => setReconnecting(false);
    source.onerror = () => {
      if (source.readyState === EventSource.CLOSED) dispatch({ type: "missing" });
      else setReconnecting(true);
    };
    return () => source.close();
  }, [id]);

  const tests = useMemo(
    () =>
      [...state.tests.values()]
        .filter((x) => filter === "all" || x.status === filter)
        .sort((a, b) => (b.stop || b.start || 0) - (a.stop || a.start || 0)),
    [state.tests, filter],
  );

  const back = (
    <Link to="/live" style={{ display: "inline-flex", alignItems: "center", gap: 6, color: t.txtSub, fontSize: 14, fontWeight: 600, textDecoration: "none", marginBottom: 16 }}>
      <FiArrowLeft size={14} /> Live runs
    </Link>
  );

  if (state.missing) {
    return (
      <PageShell title="Run not found">
        {back}
        <Empty title="This run is no longer available">Live shows running tests only. Finished runs are in Reports.</Empty>
      </PageShell>
    );
  }
  if (!state.loaded) return <PageShell title="Live run" subtitle="Loading">{back}</PageShell>;

  const { run, counts } = state;
  const reportId = state.reportId || run.report_id;

  // live is for running tests: once the report is uploaded, the run page only points to it
  if (reportId) {
    return (
      <PageShell title={run.name} subtitle={<>{run.project} · {run.type} · <RunStatus status="finished" /></>}>
        {back}
        <Card style={{ padding: 32, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 14 }}>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>This run is finished</h2>
          <p role="status" style={{ margin: 0, color: t.txtMut, fontSize: 15, maxWidth: 640 }}>
            The results, screenshots, videos and traces are in the report.
          </p>
          <a href={`/api/preview/${reportId}`} style={{ display: "inline-flex", alignItems: "center", gap: 8, background: t.acc, color: "#fff", padding: "10px 18px", borderRadius: 10, fontWeight: 700, textDecoration: "none", fontSize: 15 }}>
            <FiExternalLink size={15} /> Open report
          </a>
        </Card>
      </PageShell>
    );
  }

  return (
    <PageShell
      title={run.name}
      subtitle={
        <>
          {run.project} · {run.type} · <Elapsed run={run} /> · <RunStatus status={run.status} />
        </>
      }
    >
      {back}

      {reconnecting && run.status === "running" && (
        <div role="alert" style={{ color: t.fail, marginBottom: 16, fontSize: 15 }}>Connection lost. Reconnecting, the list catches up on its own.</div>
      )}

      <Card style={{ padding: 20, marginBottom: 16, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <span style={{ fontSize: 28, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{passRate(counts)}%</span>
          <span style={{ fontSize: 14, color: t.txtMut }}>{counts.total ?? 0} tests</span>
        </div>
        <StatusBar counts={counts} />
        <Counts counts={counts} />
      </Card>

      <div role="group" aria-label="Filter by result" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        {["all", ...STATUS_KEYS.filter((k) => counts[k])].map((k) => {
          const on = filter === k;
          return (
            <button
              key={k}
              aria-pressed={on}
              onClick={() => setFilter(k)}
              style={{ padding: "9px 14px", borderRadius: 10, fontFamily: "inherit", fontSize: 14, fontWeight: 600, cursor: "pointer", border: `1.5px solid ${on ? t.acc : t.bdr}`, background: on ? (dark ? "#10244a" : "#eff6ff") : t.inputBg, color: on ? t.acc : t.txtSub }}
            >
              {k === "all" ? "All" : STATUS_LABEL[k]} <span style={{ fontVariantNumeric: "tabular-nums" }}>{k === "all" ? counts.total ?? 0 : counts[k]}</span>
            </button>
          );
        })}
      </div>

      {tests.length === 0 ? (
        <Empty title={run.status === "running" ? "Waiting for the first test to finish" : "No tests were reported"}>
          {run.status === "running" ? "Results show up here one by one while the tests run. No need to refresh." : "This run ended without any results."}
        </Empty>
      ) : (
        <Card>
          <ul aria-live="polite" style={{ margin: 0, padding: 0 }}>
            {tests.map((x) => (
              <TestRow key={x.uuid} runId={id} test={x} />
            ))}
          </ul>
        </Card>
      )}
    </PageShell>
  );
}

import { useEffect, useMemo, useReducer, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { FiAlertTriangle, FiArrowLeft, FiCheckCircle, FiChevronRight, FiExternalLink, FiMinusCircle, FiXCircle } from "react-icons/fi";
import PageShell from "../components/PageShell";
import { Card, Counts, Empty, RunStatus, STATUS_KEYS, STATUS_LABEL, StatusBar, passRate, useColors } from "../components/LiveParts";
import { liveFileUrl } from "../api";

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

const TRACE = "application/vnd.allure.playwright-trace";

function Attachment({ runId, a }) {
  const { t } = useColors();
  const url = liveFileUrl(runId, a.source);
  const abs = window.location.origin + url;
  // the hosted trace viewer fetches the file from this browser, so it needs https or localhost
  const canUseViewer = window.location.protocol === "https:" || window.location.hostname === "localhost";
  const caption = <span style={{ display: "block", fontSize: 12, color: t.txtMut, marginBottom: 4 }}>{a.name}</span>;

  if (a.type?.startsWith("image/")) {
    return (
      <figure style={{ margin: 0 }}>
        {caption}
        <a href={url} target="_blank" rel="noreferrer">
          <img src={url} alt={a.name} loading="lazy" style={{ maxHeight: 280, maxWidth: "100%", borderRadius: 10, border: `1.5px solid ${t.bdr}` }} />
        </a>
      </figure>
    );
  }
  if (a.type?.startsWith("video/")) {
    return (
      <figure style={{ margin: 0 }}>
        {caption}
        <video src={url} controls preload="none" aria-label={a.name} style={{ maxHeight: 280, maxWidth: "100%", borderRadius: 10 }} />
      </figure>
    );
  }
  if (a.type === TRACE) {
    return (
      <div style={{ border: `1.5px solid ${t.bdr}`, borderRadius: 10, padding: 12, fontSize: 14, display: "flex", flexDirection: "column", gap: 6 }}>
        <b>Playwright trace</b>
        <span style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
          <a href={url} download style={{ color: t.acc }}>Download trace.zip</a>
          {canUseViewer && (
            <a href={`https://trace.playwright.dev/?trace=${encodeURIComponent(abs)}`} target="_blank" rel="noreferrer" style={{ color: t.acc }}>
              Open in trace viewer
            </a>
          )}
        </span>
        <span style={{ color: t.txtMut, fontSize: 12 }}>
          Or run <code>npx playwright show-trace trace.zip</code>. The final report also embeds it.
        </span>
      </div>
    );
  }
  return (
    <a href={url} target="_blank" rel="noreferrer" style={{ color: t.acc, fontSize: 14 }}>
      {a.name}
    </a>
  );
}

function TestRow({ runId, test }) {
  const { t, status } = useColors();
  const failing = test.status === "failed" || test.status === "broken";
  const [open, setOpen] = useState(failing);
  const ms = test.start && test.stop ? test.stop - test.start : null;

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
        <div style={{ padding: "0 20px 18px 62px", display: "flex", flexDirection: "column", gap: 14 }}>
          {test.message && (
            <pre style={{ margin: 0, padding: 12, borderRadius: 10, whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontFamily: "'Geist Mono Variable', monospace", fontSize: 13, border: `1.5px solid ${failing ? status.failed : t.bdr}`, color: failing ? status.failed : t.txtSub }}>
              {test.message}
            </pre>
          )}
          {test.steps.length > 0 && (
            <ol style={{ margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
              {test.steps.map((s, i) => (
                <li key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 14, paddingLeft: s.depth * 16, listStyle: "none" }}>
                  <StatusIcon status={s.status} size={14} />
                  <span style={{ overflowWrap: "anywhere" }}>{s.name}</span>
                </li>
              ))}
            </ol>
          )}
          {test.attachments.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-start" }}>
              {test.attachments.map((a, i) => (
                <Attachment key={`${a.source}-${i}`} runId={runId} a={a} />
              ))}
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
        <Empty title="This run is no longer available">Runs are removed once their final report is uploaded, or 24 hours after they end.</Empty>
      </PageShell>
    );
  }
  if (!state.loaded) return <PageShell title="Live run" subtitle="Loading">{back}</PageShell>;

  const { run, counts } = state;
  const reportId = state.reportId || run.report_id;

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

      {reportId && (
        <Card style={{ padding: "16px 20px", marginBottom: 16, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span role="status" style={{ fontSize: 15, fontWeight: 600 }}>The final report is ready.</span>
          <a href={`/api/preview/${reportId}`} style={{ display: "inline-flex", alignItems: "center", gap: 8, background: t.acc, color: "#fff", padding: "10px 18px", borderRadius: 10, fontWeight: 700, textDecoration: "none", fontSize: 15 }}>
            <FiExternalLink size={15} /> Open report
          </a>
        </Card>
      )}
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

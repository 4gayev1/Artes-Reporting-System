import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { FiAlertTriangle, FiArrowLeft, FiCheckCircle, FiChevronRight, FiExternalLink, FiMinusCircle, FiSearch, FiX, FiXCircle } from "react-icons/fi";
import PageShell from "../components/PageShell";
import { Card, Counts, Empty, RunStatus, STATUS_KEYS, STATUS_LABEL, StatusBar, passRate, useColors } from "../components/LiveParts";
import { EvidenceModal, EvidenceThumb, kindOf } from "../components/Evidence";
import { AttachmentRow, StepTree, allAttachments } from "../components/StepTree";
import { getLiveTest, getLiveTests } from "../api";

const ICON = { passed: FiCheckCircle, failed: FiXCircle, broken: FiAlertTriangle, skipped: FiMinusCircle, unknown: FiAlertTriangle };
const PAGE_SIZE = 50;

function duration(ms) {
  if (ms == null || Number.isNaN(ms)) return "";
  if (ms < 1000) return `${Math.max(0, Math.round(ms))} ms`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min ${s % 60} s` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

function runReducer(state, a) {
  switch (a.type) {
    case "snapshot":
      return { ...state, loaded: true, run: a.run, counts: a.run.counts };
    case "counts":
      return { ...state, counts: a.counts };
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

const matches = (test, status, q) =>
  (status === "all" || test.status === status) &&
  (!q || (test.name || "").toLowerCase().includes(q) || (test.feature || "").toLowerCase().includes(q));

/**
 * The test list, one page at a time. Only names and statuses are loaded;
 * steps and attachments load when a row is opened. Search and status filter
 * run on the server, so the full list is never downloaded.
 */
function useLiveTests(runId, status, query) {
  const q = query.trim().toLowerCase();
  const [list, setList] = useState({ items: [], total: 0, loading: true, error: false, done: false });
  const offset = useRef(0);
  const request = useRef(0);
  const busy = useRef(false);

  const load = useCallback(
    (reset) => {
      if (busy.current && !reset) return;
      const id = ++request.current;
      busy.current = true;
      if (reset) offset.current = 0;
      setList((l) => ({ ...(reset ? { items: [], total: 0, done: false } : l), loading: true, error: false }));
      getLiveTests(runId, { offset: offset.current, limit: PAGE_SIZE, status, q })
        .then(({ data }) => {
          if (id !== request.current) return;
          offset.current += data.tests.length;
          setList((l) => {
            const seen = new Set(l.items.map((x) => x.uuid));
            const items = [...l.items, ...data.tests.filter((x) => !seen.has(x.uuid))];
            return { items, total: data.total, loading: false, error: false, done: offset.current >= data.total };
          });
        })
        .catch(() => id === request.current && setList((l) => ({ ...l, loading: false, error: true })))
        .finally(() => {
          if (id === request.current) busy.current = false;
        });
    },
    [runId, status, q],
  );

  useEffect(() => load(true), [load]);

  /** A test finished or changed while the page is open. */
  const onLiveTest = useCallback(
    (test) => {
      setList((l) => {
        const i = l.items.findIndex((x) => x.uuid === test.uuid);
        const fits = matches(test, status, q);
        if (i >= 0) {
          const items = [...l.items];
          if (fits) items[i] = test;
          else items.splice(i, 1);
          return { ...l, items, total: fits ? l.total : l.total - 1 };
        }
        if (!fits) return l;
        offset.current += 1; // the server list now has one more row before the next page
        return { ...l, items: [test, ...l.items], total: l.total + 1 };
      });
    },
    [status, q],
  );

  return { ...list, loadMore: () => load(false), retry: () => load(true), onLiveTest };
}

function StatusIcon({ status, size = 16 }) {
  const { status: colors } = useColors();
  const Icon = ICON[status] || FiAlertTriangle;
  return <Icon size={size} color={colors[status] || colors.unknown} aria-label={STATUS_LABEL[status] || "Unknown"} style={{ flexShrink: 0 }} />;
}

/** Steps, attachments and error of one test, loaded when its row is opened. */
function TestDetail({ runId, test }) {
  const { t, status } = useColors();
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState(false);
  const [viewing, setViewing] = useState(null);
  const failing = test.status === "failed" || test.status === "broken";
  const version = `${test.status}|${test.stop}`;

  useEffect(() => {
    let alive = true;
    setError(false);
    getLiveTest(runId, test.uuid)
      .then(({ data }) => alive && setDetail(data))
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [runId, test.uuid, version]);

  const items = useMemo(() => (detail ? allAttachments(detail) : []), [detail]);
  if (error) return <div style={{ padding: "0 20px 16px 48px", color: t.fail, fontSize: 14 }}>The details could not be loaded.</div>;
  if (!detail) return <div style={{ padding: "0 20px 16px 48px", color: t.txtMut, fontSize: 14 }}>Loading details…</div>;

  const openAttachment = (att) => {
    const i = items.findIndex((x) => x.source === att.source);
    setViewing(i >= 0 ? i : null);
  };
  const media = (detail.attachments || []).filter((x) => ["image", "video", "trace"].includes(kindOf(x)));
  const otherTestAtts = (detail.attachments || []).filter((x) => !media.includes(x));

  return (
    <div style={{ padding: "0 20px 18px 48px", display: "flex", flexDirection: "column", gap: 12 }}>
      {detail.message && (
        <pre style={{ margin: 0, padding: 12, borderRadius: 10, whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontFamily: "'Geist Mono Variable', monospace", fontSize: 13, border: `1.5px solid ${failing ? status.failed : t.bdr}`, color: failing ? status.failed : t.txtSub }}>
          {detail.message}
        </pre>
      )}
      {detail.steps?.length > 0 && <StepTree runId={runId} steps={detail.steps} onOpen={openAttachment} />}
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
      {detail.trace && (
        <details>
          <summary style={{ cursor: "pointer", fontSize: 14, fontWeight: 600 }}>Stack trace</summary>
          <pre style={{ margin: "8px 0 0", padding: 12, borderRadius: 10, whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontFamily: "'Geist Mono Variable', monospace", fontSize: 12, border: `1.5px solid ${t.bdr}` }}>{detail.trace}</pre>
        </details>
      )}
      {viewing !== null && items[viewing] && (
        <EvidenceModal runId={runId} items={items} index={viewing} onIndex={setViewing} onClose={() => setViewing(null)} />
      )}
    </div>
  );
}

function TestRow({ runId, test }) {
  const { t } = useColors();
  const [open, setOpen] = useState(false);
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
      {open && <TestDetail runId={runId} test={test} />}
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

/** Loads the next page when the end of the list scrolls into view. */
function LoadMore({ list }) {
  const { t } = useColors();
  const ref = useRef(null);
  const { done, loading, error, loadMore } = list;

  useEffect(() => {
    if (done || error || !ref.current) return;
    const io = new IntersectionObserver((entries) => entries[0].isIntersecting && loadMore(), { rootMargin: "600px 0px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [done, error, loadMore, list.items.length]);

  const row = { padding: "16px 20px", fontSize: 14, color: t.txtMut, textAlign: "center", listStyle: "none" };
  if (error) {
    return (
      <li style={row}>
        Could not load more tests.{" "}
        <button type="button" onClick={loadMore} style={{ border: "none", background: "none", color: t.acc, cursor: "pointer", fontFamily: "inherit", fontSize: 14, fontWeight: 600 }}>
          Try again
        </button>
      </li>
    );
  }
  if (done) return list.items.length > PAGE_SIZE ? <li style={row}>All {list.total} tests shown</li> : null;
  return (
    <li ref={ref} style={row} aria-busy={loading}>
      <span className="live-loader" aria-hidden /> Loading more tests…
    </li>
  );
}

export default function LiveRunPage() {
  const { id } = useParams();
  const { t, dark } = useColors();
  const [state, dispatch] = useReducer(runReducer, { loaded: false, run: null, counts: {}, reportId: null, missing: false });
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [reconnecting, setReconnecting] = useState(false);
  const list = useLiveTests(id, filter, query);
  const onLiveTest = useRef(list.onLiveTest);
  onLiveTest.current = list.onLiveTest;

  // the name search is sent to the server a moment after typing stops
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const source = new EventSource(`/api/live/${id}/events`);
    const on = (name, fn) => source.addEventListener(name, (e) => fn(JSON.parse(e.data)));
    on("snapshot", (s) => dispatch({ type: "snapshot", run: s.run }));
    on("test", (m) => {
      dispatch({ type: "counts", counts: m.counts });
      onLiveTest.current(m.test);
    });
    on("finished", (m) => dispatch({ type: "finished", run: m.run }));
    on("report", (m) => dispatch({ type: "report", reportId: m.report_id }));
    source.onopen = () => setReconnecting(false);
    source.onerror = () => {
      if (source.readyState === EventSource.CLOSED) dispatch({ type: "missing" });
      else setReconnecting(true);
    };
    return () => source.close();
  }, [id]);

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

  const searching = Boolean(query.trim());
  const emptyText = searching || filter !== "all"
    ? { title: "No tests match", body: "Try another name or status. New results that match show up here on their own." }
    : run.status === "running"
      ? { title: "Waiting for the first test to finish", body: "Results show up here one by one while the tests run. No need to refresh." }
      : { title: "No tests were reported", body: "This run ended without any results." };

  return (
    <PageShell
      title={run.name}
      subtitle={
        <>
          {run.project} · {run.type} · <Elapsed run={run} /> · <RunStatus status={run.status} />
        </>
      }
    >
      <style>{`
        @keyframes liveSpin { to { transform: rotate(360deg); } }
        .live-loader { display: inline-block; width: 14px; height: 14px; margin-right: 8px; vertical-align: -2px; border-radius: 50%;
          border: 2px solid ${t.bdr}; border-top-color: ${t.acc}; animation: liveSpin .8s linear infinite; }
        @media (prefers-reduced-motion: reduce) { .live-loader { animation-duration: 2.4s; } }
      `}</style>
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

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12, alignItems: "center" }}>
        <label style={{ position: "relative", flex: "1 1 260px", maxWidth: 420 }}>
          <span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Search tests by name</span>
          <FiSearch size={15} aria-hidden style={{ position: "absolute", left: 12, top: 12, color: t.txtMut }} />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tests by name"
            style={{ width: "100%", boxSizing: "border-box", padding: "9px 34px 9px 34px", borderRadius: 10, border: `1.5px solid ${t.bdr}`, background: t.inputBg, color: t.txtMain, fontFamily: "inherit", fontSize: 14 }}
          />
          {search && (
            <button type="button" aria-label="Clear search" onClick={() => setSearch("")} style={{ position: "absolute", right: 6, top: 6, width: 26, height: 26, border: "none", background: "none", color: t.txtMut, cursor: "pointer" }}>
              <FiX size={14} aria-hidden />
            </button>
          )}
        </label>
        <div role="group" aria-label="Filter by result" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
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
      </div>

      {searching && !list.loading && (
        <p aria-live="polite" style={{ margin: "0 0 10px", fontSize: 13, color: t.txtMut }}>
          {list.total} {list.total === 1 ? "test matches" : "tests match"} “{query.trim()}”
        </p>
      )}

      {list.items.length === 0 && list.loading ? (
        <Card style={{ padding: 24, color: t.txtMut, fontSize: 14 }}>
          <span className="live-loader" aria-hidden /> Loading tests…
        </Card>
      ) : list.items.length === 0 && list.error ? (
        <Card style={{ padding: 24, fontSize: 14, color: t.fail }}>
          The tests could not be loaded.{" "}
          <button type="button" onClick={list.retry} style={{ border: "none", background: "none", color: t.acc, cursor: "pointer", fontFamily: "inherit", fontSize: 14, fontWeight: 600 }}>
            Try again
          </button>
        </Card>
      ) : list.items.length === 0 ? (
        <Empty title={emptyText.title}>{emptyText.body}</Empty>
      ) : (
        <Card>
          <ul aria-live="polite" style={{ margin: 0, padding: 0 }}>
            {list.items.map((x) => (
              <TestRow key={x.uuid} runId={id} test={x} />
            ))}
            <LoadMore list={list} />
          </ul>
        </Card>
      )}
    </PageShell>
  );
}

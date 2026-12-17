import { useEffect, useState } from "react";
import {
  FiAlertTriangle,
  FiCheckCircle,
  FiChevronRight,
  FiFileText,
  FiFilm,
  FiImage,
  FiLayers,
  FiMaximize2,
  FiMinusCircle,
  FiXCircle,
} from "react-icons/fi";
import { liveFileUrl } from "../api";
import { STATUS_LABEL, useColors } from "./LiveParts";
import { kindOf } from "./Evidence";

const STATUS_ICON = { passed: FiCheckCircle, failed: FiXCircle, broken: FiAlertTriangle, skipped: FiMinusCircle };
const KIND_ICON = { image: FiImage, video: FiFilm, trace: FiLayers, text: FiFileText, file: FiFileText };
const PREVIEW_LIMIT = 512 * 1024;

export function formatSize(n) {
  if (n == null) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KiB`;
  return `${(n / 1024 / 1024).toFixed(1)} MiB`;
}

function duration(ms) {
  if (ms == null || Number.isNaN(ms)) return "";
  if (ms < 1000) return `${Math.max(0, Math.round(ms))}ms`;
  const s = ms / 1000;
  return s < 60 ? `${s.toFixed(s < 10 ? 1 : 0)}s` : `${Math.floor(s / 60)}m ${Math.round(s % 60)}s`;
}

/** Text of an attachment, pretty printed when it is JSON. Loaded once, when first shown. */
const textCache = new Map();
export function useAttachmentText(url, type, full = false) {
  const key = `${url}|${full}`;
  const [state, setState] = useState(() => textCache.get(key) || { loading: true });
  useEffect(() => {
    if (textCache.has(key)) return setState(textCache.get(key));
    let alive = true;
    fetch(url, full ? {} : { headers: { Range: `bytes=0-${PREVIEW_LIMIT - 1}` } })
      .then(async (res) => {
        if (!res.ok && res.status !== 206) throw new Error(`HTTP ${res.status}`);
        const raw = await res.text();
        const total = Number((res.headers.get("content-range") || "").split("/")[1]) || raw.length;
        const cut = !full && total > raw.length;
        let text = raw;
        const looksJson = /json/i.test(type || "") || /^\s*[[{]/.test(raw);
        if (looksJson && !cut) {
          try {
            text = JSON.stringify(JSON.parse(raw), null, 2);
          } catch {
            /* not valid JSON, show as it is */
          }
        }
        const value = { text, cut };
        textCache.set(key, value);
        if (alive) setState(value);
      })
      .catch((err) => alive && setState({ error: err.message }));
    return () => {
      alive = false;
    };
  }, [key, url, type, full]);
  return state;
}

export function TextBlock({ url, type, full = false, maxHeight = 420 }) {
  const { t, dark } = useColors();
  const { loading, error, text, cut } = useAttachmentText(url, type, full);
  const box = {
    margin: 0,
    padding: 12,
    borderRadius: 8,
    background: dark ? "#060e1f" : "#f8fafc",
    border: `1.5px solid ${t.bdr}`,
    color: t.txtSub,
    fontFamily: "'Geist Mono Variable', monospace",
    fontSize: 12.5,
    lineHeight: 1.55,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    maxHeight: full ? "none" : maxHeight,
    overflow: "auto",
  };
  if (loading) return <div style={{ ...box, color: t.txtMut }}>Loading…</div>;
  if (error) return <div style={{ ...box, color: t.fail }}>Could not load the attachment ({error}).</div>;
  return (
    <>
      <pre style={box}>{text || "(empty)"}</pre>
      {cut && (
        <a href={url} download style={{ fontSize: 12, color: t.acc }}>
          Showing the first 512 KiB. Download the full file
        </a>
      )}
    </>
  );
}

/** One attachment, as a collapsible row under the step that made it (like Allure). */
export function AttachmentRow({ runId, a, onOpen, depth = 0 }) {
  const { t } = useColors();
  const [open, setOpen] = useState(false);
  const kind = kindOf(a);
  const Icon = KIND_ICON[kind] || FiFileText;
  const url = liveFileUrl(runId, a.source);

  const row = {
    display: "flex",
    alignItems: "center",
    gap: 8,
    width: "100%",
    padding: "6px 8px",
    background: "none",
    border: "none",
    borderRadius: 8,
    color: t.txtSub,
    cursor: "pointer",
    textAlign: "left",
    fontFamily: "inherit",
    fontSize: 14,
  };

  return (
    <li style={{ listStyle: "none", paddingLeft: depth * 18 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} style={row}>
          <FiChevronRight size={13} aria-hidden style={{ flexShrink: 0, transform: open ? "rotate(90deg)" : "none", transition: "transform .25s cubic-bezier(0.22,1,0.36,1)" }} />
          <Icon size={14} aria-hidden style={{ flexShrink: 0 }} />
          <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>{a.name}</span>
          <span style={{ fontSize: 12, color: t.txtMut, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{formatSize(a.size)}</span>
        </button>
        <button
          type="button"
          onClick={() => onOpen(a)}
          aria-label={`Open ${a.name} full screen`}
          title="Open full screen"
          style={{ ...row, width: "auto", padding: 6, flexShrink: 0 }}
        >
          <FiMaximize2 size={13} aria-hidden />
        </button>
      </div>
      {open && (
        <div style={{ margin: "4px 0 8px 30px" }}>
          {kind === "image" && (
            <button type="button" onClick={() => onOpen(a)} style={{ padding: 0, border: "none", background: "none", cursor: "zoom-in" }} aria-label={`Open ${a.name}`}>
              <img src={url} alt={a.name} style={{ maxWidth: "100%", maxHeight: 360, borderRadius: 8, border: `1.5px solid ${t.bdr}` }} />
            </button>
          )}
          {kind === "video" && <video src={url} controls preload="metadata" style={{ maxWidth: "100%", maxHeight: 360, borderRadius: 8 }} />}
          {kind === "trace" && (
            <button type="button" onClick={() => onOpen(a)} style={{ ...row, width: "auto", border: `1.5px solid ${t.bdr}`, padding: "8px 12px", fontWeight: 600 }}>
              <FiLayers size={14} aria-hidden /> Open trace viewer
            </button>
          )}
          {kind === "text" && <TextBlock url={url} type={a.type} />}
          {kind === "file" && (
            <a href={url} download style={{ fontSize: 13, color: t.acc }}>
              Download {a.name}
            </a>
          )}
        </div>
      )}
    </li>
  );
}

function StatusIcon({ status }) {
  const { status: colors } = useColors();
  const Icon = STATUS_ICON[status] || FiAlertTriangle;
  return <Icon size={14} color={colors[status] || colors.unknown} aria-label={STATUS_LABEL[status] || "Unknown"} style={{ flexShrink: 0, marginTop: 3 }} />;
}

function StepNode({ runId, step, depth, onOpen }) {
  const { t } = useColors();
  const failing = step.status === "failed" || step.status === "broken";
  const [open, setOpen] = useState(failing);

  if (step.attachment) {
    return (
      <>
        {step.attachments.map((a, i) => (
          <AttachmentRow key={`${a.source}-${i}`} runId={runId} a={a} onOpen={onOpen} depth={depth} />
        ))}
      </>
    );
  }

  const children = step.steps || [];
  const subSteps = children.filter((c) => !c.attachment).length;
  const atts = (step.attachments || []).length + children.filter((c) => c.attachment).reduce((n, c) => n + c.attachments.length, 0);
  const expandable = children.length > 0 || (step.attachments || []).length > 0;
  const ms = step.start && step.stop ? step.stop - step.start : null;
  const hint = [subSteps && `${subSteps} sub-step${subSteps > 1 ? "s" : ""}`, atts && `${atts} attachment${atts > 1 ? "s" : ""}`].filter(Boolean).join(", ");

  return (
    <li style={{ listStyle: "none", paddingLeft: depth * 18 }}>
      <button
        type="button"
        aria-expanded={expandable ? open : undefined}
        onClick={() => expandable && setOpen((o) => !o)}
        style={{ display: "flex", alignItems: "flex-start", gap: 8, width: "100%", padding: "6px 8px", background: "none", border: "none", borderRadius: 8, color: "inherit", cursor: expandable ? "pointer" : "default", textAlign: "left", fontFamily: "inherit", fontSize: 14 }}
      >
        <FiChevronRight size={13} aria-hidden style={{ flexShrink: 0, marginTop: 3, visibility: expandable ? "visible" : "hidden", transform: open ? "rotate(90deg)" : "none", transition: "transform .25s cubic-bezier(0.22,1,0.36,1)" }} />
        <StatusIcon status={step.status} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", overflowWrap: "anywhere" }}>{step.name}</span>
          {hint && !open && <span style={{ display: "block", fontSize: 12, color: t.txtMut }}>{hint}</span>}
        </span>
        {ms != null && <span style={{ fontSize: 12, color: t.txtMut, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", marginTop: 2 }}>{duration(ms)}</span>}
      </button>
      {open && expandable && (
        <ul style={{ margin: 0, padding: 0 }}>
          {children.map((c, i) => (
            <StepNode key={i} runId={runId} step={c} depth={1} onOpen={onOpen} />
          ))}
          {(step.attachments || []).map((a, i) => (
            <AttachmentRow key={`${a.source}-${i}`} runId={runId} a={a} onOpen={onOpen} depth={1} />
          ))}
        </ul>
      )}
    </li>
  );
}

export function StepTree({ runId, steps, onOpen }) {
  return (
    <ul style={{ margin: 0, padding: 0, display: "flex", flexDirection: "column" }}>
      {steps.map((s, i) => (
        <StepNode key={i} runId={runId} step={s} depth={0} onOpen={onOpen} />
      ))}
    </ul>
  );
}

/** Every attachment of a test in display order, for the full screen viewer's arrows. */
export function allAttachments(test) {
  const out = [];
  const walk = (steps) => {
    for (const s of steps || []) {
      out.push(...(s.attachments || []));
      walk(s.steps);
    }
  };
  walk(test.steps);
  out.push(...(test.attachments || []));
  const seen = new Set();
  return out.filter((a) => a.source && !seen.has(a.source) && seen.add(a.source));
}

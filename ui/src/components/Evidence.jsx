import { useEffect, useRef, useState } from "react";
import { FiDownload, FiFileText, FiFilm, FiImage, FiLayers, FiPlay, FiX } from "react-icons/fi";
import { liveFileUrl } from "../api";
import { useColors } from "./LiveParts";
import { TextBlock } from "./StepTree";

export const TRACE = "application/vnd.allure.playwright-trace";

export function kindOf(a) {
  if (a.type === TRACE) return "trace";
  if (a.type?.startsWith("image/")) return "image";
  if (a.type?.startsWith("video/")) return "video";
  // API tests attach requests, responses, headers, cURL commands: text or JSON
  if (!a.type || /^text\//.test(a.type) || /json|xml|yaml|javascript|x-www-form-urlencoded/i.test(a.type)) return "text";
  return "file";
}

const ICON = { image: FiImage, video: FiFilm, trace: FiLayers, file: FiFileText };

/**
 * Self-hosted Playwright trace viewer (copied into the UI build at /trace/).
 * It runs a service worker, so browsers only allow it on https or localhost.
 */
function traceViewerUrl(fileUrl) {
  return `/trace/index.html?trace=${encodeURIComponent(window.location.origin + fileUrl)}`;
}
const traceViewerAllowed = () => window.isSecureContext;

/** Small preview inside the test row. Clicking it opens the viewer. */
export function EvidenceThumb({ runId, a, onOpen }) {
  const { t } = useColors();
  const kind = kindOf(a);
  const url = liveFileUrl(runId, a.source);
  const Icon = ICON[kind];
  const [broken, setBroken] = useState(false);

  const box = {
    position: "relative",
    width: 220,
    height: 132,
    borderRadius: 10,
    overflow: "hidden",
    border: `1.5px solid ${t.bdr}`,
    background: t.inputBg,
    cursor: "pointer",
    padding: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: t.txtSub,
  };

  let preview;
  if (kind === "image" && !broken) {
    preview = (
      <img
        src={url}
        alt=""
        loading="lazy"
        onError={() => setBroken(true)}
        style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top" }}
      />
    );
  } else if (kind === "video") {
    preview = (
      <>
        <video src={`${url}#t=0.5`} preload="metadata" muted playsInline style={{ width: "100%", height: "100%", objectFit: "cover", background: "#000" }} />
        <span
          aria-hidden
          style={{ position: "absolute", width: 44, height: 44, borderRadius: "50%", background: "rgba(0,0,0,.6)", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff" }}
        >
          <FiPlay size={20} style={{ marginLeft: 3 }} />
        </span>
      </>
    );
  } else {
    preview = (
      <span style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600 }}>
        <Icon size={28} />
        {kind === "trace" ? "Open trace" : "Open file"}
      </span>
    );
  }

  return (
    <figure style={{ margin: 0 }}>
      <figcaption style={{ fontSize: 12, color: t.txtMut, marginBottom: 4, display: "flex", alignItems: "center", gap: 6 }}>
        <Icon size={12} aria-hidden /> {a.name}
      </figcaption>
      <button type="button" onClick={onOpen} style={box} aria-label={`Open ${a.name}`} title={`Open ${a.name}`}>
        {preview}
      </button>
    </figure>
  );
}

/** Full screen viewer for one attachment of a test, with arrows to move between them. */
export function EvidenceModal({ runId, items, index, onIndex, onClose }) {
  const { t, dark } = useColors();
  const closeRef = useRef(null);
  const a = items[index];
  const kind = kindOf(a);
  const url = liveFileUrl(runId, a.source);

  useEffect(() => {
    const prev = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight" && items.length > 1) onIndex((index + 1) % items.length);
      if (e.key === "ArrowLeft" && items.length > 1) onIndex((index - 1 + items.length) % items.length);
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, [index, items.length, onClose, onIndex]);

  let body;
  if (kind === "image") {
    body = <img src={url} alt={a.name} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", borderRadius: 8 }} />;
  } else if (kind === "video") {
    body = <video key={url} src={url} controls autoPlay style={{ maxWidth: "100%", maxHeight: "100%", borderRadius: 8, background: "#000" }} />;
  } else if (kind === "trace" && traceViewerAllowed()) {
    body = (
      <iframe
        key={url}
        title={`Playwright trace: ${a.name}`}
        src={traceViewerUrl(url)}
        style={{ width: "100%", height: "100%", border: "none", borderRadius: 8, background: "#fff" }}
      />
    );
  } else if (kind === "trace") {
    body = (
      <div style={{ color: t.txtSub, fontSize: 15, maxWidth: 520, lineHeight: 1.6 }}>
        The trace viewer needs the reporting system on <b>https</b> (or localhost). Download the trace and run
        <code style={{ display: "block", marginTop: 8 }}>npx playwright show-trace trace.zip</code>
      </div>
    );
  } else if (kind === "text") {
    body = (
      <div style={{ width: "100%", height: "100%", overflow: "auto" }}>
        <TextBlock key={url} url={url} type={a.type} full />
      </div>
    );
  } else {
    body = (
      <div style={{ color: t.txtSub, fontSize: 15 }}>
        This file cannot be shown here. Use <b>Download</b> to open it.
      </div>
    );
  }

  const btn = {
    height: 38,
    padding: "0 12px",
    borderRadius: 10,
    border: `1.5px solid ${t.bdr}`,
    background: t.inputBg,
    color: t.txtSub,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    fontFamily: "inherit",
    fontSize: 14,
    fontWeight: 600,
    textDecoration: "none",
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={a.name}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(2,6,23,.82)", display: "flex", flexDirection: "column", padding: 16 }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: "10px 14px",
          marginBottom: 12,
          borderRadius: 14,
          background: t.cardBg,
          border: `1.5px solid ${t.bdr}`,
          boxShadow: dark ? "0 8px 40px rgba(0,0,0,.55)" : "0 4px 20px rgba(0,0,0,.15)",
          color: t.txtMain,
        }}
      >
        <b style={{ fontSize: 15, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {a.name}
          {items.length > 1 && (
            <span style={{ color: t.txtMut, fontWeight: 500 }}>
              {" "}
              · {index + 1} of {items.length}
            </span>
          )}
        </b>
        {items.length > 1 && (
          <>
            <button type="button" style={btn} onClick={() => onIndex((index - 1 + items.length) % items.length)} aria-label="Previous attachment">
              ‹
            </button>
            <button type="button" style={btn} onClick={() => onIndex((index + 1) % items.length)} aria-label="Next attachment">
              ›
            </button>
          </>
        )}
        <a href={url} download style={btn}>
          <FiDownload size={15} /> Download
        </a>
        <button ref={closeRef} type="button" style={btn} onClick={onClose} aria-label="Close">
          <FiX size={16} />
        </button>
      </div>
      <div
        onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center" }}
      >
        {body}
      </div>
    </div>
  );
}

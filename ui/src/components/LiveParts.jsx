import { tokens, useTheme } from "../lib/theme";

export const STATUS_KEYS = ["passed", "failed", "broken", "skipped", "unknown"];
export const STATUS_LABEL = { passed: "Passed", failed: "Failed", broken: "Broken", skipped: "Skipped", unknown: "Unknown" };

export function useColors() {
  const { dark } = useTheme();
  const t = tokens(dark);
  return { dark, t, status: { passed: t.pass, failed: t.fail, broken: t.broken, skipped: t.skipped, unknown: t.unknown } };
}

export function passRate(c = {}) {
  const total = STATUS_KEYS.reduce((n, k) => n + (c[k] || 0), 0);
  return total ? Math.round(((c.passed || 0) / total) * 100) : 0;
}

export function StatusBar({ counts = {} }) {
  const { t, status } = useColors();
  return (
    <div
      role="img"
      aria-label={STATUS_KEYS.filter((k) => counts[k]).map((k) => `${counts[k]} ${k}`).join(", ") || "No results yet"}
      style={{ display: "flex", height: 8, borderRadius: 99, overflow: "hidden", background: t.bdr }}
    >
      {STATUS_KEYS.map((k) =>
        counts[k] ? (
          <span key={k} style={{ flex: `${counts[k]} 0 0`, background: status[k], transition: "flex-grow .5s cubic-bezier(0.22,1,0.36,1)" }} />
        ) : null,
      )}
    </div>
  );
}

export function Counts({ counts = {} }) {
  const { t, status } = useColors();
  const keys = STATUS_KEYS.filter((k) => counts[k] || k === "passed" || k === "failed");
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 16px", fontSize: 14 }}>
      {keys.map((k) => (
        <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span aria-hidden style={{ width: 8, height: 8, borderRadius: "50%", background: status[k] }} />
          <b style={{ fontVariantNumeric: "tabular-nums" }}>{counts[k] ?? 0}</b>
          <span style={{ color: t.txtMut }}>{STATUS_LABEL[k].toLowerCase()}</span>
        </span>
      ))}
    </div>
  );
}

export function RunStatus({ status: s }) {
  const { t } = useColors();
  if (s === "running") {
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: 8, color: t.fail, fontWeight: 700, fontSize: 14 }}>
        <span className="live-dot-on" aria-hidden style={{ width: 9, height: 9, borderRadius: "50%", background: t.fail }} />
        Running
      </span>
    );
  }
  return <span style={{ color: t.txtMut, fontWeight: 600, fontSize: 14 }}>{s === "aborted" ? "Stopped early" : "Finished"}</span>;
}

export function Card({ children, style }) {
  const { t, dark } = useColors();
  return (
    <div
      style={{
        background: t.cardBg,
        border: `1.5px solid ${t.bdr}`,
        borderRadius: 16,
        boxShadow: dark ? "0 4px 20px rgba(0,0,0,.4)" : "0 2px 12px rgba(0,0,0,.05)",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export function Empty({ title, children }) {
  const { t } = useColors();
  return (
    <Card style={{ padding: 32 }}>
      <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>{title}</h2>
      <div style={{ marginTop: 8, color: t.txtMut, fontSize: 15, maxWidth: 640 }}>{children}</div>
    </Card>
  );
}

export function Code({ children }) {
  const { t, dark } = useColors();
  return (
    <pre
      style={{
        margin: "12px 0 0",
        padding: 14,
        borderRadius: 12,
        overflowX: "auto",
        background: dark ? "#060e1f" : "#f1f5f9",
        border: `1.5px solid ${t.bdr}`,
        color: t.txtSub,
        fontFamily: "'Geist Mono Variable', monospace",
        fontSize: 13,
      }}
    >
      {children}
    </pre>
  );
}

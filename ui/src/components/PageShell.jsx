import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FiMoon, FiSun } from "react-icons/fi";
import { getLogoURL } from "../api";
import { tokens, useTheme } from "../lib/theme";
import LiveButton from "./LiveButton";

/** Same header card as the reports page, for the other pages. */
export default function PageShell({ title, subtitle, children }) {
  const { dark: dm, toggle } = useTheme();
  const t = tokens(dm);
  const [logoUrl, setLogoUrl] = useState();

  useEffect(() => {
    getLogoURL().then((r) => setLogoUrl(r.data.url)).catch(() => {});
  }, []);

  const btn = {
    height: 46,
    borderRadius: 12,
    border: `1.5px solid ${t.bdr}`,
    background: t.inputBg,
    color: t.txtSub,
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontFamily: "inherit",
    fontSize: 15,
    fontWeight: 700,
    textDecoration: "none",
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        background: t.pageBg,
        color: t.txtMain,
        padding: "28px 32px",
        fontFamily: "'Geist Variable', system-ui, sans-serif",
      }}
    >
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 28,
          flexWrap: "wrap",
          gap: 20,
          background: t.cardBg,
          borderRadius: 20,
          padding: "20px 28px",
          border: `1.5px solid ${t.bdr}`,
          boxShadow: dm ? "0 8px 40px rgba(0,0,0,0.55)" : "0 4px 20px rgba(0,0,0,0.07)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <a href="/">
            {logoUrl && (
              <img src={logoUrl} alt="Artes Reporting System" style={{ height: 80, borderRadius: 14, objectFit: "contain" }} />
            )}
          </a>
          <div>
            <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, letterSpacing: "-0.025em", overflowWrap: "anywhere" }}>
              {title}
            </h1>
            {subtitle && <p style={{ margin: "4px 0 0", fontSize: 15, color: t.txtMut }}>{subtitle}</p>}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <Link to="/" style={{ ...btn, padding: "0 16px" }}>
            Reports
          </Link>
          <LiveButton />
          <button
            onClick={(e) => toggle(e.currentTarget)}
            title="Toggle theme"
            aria-label={dm ? "Switch to light mode" : "Switch to dark mode"}
            style={{ ...btn, width: 46 }}
          >
            {dm ? <FiMoon size={20} /> : <FiSun size={20} />}
          </button>
        </div>
      </header>
      {children}
    </div>
  );
}

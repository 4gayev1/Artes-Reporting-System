import { useNavigate } from "react-router-dom";
import { FiRadio } from "react-icons/fi";
import { useLiveRuns } from "../lib/liveRuns";
import { tokens, useTheme } from "../lib/theme";

/**
 * Header button for the live page. It tells at a glance whether anything is
 * running: a pulsing red dot and a count while runs are live, a grey dot otherwise.
 */
export default function LiveButton() {
  const navigate = useNavigate();
  const { dark } = useTheme();
  const t = tokens(dark);
  const { runs } = useLiveRuns();
  const running = runs.filter((r) => r.status === "running").length;
  const isLive = running > 0;
  const label = isLive
    ? `Live runs, ${running} running now`
    : "Live runs, nothing running now";

  return (
    <>
      <style>{`
        @keyframes liveDot { 0%,100% { opacity: 1; transform: scale(1); } 50% { opacity: .35; transform: scale(.8); } }
        .live-dot-on { animation: liveDot 1.4s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .live-dot-on { animation: none; } }
      `}</style>
      <button
        onClick={() => navigate("/live")}
        title={label}
        aria-label={label}
        style={{
          height: 46,
          borderRadius: 12,
          padding: "0 16px",
          display: "flex",
          alignItems: "center",
          gap: 9,
          cursor: "pointer",
          fontFamily: "inherit",
          fontSize: 15,
          fontWeight: 700,
          background: isLive ? (dark ? "#2a0f14" : "#fef2f2") : t.inputBg,
          color: isLive ? t.fail : t.txtSub,
          border: `1.5px solid ${isLive ? t.fail : t.bdr}`,
          transition: "border-color .2s, color .2s",
        }}
      >
        <span
          className={isLive ? "live-dot-on" : ""}
          aria-hidden
          style={{
            width: 9,
            height: 9,
            borderRadius: "50%",
            background: isLive ? t.fail : t.unknown,
          }}
        />
        Live
        {isLive ? (
          <span
            style={{
              minWidth: 22,
              padding: "1px 7px",
              borderRadius: 99,
              background: t.fail,
              color: "#fff",
              fontSize: 13,
              fontWeight: 700,
              textAlign: "center",
            }}
          >
            {running}
          </span>
        ) : (
          <FiRadio size={15} aria-hidden style={{ opacity: 0.6 }} />
        )}
      </button>
    </>
  );
}

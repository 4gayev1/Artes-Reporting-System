import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { flushSync } from "react-dom";

const KEY = "artes_dark_mode";
const PAGE_BG = { dark: "#060e1f", light: "#f0f4fa" };

function read() {
  try {
    const v = localStorage.getItem(KEY);
    return v === null ? true : v === "true";
  } catch {
    return true;
  }
}

const ThemeContext = createContext({ dark: true, toggle: () => {} });

/** Same colors the reports page has always used. */
export function tokens(dm) {
  return {
    pageBg: dm ? PAGE_BG.dark : PAGE_BG.light,
    cardBg: dm ? "#0a1628" : "#ffffff",
    bdr: dm ? "#1a2e4a" : "#e2e8f0",
    txtMain: dm ? "#f1f5f9" : "#0f172a",
    txtSub: dm ? "#cbd5e1" : "#334155",
    txtMut: dm ? "#94a3b8" : "#64748b",
    inputBg: dm ? "#0d1930" : "#ffffff",
    acc: "#3b82f6",
    pass: "#22c55e",
    fail: "#ef4444",
    broken: "#f97316",
    skipped: "#a78bfa",
    unknown: "#64748b",
  };
}

export function ThemeProvider({ children }) {
  const [dark, setDark] = useState(read);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, String(dark));
    } catch {
      /* private mode */
    }
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
    document.body.style.background = dark ? PAGE_BG.dark : PAGE_BG.light;
  }, [dark]);

  /**
   * The new theme grows out of the clicked button as a circle. The browser takes
   * a picture of the old page and of the new page, and the circle reveals the new one.
   */
  const toggle = useCallback((origin) => {
    const apply = () => flushSync(() => setDark((d) => !d));
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!document.startViewTransition || reduce) return apply();

    const rect = origin?.getBoundingClientRect?.();
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth - 40;
    const y = rect ? rect.top + rect.height / 2 : 40;
    const radius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );

    const transition = document.startViewTransition(apply);
    transition.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${radius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 700,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            pseudoElement: "::view-transition-new(root)",
          },
        );
      })
      .catch(() => {});
  }, []);

  return <ThemeContext.Provider value={{ dark, toggle }}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);

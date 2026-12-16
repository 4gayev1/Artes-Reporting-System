import { createContext, useContext, useEffect, useReducer } from "react";
import { getLiveRuns } from "../api";

function reducer(state, action) {
  switch (action.type) {
    case "set":
      return action.runs;
    case "upsert": {
      const rest = state.filter((r) => r.id !== action.run.id);
      if (action.run.status !== "running") return rest;
      return [action.run, ...rest].sort(
        (a, b) =>
          Number(b.status === "running") - Number(a.status === "running") ||
          new Date(b.started_at) - new Date(a.started_at),
      );
    }
    case "counts":
      return state.map((r) =>
        r.id === action.id ? { ...r, counts: action.counts } : r,
      );
    case "remove":
      return state.filter((r) => r.id !== action.id);
    default:
      return state;
  }
}

const LiveContext = createContext({ runs: [], loaded: false, error: false });

/** One shared server sent events connection for the run list. */
export function LiveProvider({ children }) {
  const [runs, dispatch] = useReducer(reducer, []);
  const [meta, setMeta] = useReducer((s, p) => ({ ...s, ...p }), {
    loaded: false,
    error: false,
  });

  useEffect(() => {
    let source;
    let closed = false;

    const load = () =>
      getLiveRuns()
        .then((res) => {
          dispatch({ type: "set", runs: res.data });
          setMeta({ loaded: true, error: false });
        })
        .catch(() => setMeta({ loaded: true, error: true }));

    load();
    source = new EventSource("/api/live/stream");
    const on = (name, fn) =>
      source.addEventListener(name, (e) => fn(JSON.parse(e.data)));
    on("run", (run) => dispatch({ type: "upsert", run }));
    on("counts", ({ id, counts }) => dispatch({ type: "counts", id, counts }));
    on("removed", ({ id }) => dispatch({ type: "remove", id }));
    // after a dropped connection the browser reconnects; refresh what was missed
    source.onopen = () => !closed && load();

    return () => {
      closed = true;
      source.close();
    };
  }, []);

  return <LiveContext.Provider value={{ runs, ...meta }}>{children}</LiveContext.Provider>;
}

export const useLiveRuns = () => useContext(LiveContext);

import { useState, useEffect, useCallback, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { COLORS, TYPOGRAPHY, BORDERS } from "../tokens";
import InlineError from "./InlineError";

const EVENT_COLORS = {
  spawn: COLORS.success,
  kill: COLORS.danger,
  exited: COLORS.warning,
  message: COLORS.info,
  lock: COLORS.warning,
  conflict: COLORS.dangerDark,
  commit: COLORS.purple,
  health_check: COLORS.teal,
};

const STYLES = {
  container: {
    display: "flex",
    flexDirection: "column",
    height: "100%",
    background: COLORS.bgApp,
    color: COLORS.textDefault,
    fontFamily: TYPOGRAPHY.fontMono,
    fontSize: TYPOGRAPHY.sizeMd,
  },
  toolbar: {
    display: "flex",
    gap: "8px",
    padding: "8px 12px",
    background: COLORS.bgPanel,
    borderBottom: `${BORDERS.widthDefault} solid ${COLORS.borderDefault}`,
    alignItems: "center",
    flexWrap: "wrap",
  },
  title: { color: COLORS.accentLight, fontWeight: TYPOGRAPHY.weightBold },
  btn: {
    background: COLORS.accent,
    border: "none",
    color: "white",
    padding: "3px 10px",
    borderRadius: "3px",
    fontSize: "11px",
    cursor: "pointer",
  },
  filterBtn: {
    border: "1px solid",
    padding: "2px 8px",
    borderRadius: "3px",
    fontSize: "10px",
    cursor: "pointer",
    fontFamily: "monospace",
  },
  feed: {
    flex: 1,
    overflow: "auto",
    padding: "8px",
  },
  event: {
    display: "flex",
    gap: "8px",
    alignItems: "flex-start",
    padding: "4px 0",
    borderBottom: `${BORDERS.widthDefault} solid ${COLORS.borderSubtle}`,
  },
  dot: {
    width: "8px",
    height: "8px",
    borderRadius: "50%",
    flexShrink: 0,
    marginTop: "3px",
  },
  time: { color: COLORS.textDisabled, fontSize: TYPOGRAPHY.sizeSm, minWidth: "70px" },
  type: { fontSize: TYPOGRAPHY.sizeSm, minWidth: "80px", fontWeight: TYPOGRAPHY.weightBold },
  source: { color: COLORS.accentLight, fontSize: TYPOGRAPHY.sizeSm, minWidth: "100px" },
  desc: { flex: 1, color: COLORS.textDefault },
};

const ALL_TYPES = ["spawn", "kill", "exited", "message", "lock", "conflict", "commit", "health_check"];

export default function TimelineView() {
  const [events, setEvents] = useState([]);
  const [filters, setFilters] = useState(new Set(ALL_TYPES));
  const [error, setError] = useState(null); // U1 — état d'erreur inline
  const bottomRef = useRef(null);
  const feedRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const data = await invoke("get_timeline");
      // Delta comparison — éviter un setState inutile si les données n'ont pas changé
      setEvents((prev) => {
        if (prev.length === data.length && prev[0]?.id === data[0]?.id) return prev;
        return data;
      });
      setError(null);
    } catch (e) {
      console.error("get_timeline:", e);
      setError("Erreur chargement timeline : " + e);
    }
  }, []);

  useEffect(() => {
    load(); // eslint-disable-line react-hooks/set-state-in-effect -- chargement initial + polling périodique
    let id = setInterval(load, 5000);

    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") {
        clearInterval(id);
        id = null;
      } else {
        load();
        if (!id) id = setInterval(load, 5000);
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [load]);

  useEffect(() => {
    const feed = feedRef.current;
    if (!feed) return;
    const isNearBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 40;
    if (isNearBottom) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [events]);

  function toggleFilter(type) {
    setFilters((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  }

  const visible = events.filter((e) => filters.has(e.event_type));

  return (
    <div style={STYLES.container}>
      <InlineError message={error} />
      <div style={STYLES.toolbar}>
        <span style={STYLES.title}>Timeline</span>
        <button style={STYLES.btn} onClick={load}>
          Actualiser
        </button>
        {ALL_TYPES.map((t) => (
          <button
            key={t}
            style={{
              ...STYLES.filterBtn,
              borderColor: EVENT_COLORS[t] || COLORS.textDisabled,
              background: filters.has(t) ? EVENT_COLORS[t] + "33" : "transparent",
              color: EVENT_COLORS[t] || COLORS.textMuted,
            }}
            onClick={() => toggleFilter(t)}
            aria-pressed={filters.has(t)}
          >
            {t}
          </button>
        ))}
      </div>
      <div ref={feedRef} style={STYLES.feed}>
        {visible.length === 0 && (
          <div style={{ color: COLORS.textDisabled, padding: "16px" }}>
            Aucun evenement.
          </div>
        )}
        {visible.map((event) => (
          <div key={event.id} style={STYLES.event}>
            <div
              style={{
                ...STYLES.dot,
                background: EVENT_COLORS[event.event_type] || COLORS.textDisabled,
              }}
            />
            <span style={STYLES.time}>
              {new Date(event.occurred_at).toLocaleTimeString()}
            </span>
            <span
              style={{
                ...STYLES.type,
                color: EVENT_COLORS[event.event_type] || COLORS.textMuted,
              }}
            >
              {event.event_type}
            </span>
            <span style={STYLES.source}>{event.source}</span>
            <span style={STYLES.desc}>{event.description}</span>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}

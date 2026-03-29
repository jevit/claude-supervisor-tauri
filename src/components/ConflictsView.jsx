import { useState, useEffect, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isTauri } from "@tauri-apps/api/core";
import { COLORS, TYPOGRAPHY, BORDERS } from "../tokens";
import InlineError from "./InlineError";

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
  },
  title: { color: COLORS.accentLight, fontWeight: TYPOGRAPHY.weightBold, flex: 1 },
  badge: {
    background: COLORS.dangerDark,
    color: "white",
    borderRadius: "4px",
    padding: "1px 6px",
    fontSize: "11px",
  },
  btn: {
    background: COLORS.accent,
    border: "none",
    color: "white",
    padding: "3px 10px",
    borderRadius: "3px",
    fontSize: TYPOGRAPHY.sizeBase,
    cursor: "pointer",
  },
  btnDanger: {
    background: COLORS.dangerDark,
    border: "none",
    color: "white",
    padding: "2px 8px",
    borderRadius: "3px",
    fontSize: "11px",
    cursor: "pointer",
  },
  content: { flex: 1, overflow: "auto", padding: "8px" },
  section: { marginBottom: "16px" },
  sectionHeader: {
    color: COLORS.warning,
    fontWeight: TYPOGRAPHY.weightBold,
    marginBottom: "8px",
    fontSize: TYPOGRAPHY.sizeBase,
  },
  conflict: {
    background: COLORS.bgConflict,
    border: `${BORDERS.widthDefault} solid ${COLORS.borderConflict}`,
    borderRadius: BORDERS.radius,
    padding: "8px",
    marginBottom: "6px",
  },
  path: { color: COLORS.danger, marginBottom: "4px" },
  holders: { color: COLORS.textMuted, fontSize: TYPOGRAPHY.sizeBase, marginBottom: "6px" },
  lock: {
    display: "flex",
    gap: "8px",
    alignItems: "center",
    padding: "3px 0",
    borderBottom: `${BORDERS.widthDefault} solid ${COLORS.borderSubtle}`,
  },
  lockPath: { flex: 1, color: COLORS.textLink },
  lockHolder: { color: COLORS.accentLight, fontSize: TYPOGRAPHY.sizeBase },
};

export default function ConflictsView() {
  const [locks, setLocks] = useState([]);
  const [conflicts, setConflicts] = useState([]);
  const [error, setError] = useState(null); // U1 — état d'erreur inline

  const load = useCallback(async () => {
    try {
      const [locksData, conflictsData] = await Promise.all([
        invoke("list_locks"),
        invoke("get_conflicts"),
      ]);
      setLocks(locksData);
      setConflicts(conflictsData);
      setError(null);
    } catch (e) {
      console.error("load locks/conflicts:", e);
      setError("Erreur chargement locks : " + e);
    }
  }, []);

  useEffect(() => {
    load(); // eslint-disable-line react-hooks/set-state-in-effect -- chargement initial au montage
  }, [load]);

  useEffect(() => {
    if (!isTauri()) return;
    let unlisten;
    let cancelled = false;
    listen("file:conflict", () => {
      load();
    }).then((u) => {
      if (cancelled) u();
      else unlisten = u;
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [load]);

  async function handleForceRelease(terminalId, path) {
    if (!window.confirm(`Forcer la libération du lock sur "${path}" ?`)) return;
    try {
      await invoke("unlock_file", { terminalId, path });
      await load();
    } catch (e) {
      console.error("unlock_file:", e);
    }
  }

  return (
    <div style={STYLES.container}>
      <InlineError message={error} />
      <div style={STYLES.toolbar}>
        <span style={STYLES.title}>Locks et Conflits</span>
        {conflicts.length > 0 && (
          <span style={STYLES.badge}>{conflicts.length} conflit(s)</span>
        )}
        <button style={STYLES.btn} onClick={load}>
          Actualiser
        </button>
      </div>
      <div style={STYLES.content}>
        {conflicts.length > 0 && (
          <div style={STYLES.section}>
            <div style={STYLES.sectionHeader}>
              Conflits detectes ({conflicts.length})
            </div>
            {conflicts.map((c) => (
              <div key={c.path} style={STYLES.conflict}>
                <div style={STYLES.path}>{c.path}</div>
                <div style={STYLES.holders}>
                  Holders: {c.holders.map((h) => h.slice(0, 8)).join(", ")}
                </div>
                <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
                  {c.holders.map((h) => (
                    <button
                      key={h}
                      style={STYLES.btnDanger}
                      onClick={() => handleForceRelease(h, c.path)}
                      data-testid={`btn-unlock-${h.slice(0, 8)}`}
                    >
                      Liberer {h.slice(0, 8)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        <div style={STYLES.section}>
          <div style={STYLES.sectionHeader}>
            Tous les locks ({locks.length})
          </div>
          {locks.length === 0 && (
            <div style={{ color: COLORS.textDisabled }}>Aucun lock actif.</div>
          )}
          {locks.map((lock) => (
            <div key={`${lock.path}__${lock.holder}`} style={STYLES.lock}>
              <span style={STYLES.lockPath}>{lock.path}</span>
              <span style={STYLES.lockHolder}>{lock.holder?.slice(0, 8)}</span>
              <button
                style={STYLES.btnDanger}
                onClick={() => handleForceRelease(lock.holder, lock.path)}
                data-testid={`btn-unlock-lock-${lock.holder?.slice(0, 8)}`}
              >
                Liberer
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

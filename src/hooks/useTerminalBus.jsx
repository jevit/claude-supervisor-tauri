import { createContext, useContext, useRef, useEffect, useMemo } from "react";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "@tauri-apps/api/core";
import { showToast } from "../components/Toast";

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

const TerminalBusContext = createContext(null);

// ---------------------------------------------------------------------------
// Provider — à monter UNE SEULE FOIS au niveau de App
// ---------------------------------------------------------------------------

export function TerminalBusProvider({ children, onConflict }) {
  // Callbacks enregistrés par chaque TerminalPane — clé = terminal_id (backend)
  const outputCallbacks = useRef({});
  const exitCallbacks = useRef({});
  // Buffer pour les events qui arrivent avant que TerminalPane ait enregistré son callback
  const outputBuffers = useRef({});
  const fileActivityCallbacks = useRef({});
  const renamedCallbacks = useRef({}); // U6 — callbacks pour terminal:renamed

  // R-3 : stabiliser onConflict via ref pour éviter la dépendance dans useEffect
  const onConflictRef = useRef(onConflict);
  onConflictRef.current = onConflict; // eslint-disable-line react-hooks/refs -- pattern ref-sync standard, mise à jour intentionnelle à chaque render

  // Listeners globaux — montés UNE SEULE FOIS
  useEffect(() => {
    if (!isTauri()) return;

    let cancelled = false;
    let unlistenOutput, unlistenExited, unlistenFileActivity, unlistenConflict, unlistenRenamed;

    listen("terminal:output", (event) => {
      if (cancelled) return;
      const { terminal_id, data } = event.payload;
      const cb = outputCallbacks.current[terminal_id];
      if (cb) {
        cb(data);
      } else {
        if (!outputBuffers.current[terminal_id]) {
          outputBuffers.current[terminal_id] = [];
        }
        outputBuffers.current[terminal_id].push(data);
      }
    }).then((u) => {
      if (cancelled) u(); else unlistenOutput = u;
    });

    listen("terminal:exited", (event) => {
      if (cancelled) return;
      const { terminal_id } = event.payload;
      exitCallbacks.current[terminal_id]?.();
    }).then((u) => {
      if (cancelled) u(); else unlistenExited = u;
    });

    listen("terminal:file_activity", (event) => {
      if (cancelled) return;
      const { terminal_id, path, operation } = event.payload;
      fileActivityCallbacks.current[terminal_id]?.(path, operation);
    }).then((u) => {
      if (cancelled) u(); else unlistenFileActivity = u;
    });

    listen("file:conflict", () => {
      if (cancelled) return;
      invoke("get_conflicts")
        .then((c) => onConflictRef.current?.(c.length))
        .catch(() => {});
    }).then((u) => {
      if (cancelled) u(); else unlistenConflict = u;
    });

    // U6 — écouter les renommages pour notifier les TerminalPanes concernés
    listen("terminal:renamed", (event) => {
      if (cancelled) return;
      const { terminal_id, name } = event.payload;
      renamedCallbacks.current[terminal_id]?.(name);
    }).then((u) => {
      if (cancelled) u(); else unlistenRenamed = u;
    });

    // Toast notifications pour les messages inter-terminaux
    let unlistenMessage;
    listen("terminal:message", (event) => {
      if (cancelled) return;
      const msg = event.payload;
      const from = msg.from_terminal?.substring(0, 8) || "?";
      showToast(`Message de ${from}: ${msg.content?.substring(0, 60) || ""}`, "info");
      window.dispatchEvent(new CustomEvent("terminal-message"));
    }).then((u) => {
      if (cancelled) u(); else unlistenMessage = u;
    });

    return () => {
      cancelled = true;
      unlistenOutput?.();
      unlistenExited?.();
      unlistenFileActivity?.();
      unlistenConflict?.();
      unlistenRenamed?.();
      unlistenMessage?.();
    };
  }, []); // R-3 : dépendances vides — onConflict accédé via ref stable

  // R-2 : valeur du context memoïsée — les refs sont stables, useMemo évite les re-renders
  const value = useMemo(
    () => ({ outputCallbacks, exitCallbacks, outputBuffers, fileActivityCallbacks, renamedCallbacks }),
    [] // refs stables — jamais recréées
  );

  return (
    <TerminalBusContext.Provider value={value}>
      {children}
    </TerminalBusContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Hook consommateur
// ---------------------------------------------------------------------------

export function useTerminalBus() {
  const ctx = useContext(TerminalBusContext);
  if (!ctx) {
    throw new Error("useTerminalBus doit être utilisé dans un TerminalBusProvider");
  }
  return ctx;
}

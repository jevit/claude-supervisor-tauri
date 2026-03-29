import { useState, useEffect, useCallback, memo } from "react";
import { invoke } from "@tauri-apps/api/core";
import "@xterm/xterm/css/xterm.css";
import ActivityFeed from "./ActivityFeed";
import GitDiffPanel from "./GitDiffPanel";
import TerminalHeader from "./TerminalHeader";
import QuickReplyOverlay from "./QuickReplyOverlay";
import { useTerminalLifecycle } from "../hooks/useTerminalLifecycle";
import { COLORS, BORDERS } from "../tokens";

// Re-export pour compatibilite avec les tests et usages existants
export { WAITING_PATTERNS, isWaitingForInput } from "../utils/waitingPatterns";

const STYLES = {
  pane: {
    position: "relative",
    display: "flex",
    flexDirection: "row",
    background: COLORS.termBg,
    border: `${BORDERS.widthDefault} solid ${COLORS.borderTerminal}`,
    borderRadius: BORDERS.radiusMd,
    overflow: "hidden",
    height: "100%",
  },
  termContainer: {
    flex: 1,
    padding: "4px",
    overflow: "hidden",
  },
};

function TerminalPaneInner({
  reactKey,
  name,
  directory,
  command,
  onRemove,
  onStatusChange,
}) {
  const {
    containerRef,
    termRef,
    terminalIdRef,
    activityStatus,
    displayName,
    setDisplayName,
    shortId,
    sparkBuckets,
    fileActivities,
    quickReplyOpen,
    setQuickReplyOpen,
    killedRef,
  } = useTerminalLifecycle({ reactKey, name, directory, command });

  const [quickReplyValue, setQuickReplyValue] = useState("");
  const [diffOpen, setDiffOpen] = useState(false);

  // Notify parent of status changes
  useEffect(() => {
    onStatusChange?.(reactKey, activityStatus);
  }, [activityStatus, onStatusChange, reactKey]);

  const handleKill = useCallback(async () => {
    if (!window.confirm(`Tuer le terminal "${displayName}" ?`)) return;
    if (terminalIdRef.current && !killedRef.current) {
      killedRef.current = true;
      try {
        await invoke("kill_terminal", { terminalId: terminalIdRef.current });
      } catch (err) {
        console.error("kill_terminal:", err);
      }
    }
    onRemove(reactKey);
  }, [displayName, terminalIdRef, killedRef, onRemove, reactKey]);

  const handleQuickReplySubmit = useCallback(async (text) => {
    const value = (text ?? quickReplyValue).trim();
    if (value && terminalIdRef.current) {
      await invoke("write_terminal", {
        terminalId: terminalIdRef.current,
        data: value + "\r",
      }).catch(console.error);
    }
    setQuickReplyOpen(false);
    setQuickReplyValue("");
    termRef.current?.focus();
  }, [quickReplyValue, terminalIdRef, termRef, setQuickReplyOpen]);

  const handleQuickReplyCancel = useCallback(() => {
    setQuickReplyOpen(false);
    setQuickReplyValue("");
    termRef.current?.focus();
  }, [termRef, setQuickReplyOpen]);

  return (
    <div style={STYLES.pane}>
      {/* Colonne principale : header + activity feed + terminal + quick-reply */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", position: "relative" }}>
        <TerminalHeader
          reactKey={reactKey}
          displayName={displayName}
          shortId={shortId}
          activityStatus={activityStatus}
          sparkBuckets={sparkBuckets}
          diffOpen={diffOpen}
          terminalIdRef={terminalIdRef}
          onDisplayNameChange={setDisplayName}
          onKill={handleKill}
          onDiffToggle={() => setDiffOpen((o) => !o)}
        />
        <ActivityFeed activities={fileActivities} />
        <div ref={containerRef} style={STYLES.termContainer} />
        {quickReplyOpen && (
          <QuickReplyOverlay
            value={quickReplyValue}
            onChange={setQuickReplyValue}
            onSubmit={handleQuickReplySubmit}
            onCancel={handleQuickReplyCancel}
          />
        )}
      </div>
      {/* Panneau git diff (colonne droite) */}
      {diffOpen && (
        <GitDiffPanel directory={directory} onClose={() => setDiffOpen(false)} />
      )}
    </div>
  );
}

const TerminalPane = memo(TerminalPaneInner);
export default TerminalPane;

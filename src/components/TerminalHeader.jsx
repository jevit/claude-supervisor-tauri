import { useState, useRef, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { COLORS, TYPOGRAPHY, BORDERS } from "../tokens";

const STYLES = {
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "4px 10px",
    background: COLORS.bgPanel,
    borderBottom: `${BORDERS.widthDefault} solid ${COLORS.borderTerminal}`,
    flexShrink: 0,
  },
  headerLeft: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
  },
  name: {
    fontSize: TYPOGRAPHY.sizeBase,
    color: COLORS.accentLighter,
    fontWeight: TYPOGRAPHY.weightBold,
  },
  id: {
    fontSize: TYPOGRAPHY.sizeSm,
    color: COLORS.textDim,
  },
  status: (s) => ({
    fontSize: TYPOGRAPHY.sizeSm,
    padding: "1px 6px",
    borderRadius: "3px",
    background: {
      spawning: COLORS.bgStatusSpawning,
      running: COLORS.bgStatusRunning,
      idle: COLORS.bgStatusIdle,
      waiting: COLORS.bgStatusWaiting,
      exited: COLORS.bgStatusExited,
    }[s] ?? COLORS.bgStatusSpawning,
    color: {
      spawning: COLORS.statusSpawning,
      running: COLORS.statusRunning,
      idle: COLORS.statusIdle,
      waiting: COLORS.statusWaiting,
      exited: COLORS.statusExited,
    }[s] ?? COLORS.statusSpawning,
  }),
  killBtn: {
    background: "transparent",
    border: `${BORDERS.widthDefault} solid ${COLORS.dangerDark}`,
    color: COLORS.statusExited,
    fontSize: TYPOGRAPHY.sizeBase,
    padding: "2px 8px",
    borderRadius: "3px",
    cursor: "pointer",
    fontFamily: TYPOGRAPHY.fontMono,
  },
  diffBtn: {
    background: "transparent",
    border: `${BORDERS.widthDefault} solid ${COLORS.borderTerminal}`,
    color: COLORS.accentLight,
    fontSize: TYPOGRAPHY.sizeSm,
    padding: "2px 7px",
    borderRadius: "3px",
    cursor: "pointer",
    fontFamily: TYPOGRAPHY.fontMono,
  },
  nameInput: {
    background: "transparent",
    border: "none",
    borderBottom: `${BORDERS.widthDefault} solid ${COLORS.accent}`,
    color: COLORS.accentLighter,
    fontSize: TYPOGRAPHY.sizeBase,
    fontWeight: TYPOGRAPHY.weightBold,
    fontFamily: TYPOGRAPHY.fontMono,
    outline: "none",
    width: "120px",
  },
};

// Sparkline SVG : 12 buckets x 5s = 60s d'historique d'activite
const SPARKLINE_BUCKETS = 12;

function Sparkline({ buckets }) {
  const maxVal = Math.max(1, ...buckets);
  const w = 60;
  const h = 16;
  const barW = w / SPARKLINE_BUCKETS - 1;
  return (
    <svg
      width={w}
      height={h}
      style={{ display: "block", flexShrink: 0 }}
      aria-label="activite 60s"
    >
      {buckets.map((v, i) => {
        const barH = Math.max(1, Math.round((v / maxVal) * h));
        return (
          <rect
            key={i}
            x={i * (barW + 1)}
            y={h - barH}
            width={barW}
            height={barH}
            fill={v > 0 ? COLORS.accent : COLORS.borderDefault}
          />
        );
      })}
    </svg>
  );
}

/**
 * TerminalHeader — header du terminal avec nom, statut, sparkline, boutons rename/kill/diff.
 *
 * Props:
 *   displayName   - nom affiche du terminal
 *   shortId       - 8 premiers caracteres de l'ID backend
 *   activityStatus - "spawning" | "running" | "idle" | "waiting" | "exited"
 *   sparkBuckets  - tableau de 12 valeurs pour le sparkline
 *   diffOpen      - boolean, etat du panneau diff
 *   terminalIdRef - ref vers l'ID backend (pour rename)
 *   onDisplayNameChange - callback(newName) quand le nom change
 *   onKill        - callback() quand l'utilisateur confirme le kill
 *   onDiffToggle  - callback() pour toggle le panneau diff
 */
export default function TerminalHeader({
  reactKey,
  displayName,
  shortId,
  activityStatus,
  sparkBuckets,
  diffOpen,
  terminalIdRef,
  onDisplayNameChange,
  onKill,
  onDiffToggle,
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(displayName);
  const editInputRef = useRef(null);

  useEffect(() => {
    setEditValue(displayName);
  }, [displayName]);

  function handleNameDoubleClick() {
    if (activityStatus === "exited") return;
    setEditValue(displayName);
    setIsEditing(true);
  }

  async function handleNameBlur() {
    setIsEditing(false);
    const trimmed = editValue.trim();
    if (trimmed && trimmed !== displayName && terminalIdRef.current) {
      try {
        await invoke("rename_terminal", {
          terminalId: terminalIdRef.current,
          newName: trimmed,
        });
        onDisplayNameChange(trimmed);
      } catch (err) {
        console.error("rename_terminal:", err);
      }
    }
  }

  function handleNameKeyDown(e) {
    if (e.key === "Enter") editInputRef.current?.blur();
    if (e.key === "Escape") {
      setEditValue(displayName);
      setIsEditing(false);
    }
  }

  return (
    <div style={STYLES.header}>
      <div style={STYLES.headerLeft}>
        {isEditing ? (
          <input
            ref={editInputRef}
            style={STYLES.nameInput}
            value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
            onBlur={handleNameBlur}
            onKeyDown={handleNameKeyDown}
            autoFocus
          />
        ) : (
          <span
            style={{ ...STYLES.name, cursor: "pointer" }}
            title="Double-clic ou Entree pour renommer"
            onDoubleClick={handleNameDoubleClick}
            tabIndex={0}
            onKeyDown={(e) => e.key === "Enter" && handleNameDoubleClick()}
            data-testid={`btn-rename-${reactKey}`}
          >
            {displayName}
          </span>
        )}
        <span style={STYLES.id}>{shortId}</span>
        <span style={STYLES.status(activityStatus)}>{activityStatus}</span>
      </div>
      <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
        <Sparkline buckets={sparkBuckets} />
        <button
          style={STYLES.diffBtn}
          onClick={onDiffToggle}
          aria-label={diffOpen ? "Masquer le diff git" : "Afficher le diff git"}
          data-testid={`btn-diff-${reactKey}`}
        >
          {diffOpen ? "⊗ diff" : "⊕ diff"}
        </button>
        <button
          style={STYLES.killBtn}
          onClick={onKill}
          aria-label="kill — terminer le terminal"
          data-testid={`btn-kill-${reactKey}`}
        >
          ✕ kill
        </button>
      </div>
    </div>
  );
}

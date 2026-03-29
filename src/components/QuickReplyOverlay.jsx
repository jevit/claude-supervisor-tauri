import { COLORS, BORDERS } from "../tokens";

const QUICK_REPLY_PRESETS = ["y", "n", "continue", "exit", "yes", "no"];

const STYLES = {
  overlay: {
    position: "absolute",
    inset: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "rgba(0,0,0,0.65)",
    zIndex: 10,
  },
  box: {
    background: COLORS.bgPanel,
    border: `${BORDERS.widthDefault} solid ${COLORS.borderActive}`,
    borderRadius: "8px",
    padding: "16px",
    display: "flex",
    flexDirection: "column",
    gap: "10px",
    minWidth: "320px",
  },
  presets: {
    display: "flex",
    gap: "8px",
    flexWrap: "wrap",
  },
  presetBtn: {
    background: COLORS.bgInput,
    border: `${BORDERS.widthDefault} solid ${COLORS.borderActive}`,
    color: COLORS.accentLighter,
    padding: "3px 10px",
    borderRadius: "4px",
    cursor: "pointer",
    fontFamily: "monospace",
    fontSize: "12px",
  },
  input: {
    background: COLORS.bgApp,
    border: `${BORDERS.widthDefault} solid ${COLORS.accent}`,
    color: COLORS.textDefault,
    padding: "6px 10px",
    borderRadius: "4px",
    fontFamily: "monospace",
    fontSize: "13px",
    outline: "none",
  },
};

/**
 * QuickReplyOverlay — overlay de reponse rapide avec presets et champ texte libre.
 *
 * Props:
 *   value    - valeur actuelle de l'input
 *   onChange - callback(newValue) quand l'input change
 *   onSubmit - callback(text) quand une reponse est soumise (preset ou Enter)
 *   onCancel - callback() quand l'overlay est ferme (Escape ou clic hors)
 */
export default function QuickReplyOverlay({ value, onChange, onSubmit, onCancel }) {
  function handleKeyDown(e) {
    e.stopPropagation();
    if (e.key === "Enter") onSubmit(value);
    if (e.key === "Escape") onCancel();
  }

  return (
    <div
      style={STYLES.overlay}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div style={STYLES.box}>
        <div style={STYLES.presets}>
          {QUICK_REPLY_PRESETS.map((preset) => (
            <button
              key={preset}
              style={STYLES.presetBtn}
              onClick={() => onSubmit(preset)}
            >
              {preset}
            </button>
          ))}
        </div>
        <input
          style={STYLES.input}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Tapez votre reponse..."
          autoFocus
        />
      </div>
    </div>
  );
}

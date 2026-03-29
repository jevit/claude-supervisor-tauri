import { COLORS, TYPOGRAPHY } from "../tokens";
import TerminalPane from "./TerminalPane";

function gridLayout(count) {
  if (count <= 1) return { cols: 1 };
  if (count === 2) return { cols: 2 };
  if (count <= 4) return { cols: 2 };
  if (count <= 6) return { cols: 3 };
  if (count <= 9) return { cols: 3 };
  return { cols: 4 };
}

export default function TerminalGrid({ terminals, onRemove, onStatusChange }) {
  const { cols } = gridLayout(terminals.length);

  if (terminals.length === 0) {
    return (
      <div style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        height: "100%",
        color: COLORS.borderActive,
        fontSize: TYPOGRAPHY.sizeXl,
        fontFamily: TYPOGRAPHY.fontMono,
      }}>
        Aucun terminal — cliquez sur "+ Spawn" pour démarrer
      </div>
    );
  }

  return (
    <div style={{
      display: "grid",
      gridTemplateColumns: `repeat(${cols}, 1fr)`,
      gap: "6px",
      padding: "6px",
      height: "100%",
      overflow: "hidden",
    }}>
      {terminals.map((t) => (
        <TerminalPane
          key={t.reactKey}
          reactKey={t.reactKey}
          name={t.name}
          directory={t.directory}
          command={t.command}
          onRemove={onRemove}
          onStatusChange={onStatusChange}
        />
      ))}
    </div>
  );
}

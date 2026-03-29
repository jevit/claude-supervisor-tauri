import { memo } from "react";
import { COLORS, TYPOGRAPHY, BORDERS } from "../tokens";

const STYLES = {
  feed: {
    display: "flex",
    flexDirection: "column",
    gap: "2px",
    padding: "2px 6px",
    maxHeight: "60px",
    overflowY: "auto",
    borderTop: `${BORDERS.widthDefault} solid ${COLORS.borderSubtle}`,
  },
  entry: {
    display: "flex",
    gap: "6px",
    alignItems: "center",
    fontSize: TYPOGRAPHY.sizeSm,
    fontFamily: TYPOGRAPHY.fontMono,
    color: COLORS.textGhost,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  op: (op) => ({
    color: op === "Write" ? COLORS.statusRunning : op === "Edit" ? COLORS.statusIdle : COLORS.pink,
    flexShrink: 0,
  }),
  path: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    color: COLORS.textGhost,
  },
};

export default memo(function ActivityFeed({ activities }) {
  if (!activities || activities.length === 0) return null;
  return (
    <div style={STYLES.feed} aria-live="polite">
      {activities.map((a) => (
        <div key={a.id} style={STYLES.entry}>
          <span style={STYLES.op(a.operation)}>{a.operation}</span>
          <span style={STYLES.path}>{a.path}</span>
        </div>
      ))}
    </div>
  );
})

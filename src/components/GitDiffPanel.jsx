import { useState, useEffect, useCallback, useMemo } from "react";
import { invoke } from "@tauri-apps/api/core";
import { COLORS, TYPOGRAPHY, BORDERS } from "../tokens";

const STYLES = {
  panel: {
    width: "380px",
    minWidth: "280px",
    display: "flex",
    flexDirection: "column",
    borderLeft: `${BORDERS.widthDefault} solid ${COLORS.borderTerminal}`,
    background: COLORS.bgApp,
    overflow: "hidden",
  },
  panelHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "4px 8px",
    background: COLORS.bgPanel,
    borderBottom: `${BORDERS.widthDefault} solid ${COLORS.borderTerminal}`,
    flexShrink: 0,
  },
  panelTitle: {
    fontSize: TYPOGRAPHY.sizeBase,
    color: COLORS.accentLight,
    fontWeight: TYPOGRAPHY.weightBold,
    fontFamily: TYPOGRAPHY.fontMono,
  },
  closeBtn: {
    background: "transparent",
    border: "none",
    color: COLORS.textDisabled,
    cursor: "pointer",
    fontSize: "14px",
    padding: "0 4px",
  },
  refreshBtn: {
    background: "transparent",
    border: `${BORDERS.widthDefault} solid ${COLORS.borderTerminal}`,
    color: COLORS.accentLight,
    cursor: "pointer",
    fontSize: TYPOGRAPHY.sizeSm,
    padding: "1px 6px",
    borderRadius: "3px",
    fontFamily: TYPOGRAPHY.fontMono,
  },
  fileList: {
    flex: "0 0 auto",
    maxHeight: "180px",
    overflowY: "auto",
    borderBottom: `${BORDERS.widthDefault} solid ${COLORS.borderSubtle}`,
  },
  fileItem: (selected) => ({
    display: "flex",
    alignItems: "center",
    gap: "6px",
    padding: "3px 8px",
    cursor: "pointer",
    background: selected ? COLORS.bgInput : "transparent",
    borderLeft: selected ? `2px solid ${COLORS.accent}` : "2px solid transparent",
    fontSize: TYPOGRAPHY.sizeBase,
    fontFamily: TYPOGRAPHY.fontMono,
  }),
  checkbox: {
    cursor: "pointer",
    accentColor: COLORS.accent,
    flexShrink: 0,
  },
  statusBadge: (status) => {
    const first = status[0];
    const color = first === "M" ? COLORS.statusIdle : first === "A" ? COLORS.statusRunning : first === "D" ? COLORS.statusExited : COLORS.textDim;
    return { color, fontSize: TYPOGRAPHY.sizeSm, fontWeight: TYPOGRAPHY.weightBold, flexShrink: 0, width: "16px" };
  },
  filePath: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: COLORS.textMono,
    flex: 1,
  },
  diffArea: {
    flex: 1,
    overflowY: "auto",
    padding: "4px",
  },
  diffPre: {
    margin: 0,
    fontSize: TYPOGRAPHY.sizeBase,
    fontFamily: TYPOGRAPHY.fontMono,
    whiteSpace: "pre-wrap",
    wordBreak: "break-all",
    lineHeight: TYPOGRAPHY.lineHeightBase,
  },
  diffLine: (line) => {
    if (line.startsWith("+") && !line.startsWith("+++"))
      return { color: COLORS.statusRunning, background: COLORS.diffAddLine };
    if (line.startsWith("-") && !line.startsWith("---"))
      return { color: COLORS.statusExited, background: COLORS.diffRemoveLine };
    if (line.startsWith("@@"))
      return { color: COLORS.accentLight };
    return { color: COLORS.textGhost };
  },
  commitArea: {
    flexShrink: 0,
    padding: "6px 8px",
    borderTop: `${BORDERS.widthDefault} solid ${COLORS.borderTerminal}`,
    display: "flex",
    flexDirection: "column",
    gap: "6px",
  },
  commitInput: {
    background: COLORS.bgApp,
    border: `${BORDERS.widthDefault} solid ${COLORS.borderActive}`,
    color: COLORS.textDefault,
    padding: "5px 8px",
    borderRadius: BORDERS.radius,
    fontFamily: TYPOGRAPHY.fontMono,
    fontSize: TYPOGRAPHY.sizeMd,
    outline: "none",
    resize: "none",
    height: "42px",
  },
  commitRow: {
    display: "flex",
    gap: "6px",
    alignItems: "center",
  },
  commitBtn: (disabled) => ({
    background: disabled ? COLORS.borderDefault : COLORS.accent,
    border: "none",
    color: disabled ? COLORS.textDisabled : "white",
    padding: "4px 12px",
    borderRadius: BORDERS.radius,
    fontSize: TYPOGRAPHY.sizeBase,
    cursor: disabled ? "default" : "pointer",
    fontFamily: TYPOGRAPHY.fontMono,
    flexShrink: 0,
  }),
  hashBadge: {
    fontSize: TYPOGRAPHY.sizeSm,
    color: COLORS.statusRunning,
    fontFamily: TYPOGRAPHY.fontMono,
    background: COLORS.bgSuccess,
    padding: "1px 6px",
    borderRadius: "3px",
  },
  empty: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    height: "60px",
    color: COLORS.borderActive,
    fontSize: TYPOGRAPHY.sizeBase,
    fontFamily: TYPOGRAPHY.fontMono,
  },
  loading: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    height: "40px",
    color: COLORS.textGhost,
    fontSize: TYPOGRAPHY.sizeBase,
    fontFamily: TYPOGRAPHY.fontMono,
  },
};

export default function GitDiffPanel({ directory, onClose }) {
  const [files, setFiles] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [diffContent, setDiffContent] = useState("");
  const [loading, setLoading] = useState(false);
  const [diffLoading, setDiffLoading] = useState(false);
  const [stagedFiles, setStagedFiles] = useState(new Set());
  const [commitMessage, setCommitMessage] = useState("");
  const [committing, setCommitting] = useState(false);
  const [lastCommitHash, setLastCommitHash] = useState(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const result = await invoke("get_git_status", { directory });
      setFiles(result);
      // Pré-remplir staged depuis le statut git
      const staged = new Set(result.filter((f) => f.staged).map((f) => f.path));
      setStagedFiles(staged);
    } catch (err) {
      console.error("get_git_status:", err);
    } finally {
      setLoading(false);
    }
  }, [directory]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  async function loadDiff(filePath, staged) {
    setSelectedFile(filePath);
    setDiffLoading(true);
    try {
      const diff = await invoke("get_git_diff", {
        directory,
        filePath,
        staged: staged ?? false,
      });
      setDiffContent(diff);
    } catch (err) {
      setDiffContent(`Erreur: ${err}`);
    } finally {
      setDiffLoading(false);
    }
  }

  async function handleToggleStage(e, file) {
    e.stopPropagation();
    const isStaged = stagedFiles.has(file.path);
    try {
      if (isStaged) {
        await invoke("git_unstage", { directory, filePath: file.path });
        setStagedFiles((prev) => { const s = new Set(prev); s.delete(file.path); return s; });
      } else {
        await invoke("git_stage", { directory, filePath: file.path });
        setStagedFiles((prev) => new Set([...prev, file.path]));
      }
      await loadStatus();
      // Rafraîchir le diff si ce fichier est sélectionné
      if (selectedFile === file.path) {
        await loadDiff(file.path, !isStaged);
      }
    } catch (err) {
      console.error("stage/unstage:", err);
    }
  }

  async function handleCommit() {
    if (!commitMessage.trim() || stagedFiles.size === 0 || committing) return;
    setCommitting(true);
    try {
      const hash = await invoke("git_commit", { directory, message: commitMessage });
      setLastCommitHash(hash || "committed");
      setCommitMessage("");
      setStagedFiles(new Set());
      setSelectedFile(null);
      setDiffContent("");
      await loadStatus();
    } catch (err) {
      console.error("git_commit:", err);
    } finally {
      setCommitting(false);
    }
  }

  // D-3 : memoïser le split du diff pour éviter le recalcul à chaque render
  const diffLines = useMemo(() => diffContent.split("\n"), [diffContent]);

  const canCommit = commitMessage.trim().length > 0 && stagedFiles.size > 0 && !committing;

  return (
    <div style={STYLES.panel}>
      {/* Header */}
      <div style={STYLES.panelHeader}>
        <span style={STYLES.panelTitle}>git diff</span>
        <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
          <button style={STYLES.refreshBtn} onClick={loadStatus} aria-label="Rafraîchir">↻</button>
          <button style={STYLES.closeBtn} onClick={onClose} aria-label="Fermer">✕</button>
        </div>
      </div>

      {/* Liste fichiers */}
      <div style={STYLES.fileList}>
        {loading ? (
          <div style={STYLES.loading}>chargement…</div>
        ) : files.length === 0 ? (
          <div style={STYLES.empty}>aucun fichier modifié</div>
        ) : (
          files.map((file) => (
            <div
              key={file.path}
              style={STYLES.fileItem(selectedFile === file.path)}
              onClick={() => loadDiff(file.path, stagedFiles.has(file.path))}
              role="button"
              tabIndex={0}
              aria-pressed={selectedFile === file.path}
              onKeyDown={(e) => e.key === "Enter" && loadDiff(file.path, stagedFiles.has(file.path))}
            >
              <input
                type="checkbox"
                style={STYLES.checkbox}
                checked={stagedFiles.has(file.path)}
                onChange={(e) => handleToggleStage(e, file)}
                onClick={(e) => e.stopPropagation()}
                data-testid={`btn-stage-${file.path}`}
              />
              <span style={STYLES.statusBadge(file.status)}>{file.status[0]}</span>
              <span style={STYLES.filePath}>{file.path}</span>
            </div>
          ))
        )}
      </div>

      {/* Zone diff */}
      <div style={STYLES.diffArea}>
        {diffLoading ? (
          <div style={STYLES.loading}>chargement diff…</div>
        ) : !diffContent ? (
          <div style={STYLES.empty}>sélectionnez un fichier</div>
        ) : (
          <pre style={STYLES.diffPre}>
            {diffLines.map((line, i) => (
              <span key={i} style={STYLES.diffLine(line)}>{line}{"\n"}</span>
            ))}
          </pre>
        )}
      </div>

      {/* Zone commit */}
      <div style={STYLES.commitArea}>
        <textarea
          style={STYLES.commitInput}
          value={commitMessage}
          onChange={(e) => setCommitMessage(e.target.value)}
          placeholder="Message de commit… (Ctrl+Entrée pour commiter)"
          data-testid="input-commit-message"
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.ctrlKey) { e.preventDefault(); handleCommit(); }
          }}
        />
        <div style={STYLES.commitRow}>
          <button
            style={STYLES.commitBtn(!canCommit)}
            disabled={!canCommit}
            onClick={handleCommit}
            data-testid="btn-commit"
          >
            {committing ? "…" : `Commit (${stagedFiles.size})`}
          </button>
          {lastCommitHash && (
            <span style={STYLES.hashBadge}>{lastCommitHash}</span>
          )}
        </div>
      </div>
    </div>
  );
}

import { useState, useEffect, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { COLORS, TYPOGRAPHY, SPACING, BORDERS } from "../tokens";

const STYLES = {
  container: {
    display: "flex",
    flexDirection: "column",
    height: "100%",
    gap: SPACING.lg,
    padding: SPACING.xl,
    overflow: "auto",
  },
  section: {
    background: COLORS.bgPanel,
    border: `${BORDERS.widthDefault} solid ${COLORS.borderDefault}`,
    borderRadius: BORDERS.radiusDefault,
    padding: SPACING.xl,
  },
  sectionTitle: {
    fontSize: TYPOGRAPHY.sizeBase,
    fontWeight: TYPOGRAPHY.weightBold,
    color: COLORS.accentLight,
    fontFamily: TYPOGRAPHY.fontMono,
    marginBottom: SPACING.lg,
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: SPACING.lg,
    padding: `${SPACING.sm} ${SPACING.md}`,
    fontFamily: TYPOGRAPHY.fontMono,
    fontSize: TYPOGRAPHY.sizeSmall,
  },
  branchRow: (isCurrent) => ({
    display: "flex",
    alignItems: "center",
    gap: SPACING.lg,
    padding: `${SPACING.sm} ${SPACING.md}`,
    fontFamily: TYPOGRAPHY.fontMono,
    fontSize: TYPOGRAPHY.sizeSmall,
    background: isCurrent ? "rgba(92,100,255,0.1)" : "transparent",
    borderLeft: isCurrent ? `3px solid ${COLORS.accentLight}` : "3px solid transparent",
    cursor: "pointer",
  }),
  branchName: (isCurrent) => ({
    color: isCurrent ? COLORS.accentLight : COLORS.textMono,
    fontWeight: isCurrent ? TYPOGRAPHY.weightBold : "normal",
    flex: 1,
  }),
  remoteBadge: {
    fontSize: "9px",
    color: COLORS.textDim,
    background: COLORS.bgInfo,
    padding: "1px 4px",
    borderRadius: "3px",
  },
  currentBadge: {
    fontSize: "9px",
    color: COLORS.statusRunning,
    background: COLORS.bgSuccess,
    padding: "1px 4px",
    borderRadius: "3px",
  },
  logEntry: {
    display: "flex",
    gap: SPACING.lg,
    padding: `${SPACING.sm} ${SPACING.md}`,
    fontFamily: TYPOGRAPHY.fontMono,
    fontSize: TYPOGRAPHY.sizeSmall,
    borderBottom: `1px solid ${COLORS.borderDefault}`,
  },
  logHash: {
    color: COLORS.accentLight,
    width: "60px",
    flexShrink: 0,
  },
  logAuthor: {
    color: COLORS.textMuted,
    width: "100px",
    flexShrink: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  logDate: {
    color: COLORS.textDimmer,
    width: "90px",
    flexShrink: 0,
  },
  logMessage: {
    color: COLORS.textBright,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  btn: (variant) => ({
    background: variant === "danger" ? COLORS.borderDangerBg : variant === "primary" ? COLORS.accent : COLORS.borderDefault,
    border: variant === "danger" ? `1px solid ${COLORS.borderDangerStrong}` : variant === "primary" ? "none" : `1px solid ${COLORS.borderDefault}`,
    color: variant === "danger" ? COLORS.statusExited : COLORS.textDefault,
    padding: "3px 10px",
    borderRadius: "4px",
    fontSize: "11px",
    cursor: "pointer",
    fontFamily: TYPOGRAPHY.fontMono,
  }),
  input: {
    background: COLORS.bgApp,
    border: `1px solid ${COLORS.borderDefault}`,
    color: COLORS.textDefault,
    padding: "4px 8px",
    borderRadius: "4px",
    fontFamily: TYPOGRAPHY.fontMono,
    fontSize: "12px",
    outline: "none",
    width: "200px",
  },
  dirInput: {
    background: COLORS.bgApp,
    border: `1px solid ${COLORS.borderDefault}`,
    color: COLORS.textDefault,
    padding: "4px 8px",
    borderRadius: "4px",
    fontFamily: TYPOGRAPHY.fontMono,
    fontSize: "12px",
    outline: "none",
    flex: 1,
    maxWidth: "400px",
  },
  toolbar: {
    display: "flex",
    gap: SPACING.lg,
    alignItems: "center",
    marginBottom: SPACING.lg,
    flexWrap: "wrap",
  },
  empty: {
    color: COLORS.textDisabled,
    fontSize: TYPOGRAPHY.sizeSmall,
    fontFamily: TYPOGRAPHY.fontMono,
    padding: SPACING.xl,
    textAlign: "center",
  },
  error: {
    color: COLORS.statusExited,
    fontSize: TYPOGRAPHY.sizeSmall,
    fontFamily: TYPOGRAPHY.fontMono,
    padding: SPACING.md,
  },
};

export default function GitView() {
  const [directory, setDirectory] = useState("");
  const [branches, setBranches] = useState([]);
  const [logEntries, setLogEntries] = useState([]);
  const [newBranch, setNewBranch] = useState("");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    if (!directory.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const [branchResult, logResult] = await Promise.all([
        invoke("git_branches", { directory }),
        invoke("git_log", { directory, count: 30 }),
      ]);
      setBranches(branchResult);
      setLogEntries(logResult);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, [directory]);

  useEffect(() => {
    if (directory.trim()) loadData();
  }, [directory, loadData]);

  async function handleSwitchBranch(name) {
    setError(null);
    try {
      await invoke("git_switch_branch", { directory, branchName: name });
      await loadData();
    } catch (err) {
      setError(String(err));
    }
  }

  async function handleCreateBranch() {
    if (!newBranch.trim()) return;
    setError(null);
    try {
      await invoke("git_create_branch", { directory, branchName: newBranch.trim() });
      setNewBranch("");
      await loadData();
    } catch (err) {
      setError(String(err));
    }
  }

  async function handleDeleteBranch(name) {
    setError(null);
    try {
      await invoke("git_delete_branch", { directory, branchName: name });
      await loadData();
    } catch (err) {
      setError(String(err));
    }
  }

  const localBranches = branches.filter((b) => !b.is_remote);
  const remoteBranches = branches.filter((b) => b.is_remote);

  return (
    <div style={STYLES.container}>
      {/* Directory selector */}
      <div style={STYLES.toolbar}>
        <span style={{ color: COLORS.textDim, fontSize: "11px", fontFamily: "monospace" }}>Repo :</span>
        <input
          data-testid="git-directory-input"
          style={STYLES.dirInput}
          value={directory}
          onChange={(e) => setDirectory(e.target.value)}
          placeholder="C:\chemin\vers\repo"
          onKeyDown={(e) => e.key === "Enter" && loadData()}
        />
        <button style={STYLES.btn()} onClick={loadData} data-testid="git-refresh-btn">
          Rafraichir
        </button>
      </div>

      {error && <div style={STYLES.error} data-testid="git-error">{error}</div>}

      {!directory.trim() ? (
        <div style={STYLES.empty}>Entrez le chemin d'un repo git pour commencer</div>
      ) : loading ? (
        <div style={STYLES.empty}>Chargement...</div>
      ) : (
        <>
          {/* Branches */}
          <div style={STYLES.section}>
            <div style={STYLES.sectionTitle}>Branches locales ({localBranches.length})</div>
            <div style={STYLES.toolbar}>
              <input
                data-testid="git-new-branch-input"
                style={STYLES.input}
                value={newBranch}
                onChange={(e) => setNewBranch(e.target.value)}
                placeholder="nouvelle-branche"
                onKeyDown={(e) => e.key === "Enter" && handleCreateBranch()}
              />
              <button
                style={STYLES.btn("primary")}
                onClick={handleCreateBranch}
                disabled={!newBranch.trim()}
                data-testid="git-create-branch-btn"
              >
                Creer
              </button>
            </div>
            {localBranches.length === 0 ? (
              <div style={STYLES.empty}>Aucune branche</div>
            ) : (
              localBranches.map((branch) => (
                <div
                  key={branch.name}
                  style={STYLES.branchRow(branch.is_current)}
                  onClick={() => !branch.is_current && handleSwitchBranch(branch.name)}
                  data-testid={`branch-${branch.name}`}
                >
                  <span style={STYLES.branchName(branch.is_current)}>{branch.name}</span>
                  {branch.is_current && <span style={STYLES.currentBadge}>current</span>}
                  {!branch.is_current && (
                    <button
                      style={STYLES.btn("danger")}
                      onClick={(e) => { e.stopPropagation(); handleDeleteBranch(branch.name); }}
                      data-testid={`delete-branch-${branch.name}`}
                    >
                      Suppr
                    </button>
                  )}
                </div>
              ))
            )}
            {remoteBranches.length > 0 && (
              <>
                <div style={{ ...STYLES.sectionTitle, marginTop: SPACING.xl }}>
                  Branches distantes ({remoteBranches.length})
                </div>
                {remoteBranches.map((branch) => (
                  <div key={branch.name} style={STYLES.branchRow(false)}>
                    <span style={STYLES.branchName(false)}>{branch.name}</span>
                    <span style={STYLES.remoteBadge}>remote</span>
                  </div>
                ))}
              </>
            )}
          </div>

          {/* Log */}
          <div style={STYLES.section}>
            <div style={STYLES.sectionTitle}>Historique ({logEntries.length} commits)</div>
            {logEntries.length === 0 ? (
              <div style={STYLES.empty}>Aucun commit</div>
            ) : (
              logEntries.map((entry) => (
                <div key={entry.hash} style={STYLES.logEntry} data-testid={`log-${entry.hash}`}>
                  <span style={STYLES.logHash}>{entry.hash}</span>
                  <span style={STYLES.logAuthor}>{entry.author}</span>
                  <span style={STYLES.logDate}>{entry.date.substring(0, 10)}</span>
                  <span style={STYLES.logMessage}>{entry.message}</span>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}

import { useState, useEffect, useRef, useCallback } from "react";
import { isTauri, invoke } from "@tauri-apps/api/core";
import TerminalGrid from "./components/TerminalGrid";
import ContextPanel from "./components/ContextPanel";
import SquadsView from "./components/SquadsView";
import ConflictsView from "./components/ConflictsView";
import TimelineView from "./components/TimelineView";
import AnalyticsView from "./components/AnalyticsView";
import HealthPanel from "./components/HealthPanel";
import MessagesPanel from "./components/MessagesPanel";
import SettingsView from "./components/SettingsView";
import GitView from "./components/GitView";
import ErrorBoundary from "./components/ErrorBoundary";
import ToastContainer, { showToast } from "./components/Toast";
import { TerminalBusProvider } from "./hooks/useTerminalBus.jsx";
import { COLORS, TYPOGRAPHY, SPACING, BORDERS } from "./tokens";
import { readSettings } from "./utils/settings";
import { applyTheme } from "./tokens";

// Appliquer le thème sauvegardé au démarrage (avant le premier render)
applyTheme(readSettings().theme || "dark");

const VIEWS = [
  { id: "terminals", label: "Terminaux", shortcut: "1" },
  { id: "context", label: "Contexte", shortcut: "2" },
  { id: "squads", label: "Squads", shortcut: "3" },
  { id: "conflicts", label: "Conflits", shortcut: "4" },
  { id: "timeline", label: "Timeline", shortcut: "5" },
  { id: "analytics", label: "Analytics", shortcut: "6" },
  { id: "health", label: "Health", shortcut: "7" },
  { id: "messages", label: "Messages", shortcut: "8" },
  { id: "git", label: "Git", shortcut: "9" },
  { id: "settings", label: "Settings", shortcut: "0" },
];

const STYLES = {
  app: {
    display: "flex",
    flexDirection: "column",
    height: "100vh",
    background: COLORS.bgApp,
  },
  header: {
    display: "flex",
    alignItems: "center",
    gap: SPACING.xxl,
    padding: `${SPACING.lg} ${SPACING.xxxl}`,
    background: COLORS.bgPanel,
    borderBottom: `${BORDERS.widthDefault} solid ${COLORS.borderDefault}`,
    flexShrink: 0,
  },
  title: {
    fontSize: TYPOGRAPHY.sizeTitle,
    fontWeight: TYPOGRAPHY.weightBold,
    color: COLORS.accentLight,
    letterSpacing: "1px",
  },
  spawnForm: {
    display: "flex",
    gap: SPACING.lg,
    alignItems: "center",
    marginLeft: "auto",
  },
  input: {
    background: COLORS.bgInput,
    border: `${BORDERS.widthDefault} solid ${COLORS.borderActive}`,
    color: COLORS.textDefault,
    padding: `${SPACING.sm} ${SPACING.lg}`,
    borderRadius: BORDERS.radius,
    fontSize: TYPOGRAPHY.sizeMd,
    fontFamily: TYPOGRAPHY.fontMono,
    width: "200px",
  },
  btn: {
    background: COLORS.accent,
    border: "none",
    color: "white",
    padding: `${SPACING.sm} ${SPACING.xxl}`,
    borderRadius: BORDERS.radius,
    fontSize: TYPOGRAPHY.sizeMd,
    cursor: "pointer",
    fontFamily: TYPOGRAPHY.fontMono,
  },
  body: {
    flex: 1,
    display: "flex",
    overflow: "hidden",
  },
  sidebar: {
    width: "120px",
    background: COLORS.bgPanelDark,
    borderRight: `${BORDERS.widthDefault} solid ${COLORS.borderDefault}`,
    display: "flex",
    flexDirection: "column",
    flexShrink: 0,
    padding: `${SPACING.sm} 0`,
  },
  navBtn: (active) => ({
    background: active ? COLORS.bgInput : "transparent",
    border: "none",
    borderLeft: active ? `2px solid ${COLORS.accent}` : "2px solid transparent",
    color: active ? COLORS.accentLight : COLORS.textMuted,
    padding: `${SPACING.lg} ${SPACING.xxl}`,
    textAlign: "left",
    fontSize: TYPOGRAPHY.sizeBase,
    cursor: "pointer",
    fontFamily: TYPOGRAPHY.fontMono,
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  }),
  shortcutHint: {
    color: COLORS.textDimmer,
    fontSize: TYPOGRAPHY.sizeXs,
  },
  conflictBadge: {
    background: COLORS.conflictBadge,
    color: "white",
    borderRadius: "50%",
    width: "14px",
    height: "14px",
    fontSize: TYPOGRAPHY.sizeXs,
    textAlign: "center",
    lineHeight: "14px",
    display: "inline-block",
  },
  content: {
    flex: 1,
    overflow: "hidden",
  },
  modal: {
    position: "fixed",
    inset: 0,
    background: "rgba(0,0,0,0.7)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 100,
  },
  modalBox: {
    background: COLORS.bgPanel,
    border: `${BORDERS.widthDefault} solid ${COLORS.borderActive}`,
    borderRadius: BORDERS.radiusLg,
    padding: SPACING.section,
    minWidth: "320px",
    color: COLORS.textDefault,
    fontFamily: TYPOGRAPHY.fontMono,
    fontSize: TYPOGRAPHY.sizeMd,
  },
  modalTitle: {
    color: COLORS.accentLight,
    fontWeight: TYPOGRAPHY.weightBold,
    marginBottom: SPACING.xxxl,
    fontSize: TYPOGRAPHY.sizeTitle,
  },
  shortcutRow: {
    display: "flex",
    gap: SPACING.xxl,
    marginBottom: SPACING.md,
  },
  shortcutKey: {
    background: COLORS.borderDefault,
    padding: `${SPACING.xs} ${SPACING.lg}`,
    borderRadius: "3px",
    color: COLORS.accentLighter,
    minWidth: "80px",
  },
};

export default function App() {
  const [activeView, setActiveView] = useState("terminals");
  const [terminals, setTerminals] = useState([]);
  const [name, setName] = useState("");
  const [dir, setDir] = useState(() => readSettings().defaultDirectory || "C:\\");
  const [cmd, setCmd] = useState(() => readSettings().defaultModel || "claude .");
  const [maxTerminals, setMaxTerminals] = useState(() => Number(readSettings().maxTerminals) || 20);
  const [conflictCount, setConflictCount] = useState(0);
  const [waitingCount, setWaitingCount] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);
  const [_themeKey, setThemeKey] = useState(0);

  const nameInputRef = useRef(null);
  const helpDialogRef = useRef(null);
  const helpCloseRef = useRef(null);

  // F1 — écouter les changements de settings en live (custom event dispatché par SettingsView)
  useEffect(() => {
    function handleSettingsChanged() {
      const s = readSettings();
      if (s.defaultDirectory) setDir(s.defaultDirectory);
      if (s.defaultModel) setCmd(s.defaultModel);
      if (s.maxTerminals) setMaxTerminals(Number(s.maxTerminals) || 20);
    }
    function handleThemeChanged() {
      setThemeKey((k) => k + 1);
    }
    window.addEventListener("settings-changed", handleSettingsChanged);
    window.addEventListener("theme-changed", handleThemeChanged);
    return () => {
      window.removeEventListener("settings-changed", handleSettingsChanged);
      window.removeEventListener("theme-changed", handleThemeChanged);
    };
  }, []);

  // Afficher les erreurs IPC non gérées en toast (au lieu de les avaler dans console.error)
  useEffect(() => {
    function handleUnhandledRejection(event) {
      const msg = event.reason?.toString() || "Erreur inconnue";
      if (msg.includes("Unknown command")) return; // ignorer les erreurs de mock en dev
      showToast(msg.substring(0, 120), "error");
    }
    window.addEventListener("unhandledrejection", handleUnhandledRejection);
    return () => window.removeEventListener("unhandledrejection", handleUnhandledRejection);
  }, []);

  // Item 7 — Charger les terminaux persistés au démarrage
  useEffect(() => {
    if (!isTauri()) return;
    invoke("list_terminals")
      .then((data) => {
        if (data && data.length > 0) {
          const restored = data.map((t) => ({
            reactKey: crypto.randomUUID(),
            name: t.name,
            directory: t.directory,
            command: t.command || null,
            restored: true, // marqueur pour affichage spécial
          }));
          setTerminals(restored);
        }
      })
      .catch((e) => console.error("list_terminals au démarrage:", e));
  }, []);

  // Écouter les messages pour le badge unread
  useEffect(() => {
    function handleMessage() {
      setUnreadMessages((prev) => prev + 1);
    }
    window.addEventListener("terminal-message", handleMessage);
    return () => window.removeEventListener("terminal-message", handleMessage);
  }, []);

  // Callback stable pour recevoir le conflictCount depuis TerminalBusProvider
  const handleConflict = useCallback((count) => {
    setConflictCount(count);
  }, []);

  // Suivi du statut de chaque terminal pour le badge "waiting"
  const terminalStatusesRef = useRef({});
  const handleStatusChange = useCallback((reactKey, status) => {
    terminalStatusesRef.current[reactKey] = status;
    const count = Object.values(terminalStatusesRef.current).filter((s) => s === "waiting").length;
    setWaitingCount(count);
  }, []);

  // Raccourcis clavier globaux
  useEffect(() => {
    function handleKeyDown(e) {
      // Alt+T → focus nom terminal
      if (e.altKey && e.key === "t") {
        e.preventDefault();
        setActiveView("terminals");
        setTimeout(() => nameInputRef.current?.focus(), 50);
        return;
      }
      // Alt+1..9 → navigation vue
      if (e.altKey && e.key >= "1" && e.key <= "9") {
        e.preventDefault();
        const idx = parseInt(e.key) - 1;
        if (VIEWS[idx]) setActiveView(VIEWS[idx].id);
        return;
      }
      // ? → aide
      if (e.key === "?" && !e.altKey && !e.ctrlKey && !e.metaKey) {
        const active = document.activeElement;
        const isInput = active?.tagName === "INPUT" || active?.tagName === "TEXTAREA";
        if (!isInput) {
          setHelpOpen((o) => !o);
        }
        return;
      }
      // Escape → fermer aide
      if (e.key === "Escape") {
        setHelpOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Focus trap — quand la modale d'aide s'ouvre, focus le bouton Fermer
  useEffect(() => {
    if (helpOpen && helpCloseRef.current) {
      helpCloseRef.current.focus();
    }
  }, [helpOpen]);

  // Focus trap keyboard handler — pieger le Tab dans la modale
  function handleHelpKeyDown(e) {
    if (e.key === "Escape") {
      setHelpOpen(false);
      return;
    }
    if (e.key !== "Tab") return;

    const dialog = helpDialogRef.current;
    if (!dialog) return;

    const focusable = dialog.querySelectorAll(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    if (focusable.length === 0) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (e.shiftKey) {
      if (document.activeElement === first) {
        e.preventDefault();
        last.focus();
      }
    } else {
      if (document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  function addTerminal() {
    if (!isTauri()) {
      alert("Cette application doit etre lancee via Tauri (run-dev.bat), pas dans un navigateur.");
      return;
    }
    // F1 — respecter la limite maxTerminals issue des settings
    if (terminals.length >= maxTerminals) {
      alert(`Limite de ${maxTerminals} terminaux atteinte. Modifiez la limite dans Settings.`);
      return;
    }
    const termName = name.trim() || `Terminal ${terminals.length + 1}`;
    const reactKey = crypto.randomUUID();
    setTerminals((prev) => [
      ...prev,
      {
        reactKey,
        name: termName,
        directory: dir.trim() || "C:\\",
        command: cmd.trim() || null,
      },
    ]);
    setName("");
  }

  const removeTerminal = useCallback((reactKey) => {
    delete terminalStatusesRef.current[reactKey];
    const count = Object.values(terminalStatusesRef.current).filter((s) => s === "waiting").length;
    setWaitingCount(count);
    setTerminals((prev) => prev.filter((t) => t.reactKey !== reactKey));
  }, []);

  async function killAllTerminals() {
    if (terminals.length === 0) return;
    if (!window.confirm(`Tuer les ${terminals.length} terminaux ?`)) return;
    try {
      await invoke("kill_all_terminals");
    } catch (err) {
      console.error("kill_all_terminals:", err);
    }
    terminalStatusesRef.current = {};
    setWaitingCount(0);
    setTerminals([]);
  }

  function handleKeyDown(e) {
    if (e.key === "Enter") addTerminal();
  }

  return (
    <TerminalBusProvider onConflict={handleConflict}>
      <ToastContainer />
      <div style={STYLES.app}>
        <div style={STYLES.header}>
          <span style={STYLES.title}>CLAUDE SUPERVISOR</span>
          {activeView === "terminals" && (
            <div style={STYLES.spawnForm}>
              <input
                ref={nameInputRef}
                style={STYLES.input}
                placeholder="Nom (optionnel)"
                aria-label="Nom du terminal"
                data-testid="input-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={handleKeyDown}
              />
              <input
                style={{ ...STYLES.input, width: "180px" }}
                placeholder="Répertoire"
                aria-label="Répertoire de travail"
                data-testid="input-dir"
                value={dir}
                onChange={(e) => setDir(e.target.value)}
                onKeyDown={handleKeyDown}
              />
              <input
                style={{ ...STYLES.input, width: "160px" }}
                placeholder="Commande"
                aria-label="Commande à exécuter"
                value={cmd}
                onChange={(e) => setCmd(e.target.value)}
                onKeyDown={handleKeyDown}
              />
              <button style={STYLES.btn} onClick={addTerminal} aria-label="Spawn — créer un nouveau terminal" data-testid="btn-spawn">
                + Spawn
              </button>
              {terminals.length > 0 && (
                <button
                  style={{ ...STYLES.btn, background: COLORS.dangerDark }}
                  onClick={killAllTerminals}
                  aria-label="Kill All — tuer tous les terminaux"
                  data-testid="btn-kill-all"
                >
                  Kill All ({terminals.length})
                </button>
              )}
            </div>
          )}
        </div>
        <div style={STYLES.body}>
          <div style={STYLES.sidebar} role="tablist">
            {VIEWS.map((view) => (
              <button
                key={view.id}
                id={`tab-${view.id}`}
                role="tab"
                aria-selected={activeView === view.id}
                data-testid={`nav-${view.id}`}
                style={STYLES.navBtn(activeView === view.id)}
                onClick={() => {
                  setActiveView(view.id);
                  if (view.id === "messages") setUnreadMessages(0);
                }}
              >
                <span>{view.label}</span>
                <span style={STYLES.shortcutHint}>
                  {view.id === "conflicts" && conflictCount > 0 ? (
                    <span style={STYLES.conflictBadge}>{conflictCount}</span>
                  ) : view.id === "terminals" && waitingCount > 0 ? (
                    <span style={{ ...STYLES.conflictBadge, background: COLORS.waitingBadge }}>{waitingCount}</span>
                  ) : view.id === "messages" && unreadMessages > 0 ? (
                    <span style={{ ...STYLES.conflictBadge, background: COLORS.accent }}>{unreadMessages}</span>
                  ) : (
                    `Alt+${view.shortcut}`
                  )}
                </span>
              </button>
            ))}
          </div>
          <div
            style={STYLES.content}
            role="tabpanel"
            aria-labelledby={`tab-${activeView}`}
          >
            {/* TerminalGrid — toujours monté pour garder les PTY actifs */}
            <div
              style={{
                display: activeView === "terminals" ? "flex" : "none",
                height: "100%",
                flex: 1,
              }}
            >
              <ErrorBoundary name="Terminaux">
                <TerminalGrid
                  terminals={terminals}
                  onRemove={removeTerminal}
                  onStatusChange={handleStatusChange}
                />
              </ErrorBoundary>
            </div>

            {/* ContextPanel — toujours monté pour préserver le formulaire */}
            <div
              style={{
                display: activeView === "context" ? "flex" : "none",
                height: "100%",
                flex: 1,
              }}
            >
              <ErrorBoundary name="Contexte">
                <ContextPanel />
              </ErrorBoundary>
            </div>

            {/* SquadsView — toujours monté pour préserver le formulaire */}
            <div
              style={{
                display: activeView === "squads" ? "block" : "none",
                height: "100%",
              }}
            >
              <ErrorBoundary name="Squads">
                <SquadsView />
              </ErrorBoundary>
            </div>

            {/* ConflictsView — toujours monté pour ne pas perdre les events file:conflict */}
            <div
              style={{
                display: activeView === "conflicts" ? "block" : "none",
                height: "100%",
              }}
            >
              <ErrorBoundary name="Conflits">
                <ConflictsView />
              </ErrorBoundary>
            </div>
            {activeView === "timeline" && (
              <ErrorBoundary name="Timeline">
                <TimelineView />
              </ErrorBoundary>
            )}
            {activeView === "analytics" && (
              <ErrorBoundary name="Analytics">
                <AnalyticsView />
              </ErrorBoundary>
            )}
            {activeView === "health" && (
              <ErrorBoundary name="Health">
                <HealthPanel />
              </ErrorBoundary>
            )}
            {/* MessagesPanel — toujours monte pour ne pas perdre le listener terminal:message */}
            <div
              style={{
                display: activeView === "messages" ? "block" : "none",
                height: "100%",
              }}
            >
              <ErrorBoundary name="Messages">
                <MessagesPanel />
              </ErrorBoundary>
            </div>
            {activeView === "git" && (
              <ErrorBoundary name="Git">
                <GitView />
              </ErrorBoundary>
            )}
            {activeView === "settings" && (
              <ErrorBoundary name="Settings">
                <SettingsView />
              </ErrorBoundary>
            )}
          </div>
        </div>

        {helpOpen && (
          <div style={STYLES.modal} onClick={() => setHelpOpen(false)}>
            <div
              ref={helpDialogRef}
              style={STYLES.modalBox}
              role="dialog"
              aria-modal="true"
              aria-label="Raccourcis clavier"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={handleHelpKeyDown}
            >
              <div style={STYLES.modalTitle}>Raccourcis clavier</div>
              {VIEWS.map((v) => (
                <div key={v.id} style={STYLES.shortcutRow}>
                  <span style={STYLES.shortcutKey}>Alt+{v.shortcut}</span>
                  <span>{v.label}</span>
                </div>
              ))}
              {/* R3 -- entree Alt+9/Settings supprimee : VIEWS.map la genere deja */}
              <div style={STYLES.shortcutRow}>
                <span style={STYLES.shortcutKey}>Alt+T</span>
                <span>Focus champ nom terminal</span>
              </div>
              <div style={STYLES.shortcutRow}>
                <span style={STYLES.shortcutKey}>?</span>
                <span>Cette aide</span>
              </div>
              <div style={STYLES.shortcutRow}>
                <span style={STYLES.shortcutKey}>Echap</span>
                <span>Fermer cette aide</span>
              </div>
              <button
                ref={helpCloseRef}
                style={{ ...STYLES.btn, marginTop: "12px", alignSelf: "flex-end" }}
                onClick={() => setHelpOpen(false)}
                aria-label="Fermer l'aide"
              >
                Fermer
              </button>
            </div>
          </div>
        )}
      </div>
    </TerminalBusProvider>
  );
}

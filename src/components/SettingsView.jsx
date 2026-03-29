import { useState, useEffect, useRef } from "react";
import { COLORS, TYPOGRAPHY, BORDERS, applyTheme } from "../tokens";
import { SETTINGS_KEY } from "../utils/settings";

const DEFAULTS = {
  defaultModel: "claude .",
  maxTerminals: 20,
  defaultDirectory: "C:\\",
  theme: "dark",
};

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
  content: {
    flex: 1,
    overflow: "auto",
    padding: "16px",
    maxWidth: "480px",
  },
  field: {
    marginBottom: "16px",
  },
  label: {
    display: "block",
    color: COLORS.accentLight,
    fontSize: TYPOGRAPHY.sizeBase,
    marginBottom: "4px",
  },
  input: {
    background: COLORS.bgInput,
    border: `${BORDERS.widthDefault} solid ${COLORS.borderActive}`,
    color: COLORS.textDefault,
    padding: "5px 8px",
    borderRadius: "3px",
    fontSize: "12px",
    fontFamily: "monospace",
    width: "100%",
    boxSizing: "border-box",
  },
  btn: {
    background: COLORS.accent,
    border: "none",
    color: "white",
    padding: "6px 16px",
    borderRadius: BORDERS.radius,
    fontSize: TYPOGRAPHY.sizeMd,
    cursor: "pointer",
    fontFamily: TYPOGRAPHY.fontMono,
  },
  success: {
    color: COLORS.success,
    fontSize: "11px",
    marginTop: "8px",
  },
};

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULTS };
    return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULTS };
  }
}

function saveSettings(settings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export default function SettingsView() {
  const [defaultModel, setDefaultModel] = useState(DEFAULTS.defaultModel);
  const [maxTerminals, setMaxTerminals] = useState(DEFAULTS.maxTerminals);
  const [defaultDirectory, setDefaultDirectory] = useState(DEFAULTS.defaultDirectory);
  const [theme, setTheme] = useState(DEFAULTS.theme);
  const [saved, setSaved] = useState(false);
  const savedTimerRef = useRef(null); // F1 — stocker l'id du timer pour cleanup

  useEffect(() => {
    const s = loadSettings();
    setDefaultModel(s.defaultModel); // eslint-disable-line react-hooks/set-state-in-effect -- initialisation depuis localStorage au montage
    setMaxTerminals(s.maxTerminals);
    setDefaultDirectory(s.defaultDirectory);
    setTheme(s.theme || "dark");
  }, []);

  // F1 — nettoyer le timer au démontage
  useEffect(() => {
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, []);

  function handleSave() {
    saveSettings({ defaultModel, maxTerminals, defaultDirectory, theme });
    applyTheme(theme);
    window.dispatchEvent(new CustomEvent("settings-changed"));
    setSaved(true);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => setSaved(false), 2000);
  }

  function handleKeyDown(e) {
    if (e.key === "Enter") handleSave();
  }

  return (
    <div style={STYLES.container}>
      <div style={STYLES.toolbar}>
        <span style={STYLES.title}>Settings</span>
      </div>
      <div style={STYLES.content}>
        <div style={STYLES.field}>
          <label style={STYLES.label} htmlFor="settings-model">Modele par defaut</label>
          <input
            id="settings-model"
            style={STYLES.input}
            type="text"
            value={defaultModel}
            onChange={(e) => setDefaultModel(e.target.value)}
            onKeyDown={handleKeyDown}
          />
        </div>
        <div style={STYLES.field}>
          <label style={STYLES.label} htmlFor="settings-max-terminals">Limite de terminaux</label>
          <input
            id="settings-max-terminals"
            style={STYLES.input}
            type="number"
            min={1}
            max={100}
            value={maxTerminals}
            onChange={(e) => setMaxTerminals(Number(e.target.value))}
            onKeyDown={handleKeyDown}
          />
        </div>
        <div style={STYLES.field}>
          <label style={STYLES.label} htmlFor="settings-directory">Repertoire de travail par defaut</label>
          <input
            id="settings-directory"
            style={STYLES.input}
            type="text"
            value={defaultDirectory}
            onChange={(e) => setDefaultDirectory(e.target.value)}
            onKeyDown={handleKeyDown}
          />
        </div>
        <div style={STYLES.field}>
          <label style={STYLES.label} htmlFor="settings-theme">Theme</label>
          <select
            id="settings-theme"
            style={{ ...STYLES.input, cursor: "pointer" }}
            value={theme}
            onChange={(e) => setTheme(e.target.value)}
            data-testid="settings-theme"
          >
            <option value="dark">Sombre</option>
            <option value="light">Clair</option>
          </select>
        </div>
        <button style={STYLES.btn} onClick={handleSave}>
          Sauvegarder
        </button>
        {saved && <div style={STYLES.success}>Parametres sauvegardes.</div>}
      </div>
    </div>
  );
}

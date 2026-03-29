/**
 * Design tokens — Claude Supervisor
 * Centralize colors, typography, and spacing used across all components.
 * Supports dark and light themes with the same token keys.
 */

// ---------------------------------------------------------------------------
// Dark theme colors
// ---------------------------------------------------------------------------

const darkColors = {
  // Backgrounds
  bgDeep: "#0a0a1a",
  bgApp: "#0d0d1a",
  bgPanel: "#16213e",
  bgPanelDark: "#0f0f1a",
  bgInput: "#1a1a3e",

  // Backgrounds — semantic
  bgError: "#1a0a0a",
  bgErrorStrong: "#3a1a1a",
  bgConflict: "#2a1a1a",
  bgSuccess: "#1a3a1a",
  bgBroadcast: "#1a150d",
  bgSent: "#1a1a3e",
  bgInfo: "#1a1a3a",
  bgReceived: "#0f1a10",

  // Backgrounds — status badges (terminal header)
  bgStatusSpawning: "#2a2a2a",
  bgStatusRunning: "#1a3a1a",
  bgStatusIdle: "#2a2a1a",
  bgStatusWaiting: "#3a2a1a",
  bgStatusExited: "#3a1a1a",

  // Borders
  borderDefault: "#2a2a4a",
  borderActive: "#3a3a6a",
  borderTerminal: "#2a2a5a",
  borderSubtle: "#1a1a2a",
  borderConflict: "#c0392b",
  borderErrorStrong: "#5a2a2a",
  borderSuccessStrong: "#2a5a2a",
  borderInfoStrong: "#2a2a5a",
  borderDangerStrong: "#8a3a3a",
  borderDangerBg: "#5a1a1a",

  // Brand / Accent
  accent: "#5c64ff",
  accentLight: "#7c83fd",
  accentLighter: "#a0a8ff",

  // Text
  textDefault: "#e0e0e0",
  textMuted: "#aaa",
  textDim: "#888",
  textDimmer: "#666",
  textSubtle: "#777",
  textDisabled: "#555",
  textGhost: "#555577",
  textMono: "#c0c0d0",
  textLink: "#a0c4ff",
  textBright: "#d0d0e0",

  // Status
  statusRunning: "#5aff5a",
  statusIdle: "#ffcc44",
  statusWaiting: "#ff9944",
  statusExited: "#ff5a5a",
  statusSpawning: "#aaa",

  // Semantic colors
  success: "#2ecc71",
  successAlt: "#27ae60",
  successBright: "#7aff7a",
  warning: "#f39c12",
  danger: "#e74c3c",
  dangerDark: "#c0392b",
  dangerBright: "#ff7a7a",
  info: "#3498db",
  purple: "#9b59b6",
  teal: "#1abc9c",
  pink: "#ff79c6",

  // Terminal theme
  termBg: "#0a0a1a",
  termFg: "#e0e0e0",
  termCursor: "#7c83fd",
  termSelection: "#3a3a6a",

  // Badge
  conflictBadge: "#c0392b",
  waitingBadge: "#e67e22",

  // Git diff
  diffAddLine: "rgba(90,255,90,0.05)",
  diffRemoveLine: "rgba(255,90,90,0.05)",

  // Misc — white text for buttons on colored backgrounds
  textOnColor: "white",
};

// ---------------------------------------------------------------------------
// Light theme colors
// ---------------------------------------------------------------------------

const lightColors = {
  // Backgrounds
  bgDeep: "#f5f5f8",
  bgApp: "#ffffff",
  bgPanel: "#e8ecf4",
  bgPanelDark: "#eaeef5",
  bgInput: "#f0f0f8",

  // Backgrounds — semantic
  bgError: "#fff0f0",
  bgErrorStrong: "#ffe0e0",
  bgConflict: "#ffe8e8",
  bgSuccess: "#e8ffe8",
  bgBroadcast: "#fff8e8",
  bgSent: "#e8e8ff",
  bgInfo: "#e8f0ff",
  bgReceived: "#e8ffe8",

  // Backgrounds — status badges (terminal header)
  bgStatusSpawning: "#e0e0e0",
  bgStatusRunning: "#d4f5d4",
  bgStatusIdle: "#f5f0d4",
  bgStatusWaiting: "#f5e0d4",
  bgStatusExited: "#f5d4d4",

  // Borders
  borderDefault: "#c8c8d8",
  borderActive: "#a0a0c0",
  borderTerminal: "#b0b0d0",
  borderSubtle: "#d8d8e8",
  borderConflict: "#e74c3c",
  borderErrorStrong: "#e0a0a0",
  borderSuccessStrong: "#a0d0a0",
  borderInfoStrong: "#a0a0d0",
  borderDangerStrong: "#d08080",
  borderDangerBg: "#f0d0d0",

  // Brand / Accent
  accent: "#4a52e0",
  accentLight: "#5a62f0",
  accentLighter: "#7078ff",

  // Text
  textDefault: "#1a1a2e",
  textMuted: "#555",
  textDim: "#666",
  textDimmer: "#888",
  textSubtle: "#777",
  textDisabled: "#aaa",
  textGhost: "#999ab0",
  textMono: "#333348",
  textLink: "#2a5aaa",
  textBright: "#2a2a3e",

  // Status
  statusRunning: "#1a8a1a",
  statusIdle: "#b08800",
  statusWaiting: "#c06600",
  statusExited: "#cc2a2a",
  statusSpawning: "#888",

  // Semantic colors
  success: "#27ae60",
  successAlt: "#1e8e50",
  successBright: "#2ecc71",
  warning: "#d98a00",
  danger: "#c0392b",
  dangerDark: "#a03020",
  dangerBright: "#e74c3c",
  info: "#2980b9",
  purple: "#8e44ad",
  teal: "#16a085",
  pink: "#d63384",

  // Terminal theme
  termBg: "#ffffff",
  termFg: "#1a1a2e",
  termCursor: "#4a52e0",
  termSelection: "#c8c8f0",

  // Badge
  conflictBadge: "#e74c3c",
  waitingBadge: "#e67e22",

  // Git diff
  diffAddLine: "rgba(0,160,0,0.08)",
  diffRemoveLine: "rgba(200,0,0,0.08)",

  // Misc — white text for buttons on colored backgrounds
  textOnColor: "white",
};

// ---------------------------------------------------------------------------
// Typographie
// ---------------------------------------------------------------------------

export const TYPOGRAPHY = {
  fontMono: "Consolas, 'Cascadia Code', monospace",
  fontMonoFallback: "Consolas, monospace",

  sizeXs: "9px",
  sizeSm: "10px",
  sizeBase: "11px",
  sizeMd: "12px",
  sizeLg: "13px",
  sizeXl: "14px",
  sizeTitle: "14px",

  weightBold: "bold",
  weightNormal: "normal",

  lineHeightTerminal: 1.2,
  lineHeightBase: 1.4,
};

// ---------------------------------------------------------------------------
// Espacement
// ---------------------------------------------------------------------------

export const SPACING = {
  xs: "2px",
  sm: "4px",
  md: "6px",
  lg: "8px",
  xl: "10px",
  xxl: "12px",
  xxxl: "16px",
  section: "24px",
};

// ---------------------------------------------------------------------------
// Bordures
// ---------------------------------------------------------------------------

export const BORDERS = {
  radius: "4px",
  radiusMd: "6px",
  radiusLg: "8px",
  widthDefault: "1px",
};

// ---------------------------------------------------------------------------
// Themes
// ---------------------------------------------------------------------------

export const darkTheme = { colors: darkColors };
export const lightTheme = { colors: lightColors };
export const defaultTheme = darkTheme;

// Retro-compatibilite — les composants importent COLORS directement.
// COLORS est un objet mutable : applyTheme() copie les couleurs du thème actif dedans.
// Cela permet le theme switching sans refactorer tous les imports.
export const COLORS = { ...darkColors };

/**
 * Applique un thème en copiant ses couleurs dans l'objet COLORS partagé.
 * Déclenche un custom event "theme-changed" pour forcer le re-render de l'app.
 * @param {"dark"|"light"} themeName
 */
export function applyTheme(themeName) {
  const source = themeName === "light" ? lightColors : darkColors;
  Object.keys(source).forEach((key) => {
    COLORS[key] = source[key];
  });
  window.dispatchEvent(new CustomEvent("theme-changed", { detail: themeName }));
}

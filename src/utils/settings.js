/**
 * Shared settings utilities -- used by App.jsx and SettingsView.jsx.
 */

export const SETTINGS_KEY = "claude-supervisor-settings";

/**
 * Read settings from localStorage.
 * Returns an empty object if localStorage is unavailable or JSON is invalid.
 */
export function readSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // localStorage indisponible ou JSON invalide
  }
  return {};
}

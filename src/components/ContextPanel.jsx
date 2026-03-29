import { useState, useEffect, useCallback, useMemo } from "react";
import { invoke } from "@tauri-apps/api/core";
import { COLORS, TYPOGRAPHY, BORDERS } from "../tokens";
import InlineError from "./InlineError";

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
  title: {
    color: COLORS.accentLight,
    fontWeight: TYPOGRAPHY.weightBold,
    flex: 1,
  },
  input: {
    background: COLORS.bgInput,
    border: `${BORDERS.widthDefault} solid ${COLORS.borderActive}`,
    color: COLORS.textDefault,
    padding: "3px 6px",
    borderRadius: "3px",
    fontSize: "11px",
    fontFamily: "monospace",
  },
  btn: {
    background: COLORS.accent,
    border: "none",
    color: "white",
    padding: "3px 10px",
    borderRadius: "3px",
    fontSize: TYPOGRAPHY.sizeBase,
    cursor: "pointer",
    fontFamily: TYPOGRAPHY.fontMono,
  },
  btnDanger: {
    background: COLORS.dangerDark,
    border: "none",
    color: "white",
    padding: "2px 8px",
    borderRadius: "3px",
    fontSize: "11px",
    cursor: "pointer",
  },
  content: {
    flex: 1,
    overflow: "auto",
    padding: "8px",
  },
  namespace: {
    marginBottom: "12px",
  },
  nsHeader: {
    color: COLORS.accentLight,
    fontSize: TYPOGRAPHY.sizeBase,
    fontWeight: TYPOGRAPHY.weightBold,
    padding: "4px 0",
    borderBottom: `${BORDERS.widthDefault} solid ${COLORS.borderDefault}`,
    marginBottom: "4px",
  },
  row: {
    display: "flex",
    gap: "8px",
    alignItems: "center",
    padding: "3px 0",
  },
  key: { color: COLORS.textLink, minWidth: "120px" },
  value: { flex: 1, color: COLORS.textDefault },
  editInput: {
    flex: 1,
    background: COLORS.bgInput,
    border: `${BORDERS.widthDefault} solid ${COLORS.accent}`,
    color: COLORS.textDefault,
    padding: "2px 4px",
    borderRadius: "2px",
    fontSize: TYPOGRAPHY.sizeBase,
    fontFamily: TYPOGRAPHY.fontMono,
  },
};

export default function ContextPanel() {
  const [entries, setEntries] = useState([]);
  const [newKey, setNewKey] = useState("");
  const [newValue, setNewValue] = useState("");
  const [newNamespace, setNewNamespace] = useState("default");
  const [editingKey, setEditingKey] = useState(null);
  const [editingValue, setEditingValue] = useState("");
  const [error, setError] = useState(null); // U1 — état d'erreur inline

  const load = useCallback(async () => {
    try {
      const data = await invoke("context_get_all");
      setEntries(data);
      setError(null);
    } catch (e) {
      console.error("context_get_all:", e);
      setError("Erreur chargement contexte : " + e);
    }
  }, []);

  useEffect(() => {
    load(); // eslint-disable-line react-hooks/set-state-in-effect -- chargement initial au montage
  }, [load]);

  async function handleAdd() {
    if (!newKey.trim()) return;
    try {
      await invoke("context_set", {
        key: newKey.trim(),
        value: newValue,
        namespace: newNamespace.trim() || "default",
      });
      setNewKey("");
      setNewValue("");
      setError(null);
      await load();
    } catch (e) {
      console.error("context_set:", e);
      setError("Erreur ajout : " + e);
    }
  }

  function handleKeyDownAdd(e) {
    if (e.key === "Enter") handleAdd(); // U2 — soumettre via Enter
  }

  async function handleDelete(key) {
    if (!window.confirm(`Supprimer l'entrée "${key}" ?`)) return;
    try {
      await invoke("context_delete", { key });
      await load();
    } catch (e) {
      console.error("context_delete:", e);
    }
  }

  async function handleSaveEdit(key) {
    try {
      const entry = entries.find((e) => e.key === key);
      await invoke("context_set", {
        key,
        value: editingValue,
        namespace: entry?.namespace || "default",
      });
      setEditingKey(null);
      await load();
    } catch (e) {
      console.error("context_set:", e);
    }
  }

  // U3 — useMemo pour éviter le recalcul à chaque rendu
  const grouped = useMemo(() => entries.reduce((acc, entry) => {
    const ns = entry.namespace || "default";
    if (!acc[ns]) acc[ns] = [];
    acc[ns].push(entry);
    return acc;
  }, {}), [entries]);

  return (
    <div style={STYLES.container}>
      <div style={STYLES.toolbar}>
        <span style={STYLES.title}>Contexte partagé</span>
        <input
          style={STYLES.input}
          placeholder="Clé"
          aria-label="Clé"
          data-testid="input-context-key"
          value={newKey}
          onChange={(e) => setNewKey(e.target.value)}
          onKeyDown={handleKeyDownAdd}
        />
        <input
          style={{ ...STYLES.input, width: "160px" }}
          placeholder="Valeur"
          aria-label="Valeur"
          data-testid="input-context-value"
          value={newValue}
          onChange={(e) => setNewValue(e.target.value)}
          onKeyDown={handleKeyDownAdd}
        />
        <input
          style={{ ...STYLES.input, width: "100px" }}
          placeholder="Namespace"
          aria-label="Namespace"
          data-testid="input-context-namespace"
          value={newNamespace}
          onChange={(e) => setNewNamespace(e.target.value)}
          onKeyDown={handleKeyDownAdd}
        />
        <button style={STYLES.btn} onClick={handleAdd} data-testid="btn-context-set">
          Ajouter
        </button>
      </div>
      <InlineError message={error} />
      <div style={STYLES.content}>
        {Object.keys(grouped).length === 0 && (
          <div style={{ color: COLORS.textDisabled, padding: "16px" }}>Aucune entrée de contexte.</div>
        )}
        {Object.entries(grouped).map(([ns, nsEntries]) => (
          <div key={ns} style={STYLES.namespace}>
            <div style={STYLES.nsHeader}>{ns}</div>
            {nsEntries.map((entry) => (
              <div key={entry.key} style={STYLES.row}>
                <span style={STYLES.key}>{entry.key}</span>
                {editingKey === entry.key ? (
                  <>
                    <input
                      style={STYLES.editInput}
                      value={editingValue}
                      onChange={(e) => setEditingValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleSaveEdit(entry.key);
                        if (e.key === "Escape") setEditingKey(null);
                      }}
                      autoFocus
                    />
                    <button style={STYLES.btn} onClick={() => handleSaveEdit(entry.key)}>
                      OK
                    </button>
                    <button style={STYLES.btnDanger} onClick={() => setEditingKey(null)}>
                      Annuler
                    </button>
                  </>
                ) : (
                  <>
                    <span
                      style={{ ...STYLES.value, cursor: "pointer" }}
                      onDoubleClick={() => {
                        setEditingKey(entry.key);
                        setEditingValue(entry.value);
                      }}
                      title="Double-clic pour éditer"
                    >
                      {entry.value}
                    </span>
                    <button
                      style={STYLES.btnDanger}
                      onClick={() => handleDelete(entry.key)}
                      data-testid={`btn-context-delete-${entry.key}`}
                    >
                      Suppr
                    </button>
                  </>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

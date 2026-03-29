import { useState, useEffect, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { COLORS, TYPOGRAPHY, BORDERS } from "../tokens";
// InlineError retiré — non utilisé dans ce composant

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
  btn: {
    background: COLORS.accent,
    border: "none",
    color: "white",
    padding: "3px 10px",
    borderRadius: "3px",
    fontSize: "11px",
    cursor: "pointer",
  },
  btnGreen: {
    background: COLORS.successAlt,
    border: "none",
    color: "white",
    padding: "3px 10px",
    borderRadius: "3px",
    fontSize: TYPOGRAPHY.sizeBase,
    cursor: "pointer",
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
  content: { flex: 1, overflow: "auto", padding: "8px", display: "flex", gap: "16px" },
  panel: { flex: 1, minWidth: "300px" },
  panelTitle: { color: COLORS.accentLight, fontSize: TYPOGRAPHY.sizeBase, fontWeight: TYPOGRAPHY.weightBold, marginBottom: "8px" },
  squad: {
    background: COLORS.bgPanel,
    border: `${BORDERS.widthDefault} solid ${COLORS.borderDefault}`,
    borderRadius: "4px",
    padding: "8px",
    marginBottom: "8px",
  },
  squadName: { fontWeight: TYPOGRAPHY.weightBold, color: COLORS.textLink, marginBottom: "4px" },
  task: {
    display: "flex",
    gap: "6px",
    alignItems: "center",
    padding: "2px 0",
    fontSize: "11px",
  },
  statusDot: {
    width: "8px",
    height: "8px",
    borderRadius: "50%",
    flexShrink: 0,
  },
  input: {
    background: COLORS.bgInput,
    border: `${BORDERS.widthDefault} solid ${COLORS.borderActive}`,
    color: COLORS.textDefault,
    padding: "3px 6px",
    borderRadius: "3px",
    fontSize: TYPOGRAPHY.sizeBase,
    fontFamily: TYPOGRAPHY.fontMono,
    width: "100%",
    marginBottom: "4px",
  },
  formRow: { display: "flex", gap: "4px", marginBottom: "4px", alignItems: "center" },
  label: { color: COLORS.accentLight, fontSize: TYPOGRAPHY.sizeSm, minWidth: "60px" },
};

const STATUS_COLORS = {
  pending: COLORS.warning,
  running: COLORS.info,
  done: COLORS.success,
  failed: COLORS.dangerDark,
};

const STYLES_ERROR = {
  error: {
    background: COLORS.bgErrorStrong,
    border: `${BORDERS.widthDefault} solid ${COLORS.borderConflict}`,
    color: COLORS.danger,
    padding: "6px 10px",
    borderRadius: BORDERS.radius,
    fontSize: TYPOGRAPHY.sizeBase,
    marginTop: "4px",
  },
};

export default function SquadsView() {
  const [squads, setSquads] = useState([]);
  const [newName, setNewName] = useState("");
  // depends_on stocké comme tableau de noms de tâches sélectionnés
  const [newTasks, setNewTasks] = useState([
    { id: crypto.randomUUID(), name: "", command: "", directory: "C:\\", depends_on: [] },
  ]);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const data = await invoke("list_squads");
      setSquads(data);
    } catch (e) {
      console.error("list_squads:", e);
    }
  }, []);

  useEffect(() => {
    load(); // eslint-disable-line react-hooks/set-state-in-effect -- chargement initial au montage
  }, [load]);

  function addTaskRow() {
    setNewTasks((prev) => [
      ...prev,
      { id: crypto.randomUUID(), name: "", command: "", directory: "C:\\", depends_on: [] },
    ]);
  }

  function updateTask(index, field, value) {
    setNewTasks((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  }

  function removeTaskRow(index) {
    setNewTasks((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleCreate() {
    if (!newName.trim()) return;
    const tasks = newTasks
      .filter((t) => t.name.trim() && t.command.trim())
      .map((t) => ({
        name: t.name.trim(),
        command: t.command.trim(),
        directory: t.directory.trim() || "C:\\",
        // depends_on est un tableau de noms — le backend résout par nom ou UUID
        depends_on: t.depends_on,
      }));

    try {
      setError(null);
      await invoke("create_squad", { name: newName.trim(), tasks });
      setNewName("");
      setNewTasks([{ id: crypto.randomUUID(), name: "", command: "", directory: "C:\\", depends_on: [] }]); // R1 — id requis pour key stable
      await load();
    } catch (e) {
      setError("Erreur creation squad: " + e);
    }
  }

  async function handleStart(squadId) {
    try {
      await invoke("start_squad", { id: squadId });
      await load();
    } catch (e) {
      console.error("start_squad:", e);
    }
  }

  async function handleDelete(squadId) {
    if (!window.confirm("Supprimer ce squad ?")) return;
    try {
      await invoke("delete_squad", { id: squadId });
      await load();
    } catch (e) {
      console.error("delete_squad:", e);
    }
  }

  return (
    <div style={STYLES.container}>
      <div style={STYLES.toolbar}>
        <span style={STYLES.title}>Squads — taches paralleles</span>
        <button style={STYLES.btn} onClick={load}>
          Actualiser
        </button>
      </div>
      <div style={STYLES.content}>
        {/* Panneau creation */}
        <div style={STYLES.panel}>
          <div style={STYLES.panelTitle}>Creer un squad</div>
          <input
            style={STYLES.input}
            placeholder="Nom du squad"
            aria-label="Nom du squad"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          {newTasks.map((task, i) => (
            <div
              key={task.id}
              style={{
                background: COLORS.bgPanelDark,
                border: `${BORDERS.widthDefault} solid ${COLORS.borderDefault}`,
                borderRadius: "3px",
                padding: "6px",
                marginBottom: "6px",
              }}
            >
              <div style={STYLES.formRow}>
                <span style={STYLES.label}>Nom</span>
                <input
                  style={{ ...STYLES.input, marginBottom: 0, flex: 1 }}
                  placeholder="Tache"
                  aria-label={`Nom de la tâche ${i + 1}`}
                  value={task.name}
                  onChange={(e) => updateTask(i, "name", e.target.value)}
                />
                <button style={STYLES.btnDanger} onClick={() => removeTaskRow(i)} aria-label={`Supprimer la tâche ${i + 1}`}>
                  x
                </button>
              </div>
              <div style={STYLES.formRow}>
                <span style={STYLES.label}>Commande</span>
                <input
                  style={{ ...STYLES.input, marginBottom: 0, flex: 1 }}
                  placeholder="cmd /c echo test"
                  aria-label={`Commande de la tâche ${i + 1}`}
                  value={task.command}
                  onChange={(e) => updateTask(i, "command", e.target.value)}
                />
              </div>
              <div style={STYLES.formRow}>
                <span style={STYLES.label}>Repertoire</span>
                <input
                  style={{ ...STYLES.input, marginBottom: 0, flex: 1 }}
                  value={task.directory}
                  onChange={(e) => updateTask(i, "directory", e.target.value)}
                />
              </div>
              {/* Sélecteur de dépendances — visible uniquement si d'autres tâches nommées existent */}
              {newTasks.some((other, j) => j !== i && other.name.trim()) && (
                <div style={STYLES.formRow}>
                  <span style={STYLES.label}>Depends</span>
                  <select
                    multiple
                    style={{
                      ...STYLES.input,
                      marginBottom: 0,
                      flex: 1,
                      height: `${Math.min(4, newTasks.filter((_, j) => j !== i && newTasks[j].name.trim()).length) * 20 + 8}px`,
                    }}
                    value={task.depends_on}
                    onChange={(e) => {
                      const selected = Array.from(e.target.selectedOptions).map((o) => o.value);
                      updateTask(i, "depends_on", selected);
                    }}
                  >
                    {newTasks
                      .filter((other, j) => j !== i && other.name.trim())
                      .map((other) => (
                        <option key={other.id} value={other.name.trim()}> {/* R2 — key stable via id */}
                          {other.name.trim()}
                        </option>
                      ))}
                  </select>
                </div>
              )}
            </div>
          ))}
          <div style={{ display: "flex", gap: "6px" }}>
            <button style={STYLES.btn} onClick={addTaskRow}>
              + Tache
            </button>
            <button style={STYLES.btnGreen} onClick={handleCreate} data-testid="btn-squad-create">
              Creer Squad
            </button>
          </div>
          {error && <div style={STYLES_ERROR.error}>{error}</div>}
        </div>

        {/* Liste squads */}
        <div style={STYLES.panel}>
          <div style={STYLES.panelTitle}>Squads existants ({squads.length})</div>
          {squads.length === 0 && (
            <div style={{ color: COLORS.textDisabled }}>Aucun squad cree.</div>
          )}
          {squads.map((squad) => (
            <div key={squad.id} style={STYLES.squad}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
                <span style={STYLES.squadName}>{squad.name}</span>
                <button style={STYLES.btnGreen} onClick={() => handleStart(squad.id)} data-testid={`btn-squad-start-${squad.id}`}>
                  Start
                </button>
                <button style={STYLES.btnDanger} onClick={() => handleDelete(squad.id)} data-testid={`btn-squad-delete-${squad.id}`}>
                  Suppr
                </button>
              </div>
              {squad.tasks.map((task) => (
                <div key={task.id} style={STYLES.task}>
                  <div
                    style={{
                      ...STYLES.statusDot,
                      background: STATUS_COLORS[task.status] || COLORS.textDisabled,
                    }}
                  />
                  <span style={{ flex: 1 }}>{task.name}</span>
                  <span style={{ color: COLORS.textDisabled }}>{task.status}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

import { useState, useEffect, useCallback } from "react";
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
    padding: "2px 8px",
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
  content: { flex: 1, overflow: "auto", padding: "8px" },
  addForm: {
    background: COLORS.bgPanel,
    border: `${BORDERS.widthDefault} solid ${COLORS.borderDefault}`,
    borderRadius: "4px",
    padding: "8px",
    marginBottom: "12px",
    display: "flex",
    gap: "6px",
    flexWrap: "wrap",
    alignItems: "center",
  },
  input: {
    background: COLORS.bgInput,
    border: `${BORDERS.widthDefault} solid ${COLORS.borderActive}`,
    color: COLORS.textDefault,
    padding: "3px 6px",
    borderRadius: "3px",
    fontSize: TYPOGRAPHY.sizeBase,
    fontFamily: TYPOGRAPHY.fontMono,
  },
  check: {
    background: COLORS.bgPanel,
    border: `${BORDERS.widthDefault} solid ${COLORS.borderDefault}`,
    borderRadius: "4px",
    padding: "8px",
    marginBottom: "6px",
    display: "flex",
    gap: "8px",
    alignItems: "center",
  },
  status: { fontSize: "16px", minWidth: "20px", textAlign: "center" },
  info: { flex: 1 },
  name: { fontWeight: TYPOGRAPHY.weightBold, color: COLORS.textLink },
  cmd: { color: COLORS.textSubtle, fontSize: TYPOGRAPHY.sizeSm },
  result: {
    fontSize: TYPOGRAPHY.sizeSm,
    marginTop: "2px",
    color: COLORS.textMuted,
    fontFamily: TYPOGRAPHY.fontMono,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    maxWidth: "300px",
  },
};

function statusIcon(check) {
  if (!check.last_result) return "?";
  return check.last_result.success ? "✓" : "✗";
}

function statusColor(check) {
  if (!check.last_result) return COLORS.textSubtle;
  return check.last_result.success ? COLORS.success : COLORS.danger;
}

export default function HealthPanel() {
  const [checks, setChecks] = useState([]);
  const [newName, setNewName] = useState("");
  const [newCmd, setNewCmd] = useState("");
  const [newCwd, setNewCwd] = useState("C:\\");
  const [newInterval, setNewInterval] = useState("60");
  const [running, setRunning] = useState(new Set());
  const [error, setError] = useState(null); // U1 — état d'erreur inline

  const load = useCallback(async () => {
    try {
      const data = await invoke("list_health_checks");
      setChecks(data);
      setError(null);
    } catch (e) {
      console.error("list_health_checks:", e);
      setError("Erreur chargement health checks : " + e);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleAdd() {
    if (!newName.trim() || !newCmd.trim()) return;
    try {
      await invoke("add_health_check", {
        name: newName.trim(),
        command: newCmd.trim(),
        cwd: newCwd.trim() || "C:\\",
        intervalSecs: parseInt(newInterval) || 60,
      });
      setNewName("");
      setNewCmd("");
      setError(null);
      await load();
    } catch (e) {
      console.error("add_health_check:", e);
      setError("Erreur ajout : " + e);
    }
  }

  function handleKeyDownAdd(e) {
    if (e.key === "Enter") handleAdd(); // U2 — soumettre via Enter
  }

  async function handleRun(id) {
    setRunning((prev) => new Set([...prev, id]));
    try {
      await invoke("run_health_check", { id });
      await load();
    } catch (e) {
      console.error("run_health_check:", e);
    } finally {
      setRunning((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }

  async function handleDelete(id) {
    if (!window.confirm("Supprimer ce health check ?")) return;
    try {
      await invoke("delete_health_check", { id });
      await load();
    } catch (e) {
      console.error("delete_health_check:", e);
    }
  }

  return (
    <div style={STYLES.container}>
      <div style={STYLES.toolbar}>
        <span style={STYLES.title}>Health Checks</span>
        <button style={STYLES.btn} onClick={load}>
          Actualiser
        </button>
      </div>
      <InlineError message={error} />
      <div style={STYLES.content}>
        <div style={STYLES.addForm}>
          <input
            style={STYLES.input}
            placeholder="Nom"
            aria-label="Nom du health check"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={handleKeyDownAdd}
          />
          <input
            style={{ ...STYLES.input, width: "200px" }}
            placeholder="Commande"
            aria-label="Commande du health check"
            value={newCmd}
            onChange={(e) => setNewCmd(e.target.value)}
            onKeyDown={handleKeyDownAdd}
          />
          <input
            style={{ ...STYLES.input, width: "140px" }}
            placeholder="Repertoire"
            aria-label="Répertoire de travail du health check"
            value={newCwd}
            onChange={(e) => setNewCwd(e.target.value)}
            onKeyDown={handleKeyDownAdd}
          />
          <input
            style={{ ...STYLES.input, width: "60px" }}
            placeholder="Interval (s)"
            aria-label="Intervalle en secondes"
            value={newInterval}
            onChange={(e) => setNewInterval(e.target.value)}
            onKeyDown={handleKeyDownAdd}
            type="number"
          />
          <button style={STYLES.btnGreen} onClick={handleAdd} aria-label="Ajouter le health check" data-testid="btn-health-add">
            Ajouter
          </button>
        </div>

        {checks.length === 0 && (
          <div style={{ color: COLORS.textDisabled }}>Aucun health check configure.</div>
        )}
        {checks.map((check) => (
          <div key={check.id} style={STYLES.check}>
            <span style={{ ...STYLES.status, color: statusColor(check) }}>
              {statusIcon(check)}
            </span>
            <div style={STYLES.info}>
              <div style={STYLES.name}>{check.name}</div>
              <div style={STYLES.cmd}>
                {check.command} @ {check.cwd}
              </div>
              {check.last_result && (
                <div style={STYLES.result}>
                  {check.last_result.output?.trim().slice(0, 80)}
                </div>
              )}
            </div>
            <button
              style={STYLES.btnGreen}
              onClick={() => handleRun(check.id)}
              disabled={running.has(check.id)}
              aria-label={`Exécuter le check ${check.name}`}
              data-testid={`btn-health-run-${check.id}`}
            >
              {running.has(check.id) ? "..." : "Run"}
            </button>
            <button
              style={STYLES.btnDanger}
              onClick={() => handleDelete(check.id)}
              aria-label={`Supprimer le check ${check.name}`}
              data-testid={`btn-health-delete-${check.id}`}
            >
              Suppr
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

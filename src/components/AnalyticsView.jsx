import { useState, useEffect, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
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
  content: { flex: 1, overflow: "auto", padding: "16px" },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(3, 1fr)",
    gap: "12px",
    marginBottom: "24px",
  },
  card: {
    background: COLORS.bgPanel,
    border: `${BORDERS.widthDefault} solid ${COLORS.borderDefault}`,
    borderRadius: "6px",
    padding: "12px",
    textAlign: "center",
  },
  cardValue: {
    fontSize: "28px",
    fontWeight: TYPOGRAPHY.weightBold,
    color: COLORS.accentLight,
    display: "block",
    marginBottom: "4px",
  },
  cardLabel: { color: COLORS.textSubtle, fontSize: TYPOGRAPHY.sizeBase },
  chartsRow: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "12px",
    marginBottom: "24px",
  },
  chartCard: {
    background: COLORS.bgPanel,
    border: `${BORDERS.widthDefault} solid ${COLORS.borderDefault}`,
    borderRadius: "6px",
    padding: "12px",
  },
  chartTitle: {
    fontSize: TYPOGRAPHY.sizeBase,
    color: COLORS.textSubtle,
    marginBottom: "8px",
    textAlign: "center",
  },
  exportRow: {
    display: "flex",
    gap: "8px",
    justifyContent: "flex-end",
    marginBottom: "12px",
  },
  exportBtn: {
    background: COLORS.borderDefault,
    border: `${BORDERS.widthDefault} solid ${COLORS.borderDefault}`,
    color: COLORS.textMuted,
    padding: "3px 10px",
    borderRadius: "3px",
    fontSize: "10px",
    cursor: "pointer",
  },
  table: { width: "100%", borderCollapse: "collapse" },
  th: {
    textAlign: "left",
    color: COLORS.accentLight,
    padding: "4px 8px",
    borderBottom: `${BORDERS.widthDefault} solid ${COLORS.borderDefault}`,
    fontSize: TYPOGRAPHY.sizeBase,
  },
  td: {
    padding: "4px 8px",
    borderBottom: `${BORDERS.widthDefault} solid ${COLORS.borderSubtle}`,
    color: COLORS.textDefault,
  },
};

function duration(createdAt, exitedAt) {
  const start = new Date(createdAt).getTime();
  const end = exitedAt ? new Date(exitedAt).getTime() : Date.now();
  const secs = Math.round((end - start) / 1000);
  if (secs < 60) return `${secs}s`;
  if (secs < 3600) return `${Math.floor(secs / 60)}m ${secs % 60}s`;
  return `${Math.floor(secs / 3600)}h ${Math.floor((secs % 3600) / 60)}m`;
}

function avgDuration(terminals) {
  if (terminals.length === 0) return "N/A";
  const total = terminals.reduce((acc, t) => {
    const start = new Date(t.created_at).getTime();
    const end = t.exited_at ? new Date(t.exited_at).getTime() : Date.now();
    return acc + (end - start);
  }, 0);
  const avg = Math.round(total / terminals.length / 1000);
  if (avg < 60) return `${avg}s`;
  if (avg < 3600) return `${Math.floor(avg / 60)}m ${avg % 60}s`;
  return `${Math.floor(avg / 3600)}h ${Math.floor((avg % 3600) / 60)}m`;
}

export default function AnalyticsView() {
  const [terminals, setTerminals] = useState([]);
  const [error, setError] = useState(null); // U1 — état d'erreur inline

  const load = useCallback(async () => {
    try {
      const data = await invoke("list_terminals");
      setTerminals(data);
      setError(null);
    } catch (e) {
      console.error("list_terminals:", e);
      setError("Erreur chargement analytics : " + e);
    }
  }, []);

  useEffect(() => {
    load();
    let id = setInterval(load, 5000);

    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") {
        clearInterval(id);
        id = null;
      } else {
        load();
        if (!id) id = setInterval(load, 5000);
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [load]);

  const running = terminals.filter((t) => t.status === "running");
  const exited = terminals.filter((t) => t.status === "exited");
  const killed = terminals.filter((t) => t.status === "killed");

  const PIE_COLORS = [COLORS.success, COLORS.warning, COLORS.danger];
  const pieData = [
    { name: "Actifs", value: running.length },
    { name: "Exited", value: exited.length },
    { name: "Killed", value: killed.length },
  ].filter((d) => d.value > 0);

  // eslint-disable-next-line react-hooks/purity -- Date.now() est intentionnel pour calculer la durée des terminaux actifs
  const now = Date.now();
  const barData = terminals.map((t) => {
    const start = new Date(t.created_at).getTime();
    const end = t.exited_at ? new Date(t.exited_at).getTime() : now;
    return { name: t.name?.substring(0, 12) || "?", duree: Math.round((end - start) / 1000) };
  });

  function exportData(format) {
    const data = terminals.map((t) => ({
      id: t.id,
      name: t.name,
      status: t.status,
      command: t.command,
      pid: t.pid,
      created_at: t.created_at,
      exited_at: t.exited_at,
    }));
    let content, mimeType, ext;
    if (format === "json") {
      content = JSON.stringify(data, null, 2);
      mimeType = "application/json";
      ext = "json";
    } else {
      const header = "id,name,status,command,pid,created_at,exited_at";
      const rows = data.map((d) =>
        [d.id, d.name, d.status, d.command, d.pid, d.created_at, d.exited_at].map((v) => `"${v || ""}"`).join(",")
      );
      content = [header, ...rows].join("\n");
      mimeType = "text/csv";
      ext = "csv";
    }
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `analytics.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div style={STYLES.container}>
      <InlineError message={error} />
      <div style={STYLES.toolbar}>
        <span style={STYLES.title}>Analytics</span>
        <button style={STYLES.btn} onClick={load}>
          Actualiser
        </button>
      </div>
      <div style={STYLES.content}>
        <div style={STYLES.grid}>
          <div style={STYLES.card}>
            <span style={{ ...STYLES.cardValue, color: COLORS.success }}>
              {running.length}
            </span>
            <span style={STYLES.cardLabel}>Terminaux actifs</span>
          </div>
          <div style={STYLES.card}>
            <span style={{ ...STYLES.cardValue, color: COLORS.warning }}>
              {exited.length}
            </span>
            <span style={STYLES.cardLabel}>Termines (exited)</span>
          </div>
          <div style={STYLES.card}>
            <span style={{ ...STYLES.cardValue, color: COLORS.danger }}>
              {exited.length + killed.length}
            </span>
            <span style={STYLES.cardLabel}>Arretes (exited + killed)</span>
          </div>
          <div style={STYLES.card}>
            <span style={{ ...STYLES.cardValue, color: COLORS.accentLight }}>
              {terminals.length}
            </span>
            <span style={STYLES.cardLabel}>Total crees</span>
          </div>
          <div style={STYLES.card}>
            <span style={{ ...STYLES.cardValue, color: COLORS.info }}>
              {avgDuration(terminals)}
            </span>
            <span style={STYLES.cardLabel}>Duree moyenne</span>
          </div>
          <div style={STYLES.card}>
            <span style={{ ...STYLES.cardValue, color: COLORS.purple }}>
              {killed.length}
            </span>
            <span style={STYLES.cardLabel}>Tues</span>
          </div>
        </div>

        {/* Charts */}
        <div style={STYLES.chartsRow}>
          <div style={STYLES.chartCard} data-testid="pie-chart">
            <div style={STYLES.chartTitle}>Repartition par statut</div>
            {pieData.length > 0 ? (
              <ResponsiveContainer width="100%" height={180}>
                <PieChart>
                  <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={60} label>
                    {pieData.map((_, i) => (
                      <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div style={{ textAlign: "center", color: COLORS.textDisabled, padding: "40px" }}>Aucune donnee</div>
            )}
          </div>
          <div style={STYLES.chartCard} data-testid="bar-chart">
            <div style={STYLES.chartTitle}>Duree de vie (secondes)</div>
            {barData.length > 0 ? (
              <ResponsiveContainer width="100%" height={180}>
                <BarChart data={barData}>
                  <XAxis dataKey="name" tick={{ fill: COLORS.textSubtle, fontSize: 10 }} />
                  <YAxis tick={{ fill: COLORS.textSubtle, fontSize: 10 }} />
                  <Tooltip />
                  <Bar dataKey="duree" fill={COLORS.accentLight} radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div style={{ textAlign: "center", color: COLORS.textDisabled, padding: "40px" }}>Aucune donnee</div>
            )}
          </div>
        </div>

        {/* Export */}
        <div style={STYLES.exportRow}>
          <button style={STYLES.exportBtn} onClick={() => exportData("csv")} data-testid="export-csv">
            Export CSV
          </button>
          <button style={STYLES.exportBtn} onClick={() => exportData("json")} data-testid="export-json">
            Export JSON
          </button>
        </div>

        <table style={STYLES.table}>
          <thead>
            <tr>
              <th style={STYLES.th}>Nom</th>
              <th style={STYLES.th}>Statut</th>
              <th style={STYLES.th}>Duree</th>
              <th style={STYLES.th}>Commande</th>
              <th style={STYLES.th}>PID</th>
            </tr>
          </thead>
          <tbody>
            {terminals.map((t) => (
              <tr key={t.id}>
                <td style={STYLES.td}>{t.name}</td>
                <td
                  style={{
                    ...STYLES.td,
                    color:
                      t.status === "running"
                        ? COLORS.success
                        : t.status === "killed"
                        ? COLORS.danger
                        : COLORS.warning,
                  }}
                >
                  {t.status}
                </td>
                <td style={STYLES.td}>{duration(t.created_at, t.exited_at)}</td>
                <td style={{ ...STYLES.td, color: COLORS.textSubtle }}>{t.command}</td>
                <td style={{ ...STYLES.td, color: COLORS.textDisabled }}>{t.pid || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

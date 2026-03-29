import { useState, useEffect, useCallback, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isTauri } from "@tauri-apps/api/core";
import { COLORS, TYPOGRAPHY, BORDERS } from "../tokens";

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
  select: {
    background: COLORS.bgInput,
    border: `${BORDERS.widthDefault} solid ${COLORS.borderActive}`,
    color: COLORS.textDefault,
    padding: "3px 6px",
    borderRadius: "3px",
    fontSize: TYPOGRAPHY.sizeBase,
    fontFamily: TYPOGRAPHY.fontMono,
  },
  input: {
    background: COLORS.bgInput,
    border: `${BORDERS.widthDefault} solid ${COLORS.borderActive}`,
    color: COLORS.textDefault,
    padding: "3px 6px",
    borderRadius: "3px",
    fontSize: TYPOGRAPHY.sizeBase,
    fontFamily: TYPOGRAPHY.fontMono,
    flex: 1,
  },
  btn: {
    background: COLORS.accent,
    border: "none",
    color: "white",
    padding: "3px 10px",
    borderRadius: "3px",
    fontSize: TYPOGRAPHY.sizeBase,
    cursor: "pointer",
  },
  messages: {
    flex: 1,
    overflow: "auto",
    padding: "8px",
  },
  message: {
    padding: "6px 8px",
    marginBottom: "4px",
    borderRadius: "4px",
    borderLeft: "3px solid",
  },
  sent: { borderLeftColor: COLORS.accent, background: COLORS.bgSent },
  received: { borderLeftColor: COLORS.success, background: COLORS.bgReceived },
  broadcast: { borderLeftColor: COLORS.warning, background: COLORS.bgBroadcast },
  meta: { color: COLORS.textSubtle, fontSize: TYPOGRAPHY.sizeSm, marginBottom: "2px" },
  content: { color: COLORS.textDefault },
  unread: {
    display: "inline-block",
    background: COLORS.dangerDark,
    color: "white",
    borderRadius: "50%",
    width: "16px",
    height: "16px",
    fontSize: "10px",
    textAlign: "center",
    lineHeight: "16px",
    marginLeft: "4px",
  },
  sendBar: {
    display: "flex",
    gap: "8px",
    padding: "8px 12px",
    borderTop: `${BORDERS.widthDefault} solid ${COLORS.borderDefault}`,
    alignItems: "center",
    flexWrap: "wrap",
  },
  selectorRow: {
    display: "flex",
    gap: "8px",
    padding: "6px 12px",
    borderBottom: `${BORDERS.widthDefault} solid ${COLORS.borderDefault}`,
    alignItems: "center",
    background: COLORS.bgPanelDark,
  },
  label: { color: COLORS.accentLight, fontSize: TYPOGRAPHY.sizeSm, minWidth: "50px" },
  emptyHint: { color: COLORS.textDisabled, padding: "16px" },
};

export default function MessagesPanel() {
  const [terminals, setTerminals] = useState([]);
  const [selectedTerminalId, setSelectedTerminalId] = useState("");
  const [messages, setMessages] = useState([]);
  const [content, setContent] = useState("");
  const [toId, setToId] = useState("");
  const bottomRef = useRef(null);
  const messagesRef = useRef(null);

  const loadTerminals = useCallback(async () => {
    try {
      const data = await invoke("list_terminals");
      setTerminals(data);
    } catch (e) {
      console.error("list_terminals:", e);
    }
  }, []);

  const load = useCallback(async () => {
    if (!selectedTerminalId) return;
    try {
      const data = await invoke("get_messages", { terminalId: selectedTerminalId });
      setMessages(data);
    } catch (e) {
      console.error("get_messages:", e);
    }
  }, [selectedTerminalId]);

  // Charger les terminaux au montage
  useEffect(() => {
    loadTerminals(); // eslint-disable-line react-hooks/set-state-in-effect -- chargement initial au montage
  }, [loadTerminals]);

  // Charger les messages quand le terminal sélectionné change
  useEffect(() => {
    load(); // eslint-disable-line react-hooks/set-state-in-effect -- rechargement quand le terminal sélectionné change
  }, [load]);

  // Listener sur les messages entrants
  useEffect(() => {
    if (!isTauri()) return;
    let unlisten;
    let cancelled = false;
    listen("terminal:message", () => {
      load();
    }).then((u) => {
      if (cancelled) u();
      else unlisten = u;
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [load]);

  useEffect(() => {
    const container = messagesRef.current;
    if (!container) return;
    const isNearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 40;
    if (isNearBottom) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages]);

  async function handleSend() {
    if (!content.trim() || !selectedTerminalId) return;
    try {
      if (toId) {
        await invoke("send_message", {
          fromTerminalId: selectedTerminalId,
          toTerminalId: toId,
          content: content.trim(),
        });
      } else {
        await invoke("broadcast_message", {
          fromTerminalId: selectedTerminalId,
          content: content.trim(),
        });
      }
      setContent("");
      await load();
    } catch (e) {
      console.error("send_message:", e);
    }
  }

  async function handleMarkRead(msgId) {
    try {
      await invoke("mark_message_read", { messageId: msgId });
      await load();
    } catch (e) {
      console.error("mark_message_read:", e);
    }
  }

  const unreadCount = messages.filter(
    (m) => !m.read && m.from_terminal !== selectedTerminalId
  ).length;

  function getStyle(msg) {
    if (msg.from_terminal === selectedTerminalId) return STYLES.sent;
    if (msg.to_terminal === null) return STYLES.broadcast;
    return STYLES.received;
  }

  function terminalLabel(t) {
    const statusHint = t.status !== "running" ? ` [${t.status}]` : "";
    return `${t.name} (${t.id.slice(0, 8)}…)${statusHint}`;
  }

  return (
    <div style={STYLES.container}>
      <div style={STYLES.toolbar}>
        <span style={STYLES.title}>
          Messages
          {unreadCount > 0 && <span style={STYLES.unread}>{unreadCount}</span>}
        </span>
        <button style={STYLES.btn} onClick={loadTerminals}>
          Actualiser
        </button>
      </div>

      {/* Sélecteur d'identité (terminal courant) */}
      <div style={STYLES.selectorRow}>
        <span style={STYLES.label}>Identite</span>
        <select
          style={STYLES.select}
          value={selectedTerminalId}
          onChange={(e) => setSelectedTerminalId(e.target.value)}
          aria-label="Identité"
        >
          <option value="">-- Choisir un terminal --</option>
          {terminals.map((t) => (
            <option key={t.id} value={t.id}>
              {terminalLabel(t)}
            </option>
          ))}
        </select>
        {terminals.length === 0 && (
          <span style={{ color: COLORS.textDisabled, fontSize: TYPOGRAPHY.sizeSm }}>Aucun terminal actif</span>
        )}
      </div>

      <div ref={messagesRef} style={STYLES.messages}>
        {!selectedTerminalId && (
          <div style={STYLES.emptyHint}>
            Selectionnez un terminal pour voir ses messages.
          </div>
        )}
        {selectedTerminalId && messages.length === 0 && (
          <div style={STYLES.emptyHint}>Aucun message.</div>
        )}
        {messages.map((msg) => (
          <div
            key={msg.id}
            style={{ ...STYLES.message, ...getStyle(msg) }}
            tabIndex={0}
            role="button"
            onClick={() =>
              !msg.read &&
              msg.from_terminal !== selectedTerminalId &&
              handleMarkRead(msg.id)
            }
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && !msg.read && msg.from_terminal !== selectedTerminalId) {
                e.preventDefault();
                handleMarkRead(msg.id);
              }
            }}
          >
            <div style={STYLES.meta}>
              De: {msg.from_terminal?.slice(0, 8)}
              {msg.to_terminal
                ? ` → ${msg.to_terminal.slice(0, 8)}`
                : " (broadcast)"}
              {" · "}
              {new Date(msg.sent_at).toLocaleTimeString()}
              {!msg.read && msg.from_terminal !== selectedTerminalId && (
                <span style={{ color: COLORS.warning, marginLeft: "8px" }}>
                  • non lu
                </span>
              )}
            </div>
            <div style={STYLES.content}>{msg.content}</div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <div style={STYLES.sendBar}>
        {/* Sélecteur de destinataire */}
        <select
          style={{ ...STYLES.select, minWidth: "160px" }}
          value={toId}
          onChange={(e) => setToId(e.target.value)}
          disabled={!selectedTerminalId}
          aria-label="Destinataire"
        >
          <option value="">Broadcast (tous)</option>
          {terminals
            .filter((t) => t.id !== selectedTerminalId)
            .map((t) => (
              <option key={t.id} value={t.id}>
                {terminalLabel(t)}
              </option>
            ))}
        </select>
        <input
          style={STYLES.input}
          placeholder="Message…"
          aria-label="Message"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleSend()}
          disabled={!selectedTerminalId}
        />
        <button
          style={STYLES.btn}
          onClick={handleSend}
          disabled={!selectedTerminalId}
          data-testid="btn-message-send"
        >
          Envoyer
        </button>
      </div>
    </div>
  );
}

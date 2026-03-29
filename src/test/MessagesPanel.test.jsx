import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent, act } from "@testing-library/react";
import MessagesPanel from "../components/MessagesPanel.jsx";
import { mockInvoke } from "./setup.js";

const TERMINAL_A = { id: "term-aaa-0001-0000-0000-000000000001", name: "Agent A", status: "running" };
const TERMINAL_B = { id: "term-bbb-0002-0000-0000-000000000002", name: "Agent B", status: "running" };

const MESSAGES = [
  { id: "msg-1", from_terminal: TERMINAL_A.id, to_terminal: TERMINAL_B.id, content: "Bonjour B", read: true, sent_at: new Date().toISOString() },
  { id: "msg-2", from_terminal: TERMINAL_B.id, to_terminal: TERMINAL_A.id, content: "Salut A", read: false, sent_at: new Date().toISOString() },
  { id: "msg-3", from_terminal: null, to_terminal: null, content: "Broadcast", read: false, sent_at: new Date().toISOString() },
];

beforeEach(() => {
  // Configurer le mock pour retourner des données réelles
  mockInvoke.mockImplementation(async (cmd, args) => {
    switch (cmd) {
      case "list_terminals":
        return [TERMINAL_A, TERMINAL_B];
      case "get_messages":
        return args?.terminalId === TERMINAL_A.id ? MESSAGES : [];
      case "mark_message_read":
        return true;
      default:
        return null;
    }
  });
});

describe("MessagesPanel", () => {
  it("affiche les terminaux dans le sélecteur d'identité", async () => {
    render(<MessagesPanel />);
    await waitFor(() => {
      // Les options du select contiennent le label du terminal
      const options = screen.getAllByRole("option");
      const texts = options.map((o) => o.textContent);
      expect(texts.some((t) => t.includes("Agent A"))).toBe(true);
      expect(texts.some((t) => t.includes("Agent B"))).toBe(true);
    });
  });

  it("affiche les messages après sélection d'un terminal", async () => {
    render(<MessagesPanel />);
    // Attendre que les options de terminal soient chargées
    await waitFor(() => {
      const options = screen.getAllByRole("option");
      expect(options.some((o) => o.textContent.includes("Agent A"))).toBe(true);
    });

    // Sélectionner le premier select (identité)
    const identitySelect = screen.getAllByRole("combobox")[0];
    await act(async () => {
      fireEvent.change(identitySelect, { target: { value: TERMINAL_A.id } });
    });

    await waitFor(() => {
      expect(screen.getByText("Bonjour B")).toBeInTheDocument();
      expect(screen.getByText("Salut A")).toBeInTheDocument();
    });
  });

  it("appelle mark_message_read au clic sur un message non lu", async () => {
    render(<MessagesPanel />);
    await waitFor(() => {
      const options = screen.getAllByRole("option");
      expect(options.some((o) => o.textContent.includes("Agent A"))).toBe(true);
    });

    const identitySelect = screen.getAllByRole("combobox")[0];
    await act(async () => {
      fireEvent.change(identitySelect, { target: { value: TERMINAL_A.id } });
    });

    await waitFor(() => screen.getByText("Salut A"));

    // Trouver le message non lu de B vers A et cliquer dessus
    const msgB = screen.getByText("Salut A").closest("[role='button']");
    await act(async () => {
      fireEvent.click(msgB);
    });

    expect(mockInvoke).toHaveBeenCalledWith("mark_message_read", { messageId: "msg-2" });
  });

  it("appelle send_message quand on envoie un message cible", async () => {
    render(<MessagesPanel />);
    await waitFor(() => {
      const options = screen.getAllByRole("option");
      expect(options.some((o) => o.textContent.includes("Agent A"))).toBe(true);
    });

    const identitySelect = screen.getAllByRole("combobox")[0];
    await act(async () => {
      fireEvent.change(identitySelect, { target: { value: TERMINAL_A.id } });
    });

    // Selectionner un destinataire
    const destSelect = screen.getAllByRole("combobox")[1];
    await act(async () => {
      fireEvent.change(destSelect, { target: { value: TERMINAL_B.id } });
    });

    // Taper un message et l'envoyer
    const input = screen.getByPlaceholderText("Message…");
    await act(async () => {
      fireEvent.change(input, { target: { value: "Hello B" } });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Envoyer/i }));
    });

    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith("send_message", expect.objectContaining({
        fromTerminalId: TERMINAL_A.id,
        toTerminalId: TERMINAL_B.id,
        content: "Hello B",
      }))
    );
  });

  it("appelle broadcast_message quand le destinataire est vide", async () => {
    render(<MessagesPanel />);
    await waitFor(() => {
      const options = screen.getAllByRole("option");
      expect(options.some((o) => o.textContent.includes("Agent A"))).toBe(true);
    });

    const identitySelect = screen.getAllByRole("combobox")[0];
    await act(async () => {
      fireEvent.change(identitySelect, { target: { value: TERMINAL_A.id } });
    });

    // Laisser le destinataire sur "Broadcast (tous)" (valeur "")
    const input = screen.getByPlaceholderText("Message…");
    await act(async () => {
      fireEvent.change(input, { target: { value: "Broadcast msg" } });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Envoyer/i }));
    });

    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith("broadcast_message", expect.objectContaining({
        fromTerminalId: TERMINAL_A.id,
        content: "Broadcast msg",
      }))
    );
  });
});

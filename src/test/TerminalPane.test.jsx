// Tests unitaires — TerminalPane : isWaitingForInput, WAITING_PATTERNS, rename, kill, spawn
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { isWaitingForInput, WAITING_PATTERNS } from "../utils/waitingPatterns";
import TerminalPane from "../components/TerminalPane";
import { TerminalBusProvider } from "../hooks/useTerminalBus.jsx";
import { mockInvoke, emitMockEvent } from "./setup";

function renderPane(props = {}) {
  const defaults = {
    reactKey: "test-key-1",
    name: "Test Terminal",
    directory: "C:\\",
    command: null,
    onRemove: vi.fn(),
  };
  return render(
    <TerminalBusProvider onConflict={() => {}}>
      <TerminalPane {...defaults} {...props} />
    </TerminalBusProvider>
  );
}

describe("isWaitingForInput — détection des patterns d'attente", () => {
  it("détecte une ligne finissant par '?'", () => {
    expect(isWaitingForInput("Voulez-vous continuer ? ")).toBe(true);
  });

  it("détecte [y/n] insensible à la casse", () => {
    expect(isWaitingForInput("Continuer [y/n]")).toBe(true);
    expect(isWaitingForInput("Continuer [Y/N]")).toBe(true);
  });

  it("détecte [Y/n] (casse exacte)", () => {
    expect(isWaitingForInput("Overwrite? [Y/n]")).toBe(true);
  });

  it("détecte [y/N] (casse exacte)", () => {
    expect(isWaitingForInput("Delete? [y/N]")).toBe(true);
  });

  it("détecte (y/n) insensible à la casse", () => {
    expect(isWaitingForInput("Confirm (y/n)")).toBe(true);
    expect(isWaitingForInput("Confirm (Y/N)")).toBe(true);
  });

  it("détecte (yes/no) insensible à la casse", () => {
    expect(isWaitingForInput("Continue (yes/no)")).toBe(true);
    expect(isWaitingForInput("Continue (YES/NO)")).toBe(true);
  });

  it("détecte [yes/no] insensible à la casse", () => {
    expect(isWaitingForInput("Proceed [yes/no]")).toBe(true);
  });

  it("détecte un prompt '>' seul en début de ligne", () => {
    expect(isWaitingForInput("> ")).toBe(true);
    expect(isWaitingForInput(">")).toBe(true);
    // Ne doit PAS matcher les chemins Windows ou HTML
    expect(isWaitingForInput("C:\\Users>")).toBe(false);
    expect(isWaitingForInput("Enter command > ")).toBe(false);
  });

  it("détecte 'press enter' insensible à la casse", () => {
    expect(isWaitingForInput("Press Enter to continue")).toBe(true);
    expect(isWaitingForInput("PRESS ENTER")).toBe(true);
  });

  it("détecte 'continue?' insensible à la casse", () => {
    expect(isWaitingForInput("Do you want to continue?")).toBe(true);
  });

  it("retourne false pour une sortie normale", () => {
    expect(isWaitingForInput("Compilation réussie")).toBe(false);
    expect(isWaitingForInput("npm install")).toBe(false);
    expect(isWaitingForInput("")).toBe(false);
  });

  it("WAITING_PATTERNS contient exactement 10 patterns", () => {
    expect(WAITING_PATTERNS).toHaveLength(10);
  });
});

// ---------------------------------------------------------------------------
// Tests composant TerminalPane
// ---------------------------------------------------------------------------

describe("TerminalPane — spawn avec props terminal", () => {
  it("appelle spawn_terminal avec le nom fourni en prop", async () => {
    renderPane({ name: "MonTerminal", directory: "C:\\Projects" });
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("spawn_terminal", expect.objectContaining({
        opts: expect.objectContaining({ name: "MonTerminal", directory: "C:\\Projects" }),
      }));
    });
  });

  it("affiche le nom du terminal dans l'en-tête", () => {
    renderPane({ name: "TerminalVisible" });
    expect(screen.getByText("TerminalVisible")).toBeInTheDocument();
  });

  it("affiche le statut 'spawning' initialement puis 'running' après spawn", async () => {
    renderPane();
    // Statut initial
    expect(screen.getByText("spawning")).toBeInTheDocument();
    // Après spawn réussi
    await waitFor(() => {
      expect(screen.getByText("running")).toBeInTheDocument();
    });
  });
});

describe("TerminalPane — flow de renommage", () => {
  it("double-clic sur le nom active le champ d'édition", async () => {
    const user = userEvent.setup();
    renderPane({ name: "Original" });

    // Attendre que le terminal soit actif (pas exited)
    await waitFor(() => expect(screen.getByText("running")).toBeInTheDocument());

    const nameSpan = screen.getByText("Original");
    await user.dblClick(nameSpan);

    // Un input d'édition doit apparaître
    const input = screen.getByDisplayValue("Original");
    expect(input).toBeInTheDocument();
  });

  it("Enter valide le renommage et appelle rename_terminal", async () => {
    const user = userEvent.setup();
    renderPane({ name: "Avant" });

    await waitFor(() => expect(screen.getByText("running")).toBeInTheDocument());

    await user.dblClick(screen.getByText("Avant"));
    const input = screen.getByDisplayValue("Avant");
    await user.clear(input);
    await user.type(input, "Apres");
    await user.keyboard("{Enter}");

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("rename_terminal", expect.objectContaining({
        newName: "Apres",
      }));
    });
  });

  it("Escape annule le renommage sans appeler rename_terminal", async () => {
    const user = userEvent.setup();
    renderPane({ name: "Stable" });

    await waitFor(() => expect(screen.getByText("running")).toBeInTheDocument());

    await user.dblClick(screen.getByText("Stable"));
    const input = screen.getByDisplayValue("Stable");
    await user.clear(input);
    await user.type(input, "Modifie");
    await user.keyboard("{Escape}");

    // Le nom original doit être restauré, rename_terminal non appelé
    await waitFor(() => {
      expect(screen.getByText("Stable")).toBeInTheDocument();
    });
    const renameCalls = mockInvoke.mock.calls.filter((c) => c[0] === "rename_terminal");
    expect(renameCalls).toHaveLength(0);
  });
});

describe("TerminalPane — bouton kill", () => {
  it("affiche le bouton kill", () => {
    renderPane();
    expect(screen.getByRole("button", { name: /kill/i })).toBeInTheDocument();
  });

  it("appelle kill_terminal et onRemove quand confirmé", async () => {
    const user = userEvent.setup();
    const onRemove = vi.fn();
    renderPane({ onRemove });

    await waitFor(() => expect(screen.getByText("running")).toBeInTheDocument());

    window.confirm.mockReturnValue(true);
    await user.click(screen.getByRole("button", { name: /kill/i }));

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("kill_terminal", expect.any(Object));
    });
    expect(onRemove).toHaveBeenCalledWith("test-key-1");
  });

  it("n'appelle pas kill_terminal si l'utilisateur annule la confirmation", async () => {
    const user = userEvent.setup();
    const onRemove = vi.fn();
    renderPane({ onRemove });

    await waitFor(() => expect(screen.getByText("running")).toBeInTheDocument());

    window.confirm.mockReturnValue(false);
    await user.click(screen.getByRole("button", { name: /kill/i }));

    const killCalls = mockInvoke.mock.calls.filter((c) => c[0] === "kill_terminal");
    expect(killCalls).toHaveLength(0);
    expect(onRemove).not.toHaveBeenCalled();
  });
});

describe("TerminalPane — événements PTY via emitMockEvent", () => {
  it("passe à l'état 'exited' quand terminal:exited est reçu", async () => {
    renderPane();

    // Attendre le spawn pour obtenir l'ID
    await waitFor(() => expect(mockInvoke).toHaveBeenCalledWith("spawn_terminal", expect.any(Object)));

    const spawnCall = mockInvoke.mock.calls.find((c) => c[0] === "spawn_terminal");
    expect(spawnCall).toBeDefined();
    // L'ID est attribué par le mock (test-terminal-N)
    const terminalId = "test-terminal-1";

    emitMockEvent("terminal:exited", { terminal_id: terminalId });

    await waitFor(() => {
      expect(screen.getByText("exited")).toBeInTheDocument();
    });
  });
});

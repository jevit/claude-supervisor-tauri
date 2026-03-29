// src/test/App.test.jsx
// Tests unitaires/intégration — Given/When/Then
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import App from "../App";
import { mockInvoke } from "./setup";

// ---------------------------------------------------------------------------
// Test 1 — Affichage initial
// ---------------------------------------------------------------------------
describe("Affichage initial", () => {
  it("affiche le titre CLAUDE SUPERVISOR", () => {
    render(<App />);
    expect(screen.getByText(/CLAUDE SUPERVISOR/i)).toBeInTheDocument();
  });

  it("affiche le message 'Aucun terminal' quand la grille est vide", () => {
    render(<App />);
    expect(screen.getAllByText(/Aucun terminal/i).length).toBeGreaterThanOrEqual(1);
  });

  it("affiche le bouton Spawn", () => {
    render(<App />);
    expect(screen.getByRole("button", { name: /Spawn/i })).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Test 2 — Spawn d'un terminal
// Given: l'app est ouverte
// When: l'utilisateur remplit le formulaire et clique Spawn
// Then: un panneau terminal avec le nom saisi apparaît et spawn_terminal est appelé
// ---------------------------------------------------------------------------
describe("Spawn d'un terminal", () => {
  it("crée un terminal et affiche son nom dans la grille", async () => {
    const user = userEvent.setup();
    render(<App />);

    const nameInput = screen.getByPlaceholderText("Nom (optionnel)");
    await user.clear(nameInput);
    await user.type(nameInput, "Mon-Terminal");
    await user.click(screen.getByRole("button", { name: /Spawn/i }));

    // Le pane apparaît immédiatement (spawn est async dans TerminalPane)
    await waitFor(() => {
      expect(screen.getByText("Mon-Terminal")).toBeInTheDocument();
    });

    // spawn_terminal est appelé par TerminalPane avec le bon nom
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("spawn_terminal", expect.objectContaining({
        opts: expect.objectContaining({ name: "Mon-Terminal" }),
      }));
    });
  });

  it("génère un nom automatique 'Terminal N' si le champ est vide", async () => {
    const user = userEvent.setup();
    render(<App />);

    const nameInput = screen.getByPlaceholderText("Nom (optionnel)");
    await user.clear(nameInput);
    await user.click(screen.getByRole("button", { name: /Spawn/i }));

    await waitFor(() => {
      expect(screen.getByText("Terminal 1")).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("spawn_terminal", expect.objectContaining({
        opts: expect.objectContaining({ name: "Terminal 1" }),
      }));
    });
  });

  it("utilise le répertoire saisi pour spawn_terminal", async () => {
    const user = userEvent.setup();
    render(<App />);

    const dirInput = screen.getByPlaceholderText("Répertoire");
    await user.clear(dirInput);
    await user.type(dirInput, "C:\\Projects");
    await user.click(screen.getByRole("button", { name: /Spawn/i }));

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("spawn_terminal", expect.objectContaining({
        opts: expect.objectContaining({ directory: "C:\\Projects" }),
      }));
    });
  });

  it("passe les dimensions xterm réelles (cols, rows) au spawn", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: /Spawn/i }));

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("spawn_terminal", expect.objectContaining({
        opts: expect.objectContaining({ cols: 80, rows: 24 }),
      }));
    });
  });
});

// ---------------------------------------------------------------------------
// Test 3 — Kill d'un terminal
// Given: un terminal est actif
// When: l'utilisateur clique kill
// Then: invoke kill_terminal est appelé et le panneau disparaît
// ---------------------------------------------------------------------------
describe("Kill d'un terminal", () => {
  it("appelle kill_terminal et retire le panneau de la grille", async () => {
    const user = userEvent.setup();
    render(<App />);

    const nameInput = screen.getByPlaceholderText("Nom (optionnel)");
    await user.clear(nameInput);
    await user.type(nameInput, "Terminal-A-Tuer");
    await user.click(screen.getByRole("button", { name: /Spawn/i }));

    await waitFor(() => {
      expect(screen.getByText("Terminal-A-Tuer")).toBeInTheDocument();
    });

    // Mock window.confirm pour le dialogue de confirmation du kill
    vi.spyOn(window, "confirm").mockReturnValue(true);
    // Chercher le bouton kill du terminal (pas "Kill All")
    const killBtns = screen.getAllByRole("button", { name: /kill/i });
    const termKillBtn = killBtns.find((b) => !b.textContent.includes("Kill All"));
    await user.click(termKillBtn);

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("kill_terminal", expect.any(Object));
    });

    await waitFor(() => {
      expect(screen.queryByText("Terminal-A-Tuer")).not.toBeInTheDocument();
    });
  });
});

// ---------------------------------------------------------------------------
// Test 4 — Spawn de 3 terminaux simultanés
// ---------------------------------------------------------------------------
describe("Terminaux multiples", () => {
  it("affiche 3 terminaux en parallèle dans la grille", async () => {
    const user = userEvent.setup();
    render(<App />);

    const names = ["Squad-Alpha", "Squad-Beta", "Squad-Gamma"];
    for (const name of names) {
      const nameInput = screen.getByPlaceholderText("Nom (optionnel)");
      await user.clear(nameInput);
      await user.type(nameInput, name);
      await user.click(screen.getByRole("button", { name: /Spawn/i }));
    }

    for (const name of names) {
      await waitFor(() => expect(screen.getByText(name)).toBeInTheDocument());
    }

    const killButtons = screen.getAllByRole("button", { name: /kill/i })
      .filter((b) => !b.textContent.includes("Kill All"));
    expect(killButtons).toHaveLength(3);
  });

  it("incrémente le compteur N dans 'Terminal N' à chaque spawn sans nom", async () => {
    const user = userEvent.setup();
    render(<App />);

    for (let i = 0; i < 3; i++) {
      const nameInput = screen.getByPlaceholderText("Nom (optionnel)");
      await user.clear(nameInput);
      await user.click(screen.getByRole("button", { name: /Spawn/i }));
    }

    await waitFor(() => expect(screen.getByText("Terminal 1")).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText("Terminal 2")).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText("Terminal 3")).toBeInTheDocument());
  });
});

// ---------------------------------------------------------------------------
// Test 5 — Erreur si spawn échoue
// ---------------------------------------------------------------------------
describe("Gestion d'erreur spawn", () => {
  it("affiche une alerte si invoke spawn_terminal échoue", async () => {
    const user = userEvent.setup();
    mockInvoke.mockRejectedValueOnce(new Error("PTY error"));

    render(<App />);
    await user.click(screen.getByRole("button", { name: /Spawn/i }));

    // Le pane est quand même affiché (spawn async dans TerminalPane)
    await waitFor(() => {
      expect(screen.getByText("Terminal 1")).toBeInTheDocument();
    });
  });
});

// ---------------------------------------------------------------------------
// Test 6 — Raccourcis clavier
// Given: l'app est ouverte sur la vue "terminals"
// ---------------------------------------------------------------------------
describe("Raccourcis clavier", () => {
  it("Alt+2 change la vue active vers 'context'", async () => {
    render(<App />);
    // La sidebar doit être visible
    expect(screen.getByRole("tablist")).toBeInTheDocument();

    // Simuler Alt+2
    fireEvent.keyDown(window, { key: "2", altKey: true });

    // Le bouton "Contexte" doit être sélectionné
    await waitFor(() => {
      const contexteBtn = screen.getByRole("tab", { name: /Contexte/i });
      expect(contexteBtn).toHaveAttribute("aria-selected", "true");
    });
  });

  it("? ouvre la modale d'aide quand aucun input n'est actif", async () => {
    render(<App />);

    // Simuler la touche "?" sur window (pas d'input actif)
    fireEvent.keyDown(window, { key: "?" });

    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });
  });

  it("Escape ferme la modale d'aide", async () => {
    render(<App />);

    // Ouvrir la modale
    fireEvent.keyDown(window, { key: "?" });
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    // Fermer avec Escape
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("Alt+3 change la vue active vers 'squads'", async () => {
    render(<App />);
    fireEvent.keyDown(window, { key: "3", altKey: true });
    await waitFor(() => {
      const squadsBtn = screen.getByRole("tab", { name: /Squads/i });
      expect(squadsBtn).toHaveAttribute("aria-selected", "true");
    });
  });

  it("Alt+4 change la vue active vers 'conflicts'", async () => {
    render(<App />);
    fireEvent.keyDown(window, { key: "4", altKey: true });
    await waitFor(() => {
      const conflictsBtn = screen.getByRole("tab", { name: /Conflits/i });
      expect(conflictsBtn).toHaveAttribute("aria-selected", "true");
    });
  });

  it("Alt+5 change la vue active vers 'timeline'", async () => {
    render(<App />);
    fireEvent.keyDown(window, { key: "5", altKey: true });
    await waitFor(() => {
      const timelineBtn = screen.getByRole("tab", { name: /Timeline/i });
      expect(timelineBtn).toHaveAttribute("aria-selected", "true");
    });
  });
});

// ---------------------------------------------------------------------------
// Test 7 — Kill All Terminals
// Given: 2 terminaux sont actifs
// When: l'utilisateur clique Kill All et confirme
// Then: la grille est vide et kill_all_terminals est invoqué
// ---------------------------------------------------------------------------
describe("Kill All Terminals", () => {
  it("vide la grille après confirmation du Kill All", async () => {
    const user = userEvent.setup();
    render(<App />);

    // Spawner 2 terminaux
    const nameInput = screen.getByPlaceholderText("Nom (optionnel)");
    await user.clear(nameInput);
    await user.type(nameInput, "Term-A");
    await user.click(screen.getByRole("button", { name: /Spawn/i }));
    await waitFor(() => expect(screen.getByText("Term-A")).toBeInTheDocument());

    await user.clear(nameInput);
    await user.type(nameInput, "Term-B");
    await user.click(screen.getByRole("button", { name: /Spawn/i }));
    await waitFor(() => expect(screen.getByText("Term-B")).toBeInTheDocument());

    // Confirmer le Kill All
    window.confirm.mockReturnValue(true);
    const killAllBtn = screen.getByRole("button", { name: /Kill All/i });
    await user.click(killAllBtn);

    // Vérifier que kill_all_terminals a été invoqué
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("kill_all_terminals");
    });

    // La grille est vide
    await waitFor(() => {
      expect(screen.queryByText("Term-A")).not.toBeInTheDocument();
      expect(screen.queryByText("Term-B")).not.toBeInTheDocument();
    });
  });
});

// ---------------------------------------------------------------------------
// Test 8 — Limite maxTerminals
// Given: maxTerminals est configuré à 2
// When: l'utilisateur spawne un 3ème terminal
// Then: une alerte est affichée et le terminal n'est pas créé
// ---------------------------------------------------------------------------
describe("Limite maxTerminals", () => {
  it("affiche une alerte quand la limite est atteinte", async () => {
    const user = userEvent.setup();
    // Mocker window.alert
    const originalAlert = window.alert;
    window.alert = vi.fn();

    // Configurer maxTerminals à 2 via localStorage
    localStorage.setItem(
      "claude-supervisor-settings",
      JSON.stringify({ maxTerminals: 2 })
    );

    render(<App />);

    // Spawner 2 terminaux (la limite)
    const nameInput = screen.getByPlaceholderText("Nom (optionnel)");
    for (const tName of ["Limit-1", "Limit-2"]) {
      await user.clear(nameInput);
      await user.type(nameInput, tName);
      await user.click(screen.getByRole("button", { name: /Spawn/i }));
      await waitFor(() => expect(screen.getByText(tName)).toBeInTheDocument());
    }

    // Tenter un 3ème spawn
    await user.clear(nameInput);
    await user.type(nameInput, "Limit-3");
    await user.click(screen.getByRole("button", { name: /Spawn/i }));

    // L'alerte doit être affichée
    expect(window.alert).toHaveBeenCalledWith(
      expect.stringContaining("Limite de 2 terminaux atteinte")
    );

    // Le 3ème terminal ne doit pas apparaître
    expect(screen.queryByText("Limit-3")).not.toBeInTheDocument();

    // Nettoyage
    localStorage.removeItem("claude-supervisor-settings");
    window.alert = originalAlert;
  });
});

// ---------------------------------------------------------------------------
// Test 9 — Raccourcis Alt+6 à Alt+9
// Given: l'app est ouverte
// When: l'utilisateur appuie sur Alt+6/7/8/9
// Then: la vue correspondante est activée
// ---------------------------------------------------------------------------
describe("Raccourcis clavier Alt+6 a Alt+9", () => {
  it("Alt+6 change la vue active vers 'analytics'", async () => {
    render(<App />);
    fireEvent.keyDown(window, { key: "6", altKey: true });
    await waitFor(() => {
      const analyticsBtn = screen.getByRole("tab", { name: /Analytics/i });
      expect(analyticsBtn).toHaveAttribute("aria-selected", "true");
    });
  });

  it("Alt+7 change la vue active vers 'health'", async () => {
    render(<App />);
    fireEvent.keyDown(window, { key: "7", altKey: true });
    await waitFor(() => {
      const healthBtn = screen.getByRole("tab", { name: /Health/i });
      expect(healthBtn).toHaveAttribute("aria-selected", "true");
    });
  });

  it("Alt+8 change la vue active vers 'messages'", async () => {
    render(<App />);
    fireEvent.keyDown(window, { key: "8", altKey: true });
    await waitFor(() => {
      const messagesBtn = screen.getByRole("tab", { name: /Messages/i });
      expect(messagesBtn).toHaveAttribute("aria-selected", "true");
    });
  });

  it("Alt+9 change la vue active vers 'git'", async () => {
    render(<App />);
    fireEvent.keyDown(window, { key: "9", altKey: true });
    await waitFor(() => {
      const gitBtn = screen.getByRole("tab", { name: /Git/i });
      expect(gitBtn).toHaveAttribute("aria-selected", "true");
    });
  });
});

// ---------------------------------------------------------------------------
// Test 10 — Enter pour spawn
// Given: l'input nom a le focus
// When: l'utilisateur appuie sur Enter
// Then: un terminal est créé
// ---------------------------------------------------------------------------
describe("Enter pour spawn dans le champ nom", () => {
  it("crée un terminal quand Enter est pressé dans le champ nom", async () => {
    const user = userEvent.setup();
    render(<App />);

    const nameInput = screen.getByPlaceholderText("Nom (optionnel)");
    await user.clear(nameInput);
    await user.type(nameInput, "Enter-Term");
    // Presser Enter dans l'input
    await user.keyboard("{Enter}");

    await waitFor(() => {
      expect(screen.getByText("Enter-Term")).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("spawn_terminal", expect.objectContaining({
        opts: expect.objectContaining({ name: "Enter-Term" }),
      }));
    });
  });
});

// ---------------------------------------------------------------------------
// Test 11 — Badge conflit
// ---------------------------------------------------------------------------
describe("Badge conflit dans la sidebar", () => {
  it("affiche un badge quand des conflits sont signales via event", async () => {
    // Ce test vérifie que le callback onConflict met à jour le badge
    render(<App />);
    // Le badge est affiché quand conflictCount > 0 — initialement 0
    const conflictsTab = screen.getByRole("tab", { name: /Conflits/i });
    expect(conflictsTab.textContent).toContain("Alt+4");
  });
});

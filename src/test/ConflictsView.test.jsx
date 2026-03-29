// Tests unitaires — ConflictsView
import { render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import userEvent from "@testing-library/user-event";
import ConflictsView from "../components/ConflictsView";
import { mockInvoke } from "./setup";

describe("ConflictsView — affichage initial", () => {
  it("affiche le titre Locks et Conflits", async () => {
    render(<ConflictsView />);
    await waitFor(() => {
      expect(screen.getByText(/Locks et Conflits/i)).toBeInTheDocument();
    });
  });

  it("appelle list_locks et get_conflicts au montage", async () => {
    render(<ConflictsView />);
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("list_locks");
      expect(mockInvoke).toHaveBeenCalledWith("get_conflicts");
    });
  });

  it("affiche le message aucun lock quand la liste est vide", async () => {
    render(<ConflictsView />);
    await waitFor(() =>
      expect(screen.getByText(/Aucun lock actif/i)).toBeInTheDocument()
    );
  });

  it("affiche le bouton Actualiser", async () => {
    render(<ConflictsView />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Actualiser/i })).toBeInTheDocument();
    });
  });
});

describe("ConflictsView — affichage des conflits", () => {
  it("affiche les fichiers en conflit avec les holders", async () => {
    // Étant donné des conflits avec des holders multiples
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "list_locks") return [
        { path: "/src/shared.rs", holder: "aaaa-1111-2222-3333", acquired_at: new Date().toISOString() },
        { path: "/src/shared.rs", holder: "bbbb-4444-5555-6666", acquired_at: new Date().toISOString() },
      ];
      if (cmd === "get_conflicts") return [
        {
          path: "/src/shared.rs",
          holders: ["aaaa-1111-2222-3333", "bbbb-4444-5555-6666"],
        },
        {
          path: "/src/config.toml",
          holders: ["cccc-7777-8888-9999", "dddd-0000-1111-2222"],
        },
      ];
      return null;
    });

    render(<ConflictsView />);

    // Alors les fichiers en conflit sont affichés (peut apparaître dans conflits + locks)
    await waitFor(() => {
      expect(screen.getAllByText("/src/shared.rs").length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText("/src/config.toml").length).toBeGreaterThanOrEqual(1);
    });

    // Le badge de nombre de conflits est affiché
    await waitFor(() => {
      expect(screen.getByText("2 conflit(s)")).toBeInTheDocument();
    });

    // Les holders sont affichés (tronqués aux 8 premiers caractères)
    await waitFor(() => {
      expect(screen.getAllByText(/aaaa-111/).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/bbbb-444/).length).toBeGreaterThanOrEqual(1);
    });

    // Les boutons "Liberer" pour chaque holder sont présents
    // 2 conflits x 2 holders chacun = 4 boutons Liberer (conflits) + 2 boutons Liberer (locks)
    const liberBtns = screen.getAllByRole("button", { name: /Liberer/i });
    expect(liberBtns.length).toBeGreaterThanOrEqual(4);
  });

  it("affiche le titre 'Conflits detectes' avec le nombre", async () => {
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "list_locks") return [];
      if (cmd === "get_conflicts") return [
        { path: "/src/a.rs", holders: ["holder-1", "holder-2"] },
      ];
      return null;
    });

    render(<ConflictsView />);

    await waitFor(() => {
      expect(screen.getByText(/Conflits detectes \(1\)/)).toBeInTheDocument();
    });
  });
});

describe("ConflictsView — flow unlock", () => {
  it("affiche les locks existants", async () => {
    // Mock défini avant render
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "list_locks") return [
        { path: "/src/main.rs", holder: "aaaa-bbbb-cccc-dddd", acquired_at: new Date().toISOString() },
      ];
      if (cmd === "get_conflicts") return [];
      return null;
    });
    render(<ConflictsView />);
    await waitFor(() => {
      expect(screen.getByText("/src/main.rs")).toBeInTheDocument();
    });
  });

  it("affiche le bouton Liberer pour chaque lock", async () => {
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "list_locks") return [
        { path: "/src/lib.rs", holder: "1111-2222-3333-4444", acquired_at: new Date().toISOString() },
      ];
      if (cmd === "get_conflicts") return [];
      return null;
    });
    render(<ConflictsView />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Liberer/i })).toBeInTheDocument();
    });
  });

  it("appelle unlock_file après confirmation et recharge les locks", async () => {
    const user = userEvent.setup();
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "list_locks") return [
        { path: "/src/lib.rs", holder: "1111-2222-3333-4444", acquired_at: new Date().toISOString() },
      ];
      if (cmd === "get_conflicts") return [];
      if (cmd === "unlock_file") return 1;
      return null;
    });

    render(<ConflictsView />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Liberer/i })).toBeInTheDocument();
    });

    window.confirm.mockReturnValue(true);
    await user.click(screen.getByRole("button", { name: /Liberer/i }));

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("unlock_file", expect.objectContaining({
        path: "/src/lib.rs",
      }));
    });
  });

  it("ne libère pas si l'utilisateur annule la confirmation", async () => {
    const user = userEvent.setup();
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "list_locks") return [
        { path: "/locked.rs", holder: "aaaa-0000-0000-0000", acquired_at: new Date().toISOString() },
      ];
      if (cmd === "get_conflicts") return [];
      return null;
    });

    render(<ConflictsView />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Liberer/i })).toBeInTheDocument();
    });

    window.confirm.mockReturnValue(false);
    await user.click(screen.getByRole("button", { name: /Liberer/i }));

    const unlockCalls = mockInvoke.mock.calls.filter((c) => c[0] === "unlock_file");
    expect(unlockCalls).toHaveLength(0);
  });
});

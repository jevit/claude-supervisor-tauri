// Tests unitaires — SquadsView
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect } from "vitest";
import SquadsView from "../components/SquadsView";
import { mockInvoke } from "./setup";

describe("SquadsView — affichage initial", () => {
  it("affiche le titre Squads", () => {
    render(<SquadsView />);
    expect(screen.getByText(/Squads — taches paralleles/i)).toBeInTheDocument();
  });

  it("appelle list_squads au montage", async () => {
    render(<SquadsView />);
    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith("list_squads")
    );
  });

  it("affiche le message vide quand aucun squad", async () => {
    render(<SquadsView />);
    await waitFor(() =>
      expect(screen.getByText(/Aucun squad/i)).toBeInTheDocument()
    );
  });
});

describe("SquadsView — creation", () => {
  it("affiche le bouton Creer Squad et + Tache", () => {
    render(<SquadsView />);
    expect(screen.getByRole("button", { name: /Creer Squad/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /\+ Tache/i })).toBeInTheDocument();
  });

  it("appelle create_squad avec le nom saisi", async () => {
    const user = userEvent.setup();
    render(<SquadsView />);

    await user.type(screen.getByPlaceholderText("Nom du squad"), "MonSquad");
    await user.click(screen.getByRole("button", { name: /Creer Squad/i }));

    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith("create_squad", expect.objectContaining({
        name: "MonSquad",
      }))
    );
  });

  it("ajoute une ligne de tache quand on clique + Tache", async () => {
    const user = userEvent.setup();
    render(<SquadsView />);
    // Il y a déjà 1 tâche par défaut
    const before = screen.getAllByPlaceholderText("Tache").length;
    await user.click(screen.getByRole("button", { name: /\+ Tache/i }));
    const after = screen.getAllByPlaceholderText("Tache").length;
    expect(after).toBe(before + 1);
  });
});

describe("SquadsView — affichage et actions sur squads existants", () => {
  it("affiche les squads existants", async () => {
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "list_squads") return [
        { id: "sq-1", name: "Build", tasks: [
          { id: "t-1", name: "compile", command: "cargo build", directory: "C:\\", status: "pending" },
        ], created_at: new Date().toISOString() },
      ];
      return null;
    });
    render(<SquadsView />);
    await waitFor(() => expect(screen.getByText("Build")).toBeInTheDocument());
    expect(screen.getByText("compile")).toBeInTheDocument();
  });

  it("appelle start_squad quand on clique Start", async () => {
    mockInvoke.mockImplementation(async (cmd, _args) => {
      if (cmd === "list_squads") return [
        { id: "sq-2", name: "Deploy", tasks: [], created_at: new Date().toISOString() },
      ];
      if (cmd === "start_squad") return [];
      return null;
    });
    const user = userEvent.setup();
    render(<SquadsView />);
    await waitFor(() => expect(screen.getByText("Deploy")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /Start/i }));
    await waitFor(() => expect(mockInvoke).toHaveBeenCalledWith("start_squad", { id: "sq-2" }));
  });

  it("appelle delete_squad quand on clique Suppr", async () => {
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "list_squads") return [
        { id: "sq-3", name: "OldSquad", tasks: [], created_at: new Date().toISOString() },
      ];
      if (cmd === "delete_squad") return true;
      return null;
    });
    const user = userEvent.setup();
    render(<SquadsView />);
    await waitFor(() => expect(screen.getByText("OldSquad")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /^Suppr$/i }));
    await waitFor(() => expect(mockInvoke).toHaveBeenCalledWith("delete_squad", { id: "sq-3" }));
  });

  it("cancel delete ne supprime pas le squad", async () => {
    window.confirm.mockReturnValueOnce(false);
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "list_squads") return [
        { id: "sq-4", name: "Kept", tasks: [], created_at: new Date().toISOString() },
      ];
      return null;
    });
    const user = userEvent.setup();
    render(<SquadsView />);
    await waitFor(() => expect(screen.getByText("Kept")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /^Suppr$/i }));
    const deleteCalls = mockInvoke.mock.calls.filter(([cmd]) => cmd === "delete_squad");
    expect(deleteCalls.length).toBe(0);
  });
});

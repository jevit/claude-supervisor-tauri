// Tests unitaires — ContextPanel
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect } from "vitest";
import ContextPanel from "../components/ContextPanel";
import { mockInvoke } from "./setup";

describe("ContextPanel — affichage initial", () => {
  it("affiche le titre du panneau", () => {
    render(<ContextPanel />);
    expect(screen.getByText(/Contexte partagé/i)).toBeInTheDocument();
  });

  it("affiche le message vide quand il n'y a pas d'entrees", async () => {
    render(<ContextPanel />);
    await waitFor(() =>
      expect(screen.getByText(/Aucune entrée de contexte/i)).toBeInTheDocument()
    );
  });

  it("appelle context_get_all au montage", async () => {
    render(<ContextPanel />);
    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith("context_get_all")
    );
  });
});

describe("ContextPanel — ajout d'une entree", () => {
  it("affiche les champs Cle, Valeur, Namespace et le bouton Ajouter", () => {
    render(<ContextPanel />);
    expect(screen.getByPlaceholderText("Clé")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Valeur")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Namespace")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ajouter/i })).toBeInTheDocument();
  });

  it("appelle context_set quand on soumet un formulaire valide", async () => {
    const user = userEvent.setup();
    render(<ContextPanel />);

    await user.type(screen.getByPlaceholderText("Clé"), "maClé");
    await user.type(screen.getByPlaceholderText("Valeur"), "maValeur");
    await user.click(screen.getByRole("button", { name: /Ajouter/i }));

    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith("context_set", expect.objectContaining({
        key: "maClé",
        value: "maValeur",
      }))
    );
  });

  it("ne soumet pas si la cle est vide", async () => {
    const user = userEvent.setup();
    mockInvoke.mockClear();
    render(<ContextPanel />);

    await user.click(screen.getByRole("button", { name: /Ajouter/i }));

    const setCalls = mockInvoke.mock.calls.filter(([cmd]) => cmd === "context_set");
    expect(setCalls.length).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Test Q3 — cycle ajout → suppression
// Given: une entrée "foo" → "bar" est présente
// When: l'utilisateur clique Supprimer
// Then: context_delete est appelé avec key "foo" et context_get_all est rappelé
// ---------------------------------------------------------------------------
describe("ContextPanel — suppression d'une entree", () => {
  it("appelle context_delete et recharge les entrees apres suppression", async () => {
    const user = userEvent.setup();

    // Mock context_get_all pour retourner une entrée
    mockInvoke.mockImplementation(async (cmd, _args) => {
      if (cmd === "context_get_all") {
        return [{ key: "foo", value: "bar", namespace: null, updated_at: new Date().toISOString() }];
      }
      if (cmd === "context_delete") return true;
      return null;
    });

    render(<ContextPanel />);

    // Attendre l'affichage de l'entrée
    await waitFor(() => expect(screen.getByText("foo")).toBeInTheDocument());

    // Cliquer sur Suppr (le bouton de suppression dans ContextPanel)
    const deleteBtn = screen.getByRole("button", { name: /Suppr/i });
    await user.click(deleteBtn);

    // context_delete appelé avec key "foo"
    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith("context_delete", expect.objectContaining({ key: "foo" }))
    );

    // context_get_all rappelé après suppression
    const getAllCalls = mockInvoke.mock.calls.filter(([cmd]) => cmd === "context_get_all");
    expect(getAllCalls.length).toBeGreaterThanOrEqual(2);
  });
});

describe("ContextPanel — namespace et historique", () => {
  it("transmet le namespace saisi lors de l'ajout", async () => {
    const user = userEvent.setup();
    render(<ContextPanel />);

    await user.type(screen.getByPlaceholderText("Clé"), "test-key");
    await user.type(screen.getByPlaceholderText("Valeur"), "test-val");
    // Effacer le namespace par défaut et taper un nouveau
    const nsInput = screen.getByPlaceholderText("Namespace");
    await user.clear(nsInput);
    await user.type(nsInput, "my-ns");
    await user.click(screen.getByRole("button", { name: /Ajouter/i }));

    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith("context_set", expect.objectContaining({
        namespace: "my-ns",
      }))
    );
  });

  it("affiche les entrees groupees par namespace", async () => {
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "context_get_all") return [
        { key: "a", value: "1", namespace: "ns1", updated_at: new Date().toISOString(), history: [] },
        { key: "b", value: "2", namespace: "ns2", updated_at: new Date().toISOString(), history: [] },
      ];
      return null;
    });
    render(<ContextPanel />);
    await waitFor(() => {
      expect(screen.getByText("ns1")).toBeInTheDocument();
      expect(screen.getByText("ns2")).toBeInTheDocument();
    });
  });
});

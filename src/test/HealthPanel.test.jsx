// Tests unitaires — HealthPanel
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect } from "vitest";
import HealthPanel from "../components/HealthPanel";
import { mockInvoke } from "./setup";

describe("HealthPanel — affichage initial", () => {
  it("affiche le titre Health Checks", () => {
    render(<HealthPanel />);
    expect(screen.getByText(/Health Checks/i)).toBeInTheDocument();
  });

  it("appelle list_health_checks au montage", async () => {
    render(<HealthPanel />);
    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith("list_health_checks")
    );
  });

  it("affiche le message vide quand aucun check", async () => {
    render(<HealthPanel />);
    await waitFor(() =>
      expect(screen.getByText(/Aucun health check/i)).toBeInTheDocument()
    );
  });
});

describe("HealthPanel — ajout d'un check", () => {
  it("affiche les champs du formulaire", () => {
    render(<HealthPanel />);
    expect(screen.getByPlaceholderText(/Nom/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Commande/i)).toBeInTheDocument();
  });

  it("appelle add_health_check avec les bons parametres", async () => {
    const user = userEvent.setup();
    render(<HealthPanel />);

    await user.type(screen.getByPlaceholderText("Nom"), "ping-check");
    await user.type(screen.getByPlaceholderText("Commande"), "echo ok");
    await user.click(screen.getByRole("button", { name: /Ajouter/i }));

    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith("add_health_check", expect.objectContaining({
        name: "ping-check",
        command: "echo ok",
      }))
    );
  });
});

describe("HealthPanel — execution et suppression", () => {
  it("appelle run_health_check quand on clique Run", async () => {
    const user = userEvent.setup();
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "list_health_checks") return [
        { id: "hc-1", name: "ping", command: "echo ok", cwd: "C:\\", interval_secs: 60, last_result: null },
      ];
      if (cmd === "run_health_check") return { success: true, output: "ok", checked_at: new Date().toISOString() };
      return null;
    });
    render(<HealthPanel />);
    await waitFor(() => expect(screen.getByText("ping")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /Exécuter/i }));
    await waitFor(() => expect(mockInvoke).toHaveBeenCalledWith("run_health_check", { id: "hc-1" }));
  });

  it("appelle delete_health_check quand on clique Suppr", async () => {
    const user = userEvent.setup();
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "list_health_checks") return [
        { id: "hc-2", name: "test-del", command: "echo", cwd: "C:\\", interval_secs: 30, last_result: null },
      ];
      if (cmd === "delete_health_check") return true;
      return null;
    });
    render(<HealthPanel />);
    await waitFor(() => expect(screen.getByText("test-del")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /Supprimer/i }));
    await waitFor(() => expect(mockInvoke).toHaveBeenCalledWith("delete_health_check", { id: "hc-2" }));
  });

  it("affiche le resultat success apres run", async () => {
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "list_health_checks") return [
        { id: "hc-3", name: "success-check", command: "echo ok", cwd: "C:\\", interval_secs: 60, last_result: { success: true, output: "tout ok", checked_at: new Date().toISOString() } },
      ];
      return null;
    });
    render(<HealthPanel />);
    await waitFor(() => expect(screen.getByText("success-check")).toBeInTheDocument());
    // Le status icon pour success
    await waitFor(() => expect(screen.getByText(/tout ok/i)).toBeInTheDocument());
  });

  it("affiche le resultat failure apres run", async () => {
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "list_health_checks") return [
        { id: "hc-4", name: "fail-check", command: "false", cwd: "C:\\", interval_secs: 60, last_result: { success: false, output: "erreur fatale", checked_at: new Date().toISOString() } },
      ];
      return null;
    });
    render(<HealthPanel />);
    await waitFor(() => expect(screen.getByText("fail-check")).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText(/erreur fatale/i)).toBeInTheDocument());
  });

  it("cancel delete ne supprime pas le check", async () => {
    const user = userEvent.setup();
    window.confirm.mockReturnValueOnce(false);
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "list_health_checks") return [
        { id: "hc-5", name: "kept", command: "echo", cwd: "C:\\", interval_secs: 30, last_result: null },
      ];
      return null;
    });
    render(<HealthPanel />);
    await waitFor(() => expect(screen.getByText("kept")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /Supprimer/i }));
    // delete_health_check should NOT have been called
    const deleteCalls = mockInvoke.mock.calls.filter(([cmd]) => cmd === "delete_health_check");
    expect(deleteCalls.length).toBe(0);
  });
});

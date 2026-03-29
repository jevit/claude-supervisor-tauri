// Tests unitaires — AnalyticsView
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect } from "vitest";
import AnalyticsView from "../components/AnalyticsView";
import { mockInvoke } from "./setup";

describe("AnalyticsView — affichage initial", () => {
  it("affiche le titre Analytics", () => {
    render(<AnalyticsView />);
    expect(screen.getByText(/Analytics/i)).toBeInTheDocument();
  });

  it("appelle list_terminals au montage", async () => {
    render(<AnalyticsView />);
    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith("list_terminals")
    );
  });

  it("affiche les cartes de metriques", () => {
    render(<AnalyticsView />);
    expect(screen.getByText(/Terminaux actifs/i)).toBeInTheDocument();
    expect(screen.getByText(/Total crees/i)).toBeInTheDocument();
  });

  it("affiche le bouton Actualiser", () => {
    render(<AnalyticsView />);
    expect(screen.getByRole("button", { name: /Actualiser/i })).toBeInTheDocument();
  });
});

describe("AnalyticsView — avec donnees", () => {
  it("affiche les compteurs avec des terminaux", async () => {
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "list_terminals") return [
        { id: "t1", name: "A", status: "running", command: "echo", pid: 1234, created_at: new Date().toISOString(), exited_at: null },
        { id: "t2", name: "B", status: "exited", command: "echo", pid: 5678, created_at: new Date().toISOString(), exited_at: new Date().toISOString() },
      ];
      return null;
    });
    render(<AnalyticsView />);
    await waitFor(() => {
      expect(screen.getByText("A")).toBeInTheDocument();
      expect(screen.getByText("B")).toBeInTheDocument();
    });
  });

  it("appelle list_terminals au clic sur Actualiser", async () => {
    const user = userEvent.setup();
    render(<AnalyticsView />);
    mockInvoke.mockClear();
    await user.click(screen.getByRole("button", { name: /Actualiser/i }));
    await waitFor(() => expect(mockInvoke).toHaveBeenCalledWith("list_terminals"));
  });

  it("affiche la duree des terminaux", async () => {
    const now = new Date();
    const tenSecsAgo = new Date(now.getTime() - 10000);
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "list_terminals") return [
        { id: "t3", name: "C", status: "exited", command: "echo", pid: null, created_at: tenSecsAgo.toISOString(), exited_at: now.toISOString() },
      ];
      return null;
    });
    render(<AnalyticsView />);
    await waitFor(() => {
      // La table doit afficher la durée (ex: "10s")
      expect(screen.getByText("C")).toBeInTheDocument();
      expect(screen.getAllByText(/\d+s/).length).toBeGreaterThanOrEqual(1);
    });
  });
});

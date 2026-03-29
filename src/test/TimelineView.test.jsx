// Tests unitaires — TimelineView : filtrage, erreur API, auto-refresh
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import TimelineView from "../components/TimelineView";
import { mockInvoke } from "./setup";

describe("TimelineView — affichage initial", () => {
  it("affiche le titre Timeline", () => {
    render(<TimelineView />);
    expect(screen.getByText("Timeline")).toBeInTheDocument();
  });

  it("affiche le bouton Actualiser", () => {
    render(<TimelineView />);
    expect(screen.getByRole("button", { name: /Actualiser/i })).toBeInTheDocument();
  });

  it("affiche 'Aucun evenement' quand la timeline est vide", async () => {
    render(<TimelineView />);
    await waitFor(() => {
      expect(screen.getByText(/Aucun evenement/i)).toBeInTheDocument();
    });
  });
});

describe("TimelineView — état d'erreur", () => {
  it("affiche un message d'erreur quand l'API échoue", async () => {
    mockInvoke.mockRejectedValueOnce(new Error("get_timeline failed"));
    render(<TimelineView />);
    await waitFor(() => {
      expect(screen.getByText(/Erreur chargement timeline/i)).toBeInTheDocument();
    });
  });
});

describe("TimelineView — filtrage par type", () => {
  beforeEach(() => {
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "get_timeline") {
        return [
          { id: "1", event_type: "spawn", source: "t1", description: "Terminal spawné", occurred_at: new Date().toISOString() },
          { id: "2", event_type: "kill", source: "t1", description: "Terminal tué", occurred_at: new Date().toISOString() },
          { id: "3", event_type: "message", source: "t2", description: "Message envoyé", occurred_at: new Date().toISOString() },
        ];
      }
      return [];
    });
  });

  it("affiche tous les événements par défaut", async () => {
    render(<TimelineView />);
    await waitFor(() => {
      expect(screen.getByText("Terminal spawné")).toBeInTheDocument();
      expect(screen.getByText("Terminal tué")).toBeInTheDocument();
      expect(screen.getByText("Message envoyé")).toBeInTheDocument();
    });
  });

  it("masque les événements filtrés quand on désactive un type", async () => {
    render(<TimelineView />);
    await waitFor(() => {
      expect(screen.getByText("Terminal spawné")).toBeInTheDocument();
    });

    // Désactiver le filtre "spawn"
    const spawnFilter = screen.getByRole("button", { name: /spawn/i, hidden: true });
    fireEvent.click(spawnFilter);

    await waitFor(() => {
      expect(screen.queryByText("Terminal spawné")).not.toBeInTheDocument();
      expect(screen.getByText("Terminal tué")).toBeInTheDocument();
    });
  });
});

describe("TimelineView — auto-refresh avec fake timers", () => {
  beforeEach(() => {
    // shouldAdvanceTime: true est nécessaire pour que waitFor et les Promises
    // continuent de fonctionner avec les fake timers
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("recharge les données toutes les 5 secondes", async () => {
    render(<TimelineView />);

    // Premier appel au montage
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("get_timeline");
    });
    const callCount = mockInvoke.mock.calls.filter((c) => c[0] === "get_timeline").length;

    // Avancer de 5 secondes pour déclencher le setInterval
    await vi.advanceTimersByTimeAsync(5000);

    const newCount = mockInvoke.mock.calls.filter((c) => c[0] === "get_timeline").length;
    expect(newCount).toBeGreaterThan(callCount);
  });

  it("nettoie le timer au démontage", async () => {
    const { unmount } = render(<TimelineView />);
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("get_timeline");
    });
    const initialCount = mockInvoke.mock.calls.filter((c) => c[0] === "get_timeline").length;

    unmount();
    await vi.advanceTimersByTimeAsync(10000);

    // Après démontage, aucun appel supplémentaire
    const finalCount = mockInvoke.mock.calls.filter((c) => c[0] === "get_timeline").length;
    expect(finalCount).toBe(initialCount);
  });
});

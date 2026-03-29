// Tests unitaires — TerminalGrid : gridLayout et calcul de colonnes
import { describe, it, expect } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import TerminalGrid from "../components/TerminalGrid";
import { TerminalBusProvider } from "../hooks/useTerminalBus.jsx";

// La fonction gridLayout est locale à TerminalGrid — on la teste via le comportement
// du composant (style gridTemplateColumns) ou en l'exposant. Ici on teste via le rendu.

describe("TerminalGrid — état vide", () => {
  it("affiche le message vide quand aucun terminal n'est présent", () => {
    render(<TerminalGrid terminals={[]} onRemove={() => {}} />);
    expect(screen.getByText(/Aucun terminal/i)).toBeInTheDocument();
  });

  it("n'affiche pas de grille quand la liste est vide", () => {
    const { container } = render(<TerminalGrid terminals={[]} onRemove={() => {}} />);
    // Le composant vide ne doit pas contenir de grille CSS
    const grid = container.querySelector("[style*='grid-template-columns']");
    expect(grid).toBeNull();
  });
});

describe("TerminalGrid — calcul de colonnes (via style CSS)", () => {
  function makeTerminals(count) {
    return Array.from({ length: count }, (_, i) => ({
      reactKey: `key-${i}`,
      name: `T${i + 1}`,
      directory: "C:\\",
      command: null,
    }));
  }

  it("1 terminal → 1 colonne (repeat(1, 1fr))", async () => {
    const { container } = render(
      <TerminalBusProvider>
        <TerminalGrid terminals={makeTerminals(1)} onRemove={() => {}} />
      </TerminalBusProvider>
    );
    await waitFor(() => {
      const grid = container.querySelector("[style*='grid-template-columns']");
      expect(grid?.style?.gridTemplateColumns).toBe("repeat(1, 1fr)");
    });
  });

  it("2 terminaux → 2 colonnes (repeat(2, 1fr))", async () => {
    const { container } = render(
      <TerminalBusProvider>
        <TerminalGrid terminals={makeTerminals(2)} onRemove={() => {}} />
      </TerminalBusProvider>
    );
    await waitFor(() => {
      const grid = container.querySelector("[style*='grid-template-columns']");
      expect(grid?.style?.gridTemplateColumns).toBe("repeat(2, 1fr)");
    });
  });

  it("3 terminaux → 2 colonnes (repeat(2, 1fr))", async () => {
    const { container } = render(
      <TerminalBusProvider>
        <TerminalGrid terminals={makeTerminals(3)} onRemove={() => {}} />
      </TerminalBusProvider>
    );
    await waitFor(() => {
      const grid = container.querySelector("[style*='grid-template-columns']");
      expect(grid?.style?.gridTemplateColumns).toBe("repeat(2, 1fr)");
    });
  });

  it("5 terminaux → 3 colonnes max (repeat(3, 1fr))", async () => {
    const { container } = render(
      <TerminalBusProvider>
        <TerminalGrid terminals={makeTerminals(5)} onRemove={() => {}} />
      </TerminalBusProvider>
    );
    await waitFor(() => {
      const grid = container.querySelector("[style*='grid-template-columns']");
      expect(grid?.style?.gridTemplateColumns).toBe("repeat(3, 1fr)");
    });
  });

  it("10 terminaux → 4 colonnes max (repeat(4, 1fr))", async () => {
    const { container } = render(
      <TerminalBusProvider>
        <TerminalGrid terminals={makeTerminals(10)} onRemove={() => {}} />
      </TerminalBusProvider>
    );
    await waitFor(() => {
      const grid = container.querySelector("[style*='grid-template-columns']");
      expect(grid?.style?.gridTemplateColumns).toBe("repeat(4, 1fr)");
    });
  });
});

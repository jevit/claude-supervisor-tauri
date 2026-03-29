import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ErrorBoundary from "../components/ErrorBoundary.jsx";

// Composant qui throw intentionnellement
function ThrowingComponent({ shouldThrow }) {
  if (shouldThrow) {
    throw new Error("Erreur de rendu intentionnelle");
  }
  return <div>Contenu normal</div>;
}

// Supprimer les erreurs console attendues dans ces tests
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("ErrorBoundary", () => {
  it("affiche le contenu enfant quand il n'y a pas d'erreur", () => {
    render(
      <ErrorBoundary name="Test">
        <ThrowingComponent shouldThrow={false} />
      </ErrorBoundary>
    );
    expect(screen.getByText("Contenu normal")).toBeInTheDocument();
  });

  it("affiche le message d'erreur quand le composant enfant throw", () => {
    render(
      <ErrorBoundary name="TestVue">
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );
    expect(screen.getByText("Erreur inattendue")).toBeInTheDocument();
    expect(screen.getByText("Erreur de rendu intentionnelle")).toBeInTheDocument();
  });

  it("affiche le nom de la vue en erreur", () => {
    render(
      <ErrorBoundary name="MaVue">
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );
    expect(screen.getByText(/MaVue/)).toBeInTheDocument();
  });

  it("affiche le bouton Reessayer quand il y a une erreur", () => {
    render(
      <ErrorBoundary name="Test">
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );
    expect(screen.getByRole("button", { name: /reessayer/i })).toBeInTheDocument();
  });

  it("remet le composant enfant à zéro après clic sur Reessayer", () => {
    // Q1 — test robuste : après rerender avec shouldThrow=false puis click Retry, le contenu normal réapparaît
    // Stratégie : on met à jour les props AVANT le click, de sorte que quand le boundary
    // reset hasError=false, le child qui se re-rend ne throwera plus
    const { rerender } = render(
      <ErrorBoundary name="Test">
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    // Vérifier qu'on est en état erreur
    expect(screen.getByText("Erreur inattendue")).toBeInTheDocument();

    // Rerendre avec shouldThrow=false — le boundary reste en hasError=true (affiche encore l'erreur)
    // mais son enfant est maintenant "sûr"
    rerender(
      <ErrorBoundary name="Test">
        <ThrowingComponent shouldThrow={false} />
      </ErrorBoundary>
    );

    // Cliquer sur Reessayer — reset hasError = false → enfant (shouldThrow=false) se rend normalement
    const retryBtn = screen.getByRole("button", { name: /reessayer/i });
    fireEvent.click(retryBtn);

    // Le contenu normal doit maintenant être visible
    expect(screen.getByText("Contenu normal")).toBeInTheDocument();
  });
});

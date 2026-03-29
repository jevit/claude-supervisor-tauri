import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import InlineError from "../components/InlineError";

describe("InlineError", () => {
  it("affiche le message d'erreur quand message est fourni", () => {
    render(<InlineError message="Erreur de test" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Erreur de test");
  });

  it("ne rend rien quand message est null", () => {
    const { container } = render(<InlineError message={null} />);
    expect(container.firstChild).toBeNull();
  });

  it("ne rend rien quand message est une chaine vide", () => {
    const { container } = render(<InlineError message="" />);
    expect(container.firstChild).toBeNull();
  });

  it("ne rend rien quand message est undefined", () => {
    const { container } = render(<InlineError />);
    expect(container.firstChild).toBeNull();
  });
});

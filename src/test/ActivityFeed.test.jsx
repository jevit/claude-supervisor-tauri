// Q4 — Tests unitaires ActivityFeed
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import ActivityFeed from "../components/ActivityFeed.jsx";

describe("ActivityFeed", () => {
  it("ne rend rien quand la liste d'activités est vide", () => {
    const { container } = render(<ActivityFeed activities={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it("affiche chaque activité avec son opération et son chemin", () => {
    const activities = [
      { id: "1", operation: "Write", path: "/src/main.rs" },
      { id: "2", operation: "Edit", path: "/src/lib.rs" },
    ];
    render(<ActivityFeed activities={activities} />);
    expect(screen.getByText("Write")).toBeInTheDocument();
    expect(screen.getByText("/src/main.rs")).toBeInTheDocument();
    expect(screen.getByText("Edit")).toBeInTheDocument();
    expect(screen.getByText("/src/lib.rs")).toBeInTheDocument();
  });

  it("applique la couleur verte pour les opérations Write", () => {
    const activities = [{ id: "1", operation: "Write", path: "/foo.rs" }];
    render(<ActivityFeed activities={activities} />);
    const opSpan = screen.getByText("Write");
    // La couleur verte #5aff5a correspond à l'opération Write
    expect(opSpan).toHaveStyle({ color: "#5aff5a" });
  });
});

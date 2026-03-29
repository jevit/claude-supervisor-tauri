import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import GitView from "../components/GitView";

describe("GitView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("affiche le champ de saisie du répertoire", () => {
    render(<GitView />);
    expect(screen.getByTestId("git-directory-input")).toBeInTheDocument();
  });

  it("affiche un message quand aucun répertoire saisi", () => {
    render(<GitView />);
    expect(screen.getByText(/Entrez le chemin/)).toBeInTheDocument();
  });

  it("charge les branches et le log quand un répertoire est saisi", async () => {
    render(<GitView />);
    const input = screen.getByTestId("git-directory-input");
    fireEvent.change(input, { target: { value: "C:\\test\\repo" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      expect(screen.getByText("main")).toBeInTheDocument();
      expect(screen.getByText("feat/test")).toBeInTheDocument();
    });
  });

  it("affiche le log des commits", async () => {
    render(<GitView />);
    const input = screen.getByTestId("git-directory-input");
    fireEvent.change(input, { target: { value: "C:\\test\\repo" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      expect(screen.getByText("a1b2c3d")).toBeInTheDocument();
      expect(screen.getByText("feat: add login")).toBeInTheDocument();
      expect(screen.getByText("Alice")).toBeInTheDocument();
    });
  });

  it("marque la branche courante", async () => {
    render(<GitView />);
    const input = screen.getByTestId("git-directory-input");
    fireEvent.change(input, { target: { value: "C:\\test\\repo" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      expect(screen.getByText("current")).toBeInTheDocument();
    });
  });

  it("permet de créer une nouvelle branche", async () => {
    const { invoke } = await import("@tauri-apps/api/core");
    render(<GitView />);

    // Set directory first
    const dirInput = screen.getByTestId("git-directory-input");
    fireEvent.change(dirInput, { target: { value: "C:\\test\\repo" } });
    fireEvent.keyDown(dirInput, { key: "Enter" });

    await waitFor(() => screen.getByTestId("git-new-branch-input"));

    const branchInput = screen.getByTestId("git-new-branch-input");
    fireEvent.change(branchInput, { target: { value: "feat/new" } });
    fireEvent.click(screen.getByTestId("git-create-branch-btn"));

    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith("git_create_branch", expect.objectContaining({
        branchName: "feat/new",
      }));
    });
  });
});

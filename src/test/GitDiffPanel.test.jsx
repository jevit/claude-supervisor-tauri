import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import GitDiffPanel from "../components/GitDiffPanel";
import { mockInvoke } from "./setup";

// Règle anti-fragilité : les mocks invoke DOIVENT être définis AVANT render().
// Ne jamais configurer mockImplementation après render() — le composant monte
// en async et peut déjà avoir appelé invoke avant que le mock soit défini.

describe("GitDiffPanel", () => {
  it("affiche 'aucun fichier modifié' quand le status est vide", async () => {
    // mock défini avant render (setup.js retourne [] par défaut pour get_git_status)
    render(<GitDiffPanel directory="C:\\" onClose={() => {}} />);
    await waitFor(() => {
      expect(screen.getByText(/aucun fichier modifié/i)).toBeInTheDocument();
    });
  });

  it("affiche la liste des fichiers modifiés", async () => {
    // IMPORTANT: mock défini AVANT render() pour éviter la fragilité d'ordonnancement
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "get_git_status") return [
        { path: "src/main.rs", status: "M", staged: false },
        { path: "src/lib.rs", status: "A", staged: true },
      ];
      return [];
    });
    render(<GitDiffPanel directory="C:\\" onClose={() => {}} />);
    await waitFor(() => {
      expect(screen.getByText("src/main.rs")).toBeInTheDocument();
      expect(screen.getByText("src/lib.rs")).toBeInTheDocument();
    });
  });

  it("appelle get_git_diff quand on clique sur un fichier", async () => {
    const user = userEvent.setup();
    mockInvoke
      .mockResolvedValueOnce([{ path: "src/main.rs", status: "M", staged: false }]) // get_git_status
      .mockResolvedValueOnce("@@ -1,3 +1,4 @@\n context\n+new line\n-old line"); // get_git_diff
    render(<GitDiffPanel directory="C:\\" onClose={() => {}} />);
    await waitFor(() => expect(screen.getByText("src/main.rs")).toBeInTheDocument());
    await user.click(screen.getByText("src/main.rs"));
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("get_git_diff", expect.objectContaining({ filePath: "src/main.rs" }));
    });
  });

  it("appelle git_stage quand on coche un fichier", async () => {
    const user = userEvent.setup();
    mockInvoke
      .mockResolvedValueOnce([{ path: "src/main.rs", status: "M", staged: false }])
      .mockResolvedValueOnce(null) // git_stage
      .mockResolvedValueOnce([]); // get_git_status refresh
    render(<GitDiffPanel directory="C:\\" onClose={() => {}} />);
    await waitFor(() => expect(screen.getByRole("checkbox")).toBeInTheDocument());
    await user.click(screen.getByRole("checkbox"));
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("git_stage", expect.objectContaining({ filePath: "src/main.rs" }));
    });
  });

  it("appelle onClose quand on clique ✕", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<GitDiffPanel directory="C:\\" onClose={onClose} />);
    await user.click(screen.getByText("✕"));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("appelle git_unstage quand on decoche un fichier stage", async () => {
    const user = userEvent.setup();
    mockInvoke
      .mockResolvedValueOnce([{ path: "src/staged.rs", status: "A", staged: true }])
      .mockResolvedValueOnce(null) // git_unstage
      .mockResolvedValueOnce([]); // get_git_status refresh
    render(<GitDiffPanel directory="C:\\" onClose={() => {}} />);
    await waitFor(() => expect(screen.getByRole("checkbox")).toBeInTheDocument());
    // Le checkbox devrait être coché (staged: true)
    expect(screen.getByRole("checkbox")).toBeChecked();
    await user.click(screen.getByRole("checkbox"));
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("git_unstage", expect.objectContaining({ filePath: "src/staged.rs" }));
    });
  });

  it("appelle git_commit avec le bon message quand on clique Commit", async () => {
    const user = userEvent.setup();
    // Étant donné un fichier stagé (pour que le bouton Commit soit actif)
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "get_git_status") return [{ path: "src/ready.rs", status: "A", staged: true }];
      if (cmd === "git_commit") return "abc1234";
      return null;
    });
    render(<GitDiffPanel directory="C:\\" onClose={() => {}} />);

    // Attendre que le fichier stagé soit affiché
    await waitFor(() => expect(screen.getByText("src/ready.rs")).toBeInTheDocument());

    // Remplir le message de commit
    const commitInput = screen.getByPlaceholderText(/Message de commit/i);
    await user.type(commitInput, "feat: add ready module");

    // Cliquer le bouton Commit
    const commitBtn = screen.getByRole("button", { name: /Commit/i });
    await user.click(commitBtn);

    // Vérifier que git_commit est appelé avec le bon message
    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("git_commit", expect.objectContaining({
        message: "feat: add ready module",
      }));
    });
  });

  it("affiche le diff avec les couleurs (lignes +/-)", async () => {
    const user = userEvent.setup();
    mockInvoke
      .mockResolvedValueOnce([{ path: "src/test.rs", status: "M", staged: false }])
      .mockResolvedValueOnce("@@ -1,3 +1,4 @@\n context line\n+added line\n-removed line");
    render(<GitDiffPanel directory="C:\\" onClose={() => {}} />);
    await waitFor(() => expect(screen.getByText("src/test.rs")).toBeInTheDocument());
    await user.click(screen.getByText("src/test.rs"));
    await waitFor(() => {
      expect(screen.getByText("+added line")).toBeInTheDocument();
      expect(screen.getByText("-removed line")).toBeInTheDocument();
    });
  });
});

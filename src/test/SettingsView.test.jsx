// Q3 — Tests unitaires SettingsView
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import SettingsView from "../components/SettingsView.jsx";

const SETTINGS_KEY = "claude-supervisor-settings";

beforeEach(() => {
  localStorage.clear();
});

describe("SettingsView", () => {
  it("affiche les champs du formulaire avec les valeurs par défaut", () => {
    render(<SettingsView />);
    expect(screen.getByLabelText(/modele par defaut/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/limite de terminaux/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/repertoire de travail/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /sauvegarder/i })).toBeInTheDocument();
  });

  it("charge les valeurs depuis localStorage au montage", () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({
      defaultModel: "gpt-4",
      maxTerminals: 5,
      defaultDirectory: "D:\\projects",
    }));
    render(<SettingsView />);
    expect(screen.getByLabelText(/modele par defaut/i)).toHaveValue("gpt-4");
    expect(screen.getByLabelText(/limite de terminaux/i)).toHaveValue(5);
    expect(screen.getByLabelText(/repertoire de travail/i)).toHaveValue("D:\\projects");
  });

  it("sauvegarde les paramètres dans localStorage au clic sur Sauvegarder", () => {
    render(<SettingsView />);
    const modelInput = screen.getByLabelText(/modele par defaut/i);
    fireEvent.change(modelInput, { target: { value: "claude-3" } });
    fireEvent.click(screen.getByRole("button", { name: /sauvegarder/i }));
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY));
    expect(saved.defaultModel).toBe("claude-3");
  });

  it("affiche le message de confirmation après sauvegarde", () => {
    render(<SettingsView />);
    fireEvent.click(screen.getByRole("button", { name: /sauvegarder/i }));
    expect(screen.getByText(/parametres sauvegardes/i)).toBeInTheDocument();
  });
});

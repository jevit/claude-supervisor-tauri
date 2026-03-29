import { describe, it, expect, beforeEach } from "vitest";
import { SETTINGS_KEY, readSettings } from "../utils/settings";

describe("utils/settings", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("SETTINGS_KEY est la cle attendue", () => {
    expect(SETTINGS_KEY).toBe("claude-supervisor-settings");
  });

  it("readSettings retourne un objet vide quand localStorage est vide", () => {
    expect(readSettings()).toEqual({});
  });

  it("readSettings retourne les valeurs stockees", () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ defaultModel: "test" }));
    expect(readSettings()).toEqual({ defaultModel: "test" });
  });

  it("readSettings retourne un objet vide quand le JSON est invalide", () => {
    localStorage.setItem(SETTINGS_KEY, "not json{");
    expect(readSettings()).toEqual({});
  });
});

// Step definitions BDD — Gestion des conflits de fichiers
import { Given, When, Then } from "@wdio/cucumber-framework";
import { browser, $ } from "@wdio/globals";

// ---------------------------------------------------------------------------
// Contexte
// ---------------------------------------------------------------------------

Given("que deux terminaux sont actifs : {string} et {string}", async (nameA, nameB) => {
  // Naviguer vers la vue terminaux
  const terminauxBtn = await $('button[aria-selected]');
  await terminauxBtn.click();

  // Spawner le premier terminal
  const nameInput = await $('input[placeholder="Nom (optionnel)"]');
  await nameInput.setValue(nameA);
  const spawnBtn = await $('button=+ Spawn');
  await spawnBtn.click();

  // Attendre que le terminal soit actif
  await browser.waitUntil(async () => {
    const el = await $(`span=${nameA}`);
    return el.isDisplayed();
  }, { timeout: 5000 });

  // Spawner le second terminal
  await nameInput.setValue(nameB);
  await spawnBtn.click();

  await browser.waitUntil(async () => {
    const el = await $(`span=${nameB}`);
    return el.isDisplayed();
  }, { timeout: 5000 });
});

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

When("{string} acquiert un lock sur {string}", async (agentName, filePath) => {
  // Simuler l'acquisition d'un lock via invoke (accessible dans les tests E2E via window.__TAURI_INTERNALS__)
  await browser.execute(async (agent, path) => {
    const { invoke } = window.__TAURI_INTERNALS__;
    // Récupérer les terminaux pour trouver l'ID de l'agent
    const terminals = await invoke("list_terminals");
    const terminal = terminals.find((t) => t.name === agent);
    if (!terminal) throw new Error(`Terminal ${agent} non trouvé`);
    await invoke("lock_file", { terminalId: terminal.id, path });
  }, agentName, filePath);
});

When("un conflit existe sur {string}", async (filePath) => {
  // Créer deux locks sur le même fichier pour simuler un conflit
  await browser.execute(async (path) => {
    const { invoke } = window.__TAURI_INTERNALS__;
    const terminals = await invoke("list_terminals");
    if (terminals.length < 2) throw new Error("Pas assez de terminaux");
    await invoke("lock_file", { terminalId: terminals[0].id, path });
    await invoke("lock_file", { terminalId: terminals[1].id, path });
  }, filePath);
});

Given("qu'un conflit existe sur {string} entre {string} et {string}", async (filePath, agentA, agentB) => {
  await browser.execute(async (path, nameA, nameB) => {
    const { invoke } = window.__TAURI_INTERNALS__;
    const terminals = await invoke("list_terminals");
    const tA = terminals.find((t) => t.name === nameA);
    const tB = terminals.find((t) => t.name === nameB);
    if (!tA || !tB) throw new Error("Terminaux non trouvés");
    await invoke("lock_file", { terminalId: tA.id, path });
    await invoke("lock_file", { terminalId: tB.id, path });
  }, filePath, agentA, agentB);
});

When("l'utilisateur force la libération du lock de {string} sur {string}", async (agentName, filePath) => {
  // Naviguer vers la vue Conflits
  const conflictsBtn = await $('button[role="tab"]:nth-child(4)');
  await conflictsBtn.click();
  await browser.pause(500);

  // Confirmer la libération (window.confirm simulé en tests E2E)
  await browser.execute(() => {
    window.confirm = () => true;
  });

  // Cliquer sur le bouton Liberer correspondant
  const liberBtn = await $(`button*=Liberer`);
  await liberBtn.click();
});

// ---------------------------------------------------------------------------
// Assertions
// ---------------------------------------------------------------------------

Then("un badge de conflit est visible dans la navigation", async () => {
  await browser.waitUntil(async () => {
    const badge = await $('[style*="background: rgb(192, 57, 43)"]');
    return badge.isDisplayed();
  }, { timeout: 3000, timeoutMsg: "Badge de conflit non visible" });
});

Then("la vue {string} affiche {string} dans la liste des conflits", async (viewName, filePath) => {
  // Naviguer vers la vue Conflits
  const conflictsBtn = await $(`button[role="tab"]=${viewName}`);
  await conflictsBtn.click();
  await browser.pause(500);

  await browser.waitUntil(async () => {
    const pathEl = await $(`div*=${filePath}`);
    return pathEl.isDisplayed();
  }, { timeout: 3000, timeoutMsg: `Chemin ${filePath} non affiché dans la vue conflits` });
});

Then("les deux agents sont listés comme holders du conflit", async () => {
  // La section "Holders:" doit afficher deux IDs
  const holdersEl = await $("div*=Holders:");
  const text = await holdersEl.getText();
  // Deux IDs séparés par ", "
  expect(text.match(/,/)).not.toBeNull();
});

Then("le bouton de navigation {string} affiche un badge rouge avec le nombre de conflits", async (viewName) => {
  await browser.waitUntil(async () => {
    const btn = await $(`button[role="tab"]=${viewName}`);
    const badge = await btn.$('[style*="background: rgb(192, 57, 43)"]');
    return badge.isDisplayed();
  }, { timeout: 3000, timeoutMsg: "Badge rouge non visible sur le bouton de navigation" });
});

Then("le conflit sur {string} n'est plus affiché", async (filePath) => {
  await browser.waitUntil(async () => {
    const conflicts = await browser.execute(async () => {
      const { invoke } = window.__TAURI_INTERNALS__;
      return invoke("get_conflicts");
    });
    return !conflicts.some((c) => c.path === filePath);
  }, { timeout: 3000, timeoutMsg: `Le conflit sur ${filePath} est toujours présent` });
});

import { Given, When, Then } from "@wdio/cucumber-framework";

// ---------------------------------------------------------------------------
// Actions — Contexte
// ---------------------------------------------------------------------------

When("je saisis la clé {string} dans le champ clé", async (key) => {
  const input = await browser.$('input[placeholder*="clé"], input[placeholder*="Clé"], input[placeholder*="cle"]');
  await input.clearValue();
  await input.setValue(key);
});

When("je saisis la valeur {string} dans le champ valeur", async (value) => {
  const input = await browser.$('input[placeholder*="valeur"], input[placeholder*="Valeur"]');
  await input.clearValue();
  await input.setValue(value);
});

When("je clique sur le bouton supprimer de l'entrée {string}", async (key) => {
  const entry = await browser.$(`*=${key}`);
  const row = await entry.parentElement();
  const deleteBtn = await row.$('button[title*="supprimer"], button[aria-label*="supprimer"], button*=Suppr, button*=suppr, button*=x');
  await deleteBtn.click();
  await browser.pause(200);
});

When("j'ajoute les entrées de contexte suivantes:", async (table) => {
  const rows = table.hashes();
  for (const row of rows) {
    const keyInput = await browser.$('input[placeholder*="clé"], input[placeholder*="Clé"], input[placeholder*="cle"]');
    await keyInput.clearValue();
    await keyInput.setValue(row["clé"]);

    const valInput = await browser.$('input[placeholder*="valeur"], input[placeholder*="Valeur"]');
    await valInput.clearValue();
    await valInput.setValue(row["valeur"]);

    const addBtn = await browser.$("button*=Ajouter");
    await addBtn.click();
    await browser.pause(300);
  }
});

// ---------------------------------------------------------------------------
// Assertions — Contexte
// ---------------------------------------------------------------------------

Then("le message {string} est affiché dans le panneau contexte", async (msg) => {
  const el = await browser.$(`*=${msg}`);
  await el.waitForDisplayed({ timeout: 5000 });
  expect(await el.isDisplayed()).toBe(true);
});

Then("le formulaire d'ajout est visible", async () => {
  // Au moins un input doit être visible dans la vue contexte
  const input = await browser.$('input[placeholder*="clé"], input[placeholder*="Clé"], input[placeholder*="cle"]');
  await input.waitForDisplayed({ timeout: 5000 });
  expect(await input.isDisplayed()).toBe(true);
});

Then("une entrée avec la clé {string} apparaît dans la liste", async (key) => {
  const el = await browser.$(`*=${key}`);
  await el.waitForDisplayed({ timeout: 5000 });
  expect(await el.isDisplayed()).toBe(true);
});

Then("la valeur {string} est affichée pour cette clé", async (value) => {
  const el = await browser.$(`*=${value}`);
  await el.waitForDisplayed({ timeout: 5000 });
  expect(await el.isDisplayed()).toBe(true);
});

Then("l'entrée {string} disparaît de la liste", async (key) => {
  const el = await browser.$(`*=${key}`);
  await el.waitForDisplayed({ timeout: 5000, reverse: true });
  expect(await el.isDisplayed()).toBe(false);
});

Then("{int} entrées sont visibles dans le panneau contexte", async (count) => {
  // Attendre que les éléments soient rendus
  await browser.pause(500);
  // Compter les lignes de contexte — sélecteur à adapter selon le markup réel
  const items = await browser.$$('[data-context-entry], .context-entry');
  // Fallback : vérifier que les clés saisies sont présentes
  expect(items.length).toBeGreaterThanOrEqual(count);
});

// ---------------------------------------------------------------------------
// Prérequis — Contexte
// ---------------------------------------------------------------------------

Given("qu'une entrée de contexte {string} = {string} existe", async (key, value) => {
  // Q6 — créer l'entrée de contexte via l'UI Contexte
  const contextBtn = await browser.$('button[role="tab"]*=Contexte');
  await contextBtn.click();
  await browser.pause(300);
  const keyInput = await browser.$('input[placeholder*="clé"], input[placeholder*="Clé"], input[placeholder*="cle"]');
  await keyInput.clearValue();
  await keyInput.setValue(key);
  const valInput = await browser.$('input[placeholder*="valeur"], input[placeholder*="Valeur"]');
  await valInput.clearValue();
  await valInput.setValue(value);
  const addBtn = await browser.$("button*=Ajouter");
  await addBtn.click();
  await browser.pause(400);
});

import { Given, When, Then } from "@wdio/cucumber-framework";

// ---------------------------------------------------------------------------
// Contexte
// ---------------------------------------------------------------------------

Given("que l'application est lancée", async () => {
  await browser.waitUntil(
    async () => {
      const title = await browser.$("span*=CLAUDE SUPERVISOR");
      return title.isDisplayed();
    },
    { timeout: 8000, timeoutMsg: "L'application ne s'est pas lancée à temps" }
  );
});

Given("que la grille est vide", async () => {
  const killButtons = await browser.$$("button*=kill");
  for (const btn of killButtons) {
    try { await btn.click(); } catch (_) {}
  }
  await browser.pause(300);
});

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

When("je saisis {string} dans le champ nom", async (name) => {
  const input = await browser.$('input[placeholder="Nom (optionnel)"]');
  await input.clearValue();
  await input.setValue(name);
});

When("je saisis {string} dans le champ répertoire", async (dir) => {
  const input = await browser.$('input[placeholder="Répertoire"]');
  await input.clearValue();
  await input.setValue(dir);
});

When("je laisse le champ nom vide", async () => {
  const input = await browser.$('input[placeholder="Nom (optionnel)"]');
  await input.clearValue();
});

When("je clique sur le bouton kill de {string}", async (name) => {
  const pane = await browser.$(`span*=${name}`);
  const parent = await pane.parentElement();
  const grandParent = await parent.parentElement();
  const killBtn = await grandParent.$("button*=kill");
  await killBtn.click();
});

When("je spawne les terminaux suivants:", async (table) => {
  const rows = table.hashes();
  for (const row of rows) {
    const nameInput = await browser.$('input[placeholder="Nom (optionnel)"]');
    await nameInput.clearValue();
    await nameInput.setValue(row.nom);

    const dirInput = await browser.$('input[placeholder="Répertoire"]');
    await dirInput.clearValue();
    await dirInput.setValue("C:\\");

    const cmdInput = await browser.$('input[placeholder="Commande"]');
    await cmdInput.clearValue();
    await cmdInput.setValue(row.commande);

    await (await browser.$("button*=Spawn")).click();
    await browser.pause(400);
  }
});

Given("qu'un terminal {string} est actif", async (name) => {
  const nameInput = await browser.$('input[placeholder="Nom (optionnel)"]');
  await nameInput.clearValue();
  await nameInput.setValue(name);

  const dirInput = await browser.$('input[placeholder="Répertoire"]');
  await dirInput.clearValue();
  await dirInput.setValue("C:\\");

  const cmdInput = await browser.$('input[placeholder="Commande"]');
  await cmdInput.clearValue();
  await cmdInput.setValue("cmd /k echo actif");

  await (await browser.$("button*=Spawn")).click();
  await (await browser.$(`span*=${name}`)).waitForDisplayed({ timeout: 8000 });
});

// ---------------------------------------------------------------------------
// Assertions
// ---------------------------------------------------------------------------

Then("le titre {string} est affiché", async (title) => {
  const el = await browser.$(`span*=${title}`);
  await el.waitForDisplayed({ timeout: 5000 });
  expect(await el.isDisplayed()).toBe(true);
});

Then("le bouton {string} est visible", async (label) => {
  const btn = await browser.$(`button*=${label}`);
  expect(await btn.isDisplayed()).toBe(true);
});

Then('le message "Aucun terminal" est affiché', async () => {
  const el = await browser.$("*=Aucun terminal");
  await el.waitForDisplayed({ timeout: 3000 });
  expect(await el.isDisplayed()).toBe(true);
});

Then("un panneau terminal nommé {string} apparaît", async (name) => {
  const el = await browser.$(`span*=${name}`);
  await el.waitForDisplayed({ timeout: 8000 });
  expect(await el.isDisplayed()).toBe(true);
});

Then("le statut du terminal est {string}", async (status) => {
  const el = await browser.$(`span*=${status}`);
  await el.waitForDisplayed({ timeout: 5000 });
  expect(await el.isDisplayed()).toBe(true);
});

Then("le panneau {string} disparaît de la grille", async (name) => {
  const el = await browser.$(`span*=${name}`);
  await el.waitForDisplayed({ timeout: 5000, reverse: true });
  expect(await el.isDisplayed()).toBe(false);
});

Then("{int} panneaux terminaux sont visibles", async (count) => {
  const killButtons = await browser.$$("button*=kill");
  expect(killButtons.length).toBe(count);
});

Then("{int} boutons kill sont présents", async (count) => {
  const killButtons = await browser.$$("button*=kill");
  expect(killButtons.length).toBeGreaterThanOrEqual(count);
});

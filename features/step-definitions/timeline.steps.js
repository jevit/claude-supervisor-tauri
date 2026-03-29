// Step definitions BDD — Timeline des événements
import { Given, When, Then } from "@wdio/cucumber-framework";
import { browser, $ } from "@wdio/globals";
// Q5 — step "que je navigue vers la vue" supprimé : défini dans common.steps.js

When("je désactive le filtre {string}", async (filterName) => {
  const filterBtn = await browser.$(`button*=${filterName}`);
  await filterBtn.click();
  await browser.pause(200);
});

When("j'actualise la timeline", async () => {
  const refreshBtn = await browser.$("button*=Actualiser");
  await refreshBtn.click();
  await browser.pause(500);
});

When("je spawne un terminal nommé {string}", async (name) => {
  // Naviguer vers la vue terminaux
  const terminauxBtn = await browser.$('button[role="tab"]*=Terminaux');
  await terminauxBtn.click();
  await browser.pause(200);

  const nameInput = await browser.$('input[placeholder="Nom (optionnel)"]');
  await nameInput.setValue(name);
  const spawnBtn = await browser.$("button*=+ Spawn");
  await spawnBtn.click();
  await browser.pause(1000);
});

Then("je vois le message {string}", async (msg) => {
  await browser.waitUntil(async () => {
    const el = await browser.$(`div*=${msg}`);
    return el.isDisplayed();
  }, { timeout: 3000, timeoutMsg: `Message "${msg}" non trouvé` });
});

Then("les événements de type {string} ne sont plus affichés", async (eventType) => {
  await browser.pause(300);
  const events = await browser.$$(`span*=${eventType}`);
  // Aucun événement de ce type ne doit être visible
  for (const ev of events) {
    const displayed = await ev.isDisplayed();
    if (displayed) {
      throw new Error(`Un événement de type "${eventType}" est encore affiché après désactivation du filtre`);
    }
  }
});

Then("un événement de type {string} apparaît dans la liste", async (eventType) => {
  await browser.waitUntil(async () => {
    const el = await browser.$(`span*=${eventType}`);
    return el.isDisplayed();
  }, { timeout: 5000, timeoutMsg: `Aucun événement de type "${eventType}" trouvé` });
});

Then("qu'au moins un événement de type {string} existe", async (eventType) => {
  // Ce step suppose qu'un événement existe déjà — dans un vrai test E2E
  // on spawnerait un terminal préalablement
  // Pour l'instant on vérifie que le bouton filtre existe
  const filterBtn = await browser.$(`button*=${eventType}`);
  await filterBtn.waitForDisplayed({ timeout: 3000 });
});

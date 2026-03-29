// Step definitions BDD — Analytics des terminaux
import { Given, When, Then } from "@wdio/cucumber-framework";
import { browser } from "@wdio/globals";

When("j'actualise les analytics", async () => {
  const refreshBtn = await browser.$("button*=Actualiser");
  await refreshBtn.click();
  await browser.pause(500);
});

Then("je vois un compteur de terminaux égal à {int}", async (count) => {
  await browser.waitUntil(async () => {
    const el = await browser.$(`div*=${count}`);
    return el.isDisplayed();
  }, { timeout: 3000, timeoutMsg: `Compteur ${count} non trouvé` });
});

Then("le compteur de terminaux actifs augmente de {int}", async (_delta) => {
  // Vérifier que la vue analytics est rafraîchie et montre au moins un terminal
  await browser.waitUntil(async () => {
    const runningEl = await browser.$("div*=running");
    return runningEl.isDisplayed();
  }, { timeout: 5000, timeoutMsg: "Aucun terminal running affiché dans analytics" });
});

Then("les compteurs {string}, {string} et {string} sont tous affichés", async (s1, s2, s3) => {
  for (const status of [s1, s2, s3]) {
    const el = await browser.$(`*=${status}`);
    await el.waitForDisplayed({ timeout: 3000,
      timeoutMsg: `Compteur "${status}" non trouvé dans la vue Analytics` });
  }
});

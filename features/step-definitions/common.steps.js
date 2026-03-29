import { Given, When } from "@wdio/cucumber-framework";

// ---------------------------------------------------------------------------
// Steps partagés entre plusieurs fichiers de features
// ---------------------------------------------------------------------------

Given("que je navigue vers la vue {string}", async (viewLabel) => {
  const btn = await browser.$(`button*=${viewLabel}`);
  await btn.click();
  await browser.pause(300);
});

When("je clique sur {string}", async (label) => {
  const btn = await browser.$(`button*=${label}`);
  await btn.click();
  await browser.pause(300);
});

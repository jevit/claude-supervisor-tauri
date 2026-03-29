// Step definitions BDD — Messagerie inter-terminaux
import { Given, When, Then } from "@wdio/cucumber-framework";
import { browser, $ } from "@wdio/globals";

Given("que deux terminaux {string} et {string} sont actifs", async (nameA, nameB) => {
  // Naviguer vers la vue terminaux
  const terminauxBtn = await browser.$('button[role="tab"]*=Terminaux');
  await terminauxBtn.click();
  await browser.pause(200);

  // Spawner le premier terminal
  const nameInput = await browser.$('input[placeholder="Nom (optionnel)"]');
  const spawnBtn = await browser.$("button*=+ Spawn");

  await nameInput.setValue(nameA);
  await spawnBtn.click();
  await browser.waitUntil(async () => {
    const el = await browser.$(`span*=${nameA}`);
    return el.isDisplayed();
  }, { timeout: 5000, timeoutMsg: `Terminal ${nameA} non apparu` });

  await nameInput.setValue(nameB);
  await spawnBtn.click();
  await browser.waitUntil(async () => {
    const el = await browser.$(`span*=${nameB}`);
    return el.isDisplayed();
  }, { timeout: 5000, timeoutMsg: `Terminal ${nameB} non apparu` });
});

When("{string} envoie le message {string} à {string}", async (senderName, message, _recipientName) => {
  // Naviguer vers la vue Messages
  const messagesBtn = await browser.$('button[role="tab"]*=Messages');
  await messagesBtn.click();
  await browser.pause(300);

  // Sélectionner l'identité de l'émetteur
  const identitySelect = await browser.$("select");
  const terminals = await browser.execute(async () => {
    const { invoke } = window.__TAURI_INTERNALS__;
    return invoke("list_terminals");
  });
  const sender = terminals.find((t) => t.name === senderName);
  if (!sender) throw new Error(`Terminal ${senderName} non trouvé`);
  await identitySelect.selectByAttribute("value", sender.id);
  await browser.pause(200);

  // Saisir et envoyer le message
  const msgInput = await browser.$('input[placeholder="Message…"]');
  await msgInput.setValue(message);
  const sendBtn = await browser.$("button*=Envoyer");
  await sendBtn.click();
  await browser.pause(300);
});

When("{string} diffuse le message {string}", async (senderName, message) => {
  const messagesBtn = await browser.$('button[role="tab"]*=Messages');
  await messagesBtn.click();
  await browser.pause(300);

  const identitySelect = await browser.$("select");
  const terminals = await browser.execute(async () => {
    const { invoke } = window.__TAURI_INTERNALS__;
    return invoke("list_terminals");
  });
  const sender = terminals.find((t) => t.name === senderName);
  if (!sender) throw new Error(`Terminal ${senderName} non trouvé`);
  await identitySelect.selectByAttribute("value", sender.id);
  await browser.pause(200);

  // S'assurer que "Broadcast" est sélectionné (valeur vide)
  const toSelect = await browser.$("select:last-of-type");
  await toSelect.selectByAttribute("value", "");

  const msgInput = await browser.$('input[placeholder="Message…"]');
  await msgInput.setValue(message);
  const sendBtn = await browser.$("button*=Envoyer");
  await sendBtn.click();
  await browser.pause(300);
});

Given("{string} a un message non lu de {string}", async (recipientName, senderName) => {
  // Envoyer un message via l'API directement
  await browser.execute(async (recipient, sender) => {
    const { invoke } = window.__TAURI_INTERNALS__;
    const terminals = await invoke("list_terminals");
    const from = terminals.find((t) => t.name === sender);
    const to = terminals.find((t) => t.name === recipient);
    if (!from || !to) throw new Error("Terminaux non trouvés");
    await invoke("send_message", {
      fromTerminalId: from.id,
      toTerminalId: to.id,
      content: "Message test non lu",
    });
  }, recipientName, senderName);
});

When("{string} clique sur le message non lu", async (recipientName) => {
  const messagesBtn = await browser.$('button[role="tab"]*=Messages');
  await messagesBtn.click();
  await browser.pause(300);

  const terminals = await browser.execute(async () => {
    const { invoke } = window.__TAURI_INTERNALS__;
    return invoke("list_terminals");
  });
  const recipient = terminals.find((t) => t.name === recipientName);
  if (!recipient) throw new Error(`Terminal ${recipientName} non trouvé`);

  const identitySelect = await browser.$("select");
  await identitySelect.selectByAttribute("value", recipient.id);
  await browser.pause(300);

  // Cliquer sur le message non lu
  const unreadIndicator = await browser.$("span*=non lu");
  const msgDiv = await unreadIndicator.parentElement();
  await msgDiv.click();
  await browser.pause(300);
});

Then("{string} voit le message {string} dans sa liste de messages", async (recipientName, message) => {
  await browser.waitUntil(async () => {
    const el = await browser.$(`div*=${message}`);
    return el.isDisplayed();
  }, { timeout: 3000, timeoutMsg: `Message "${message}" non visible pour ${recipientName}` });
});

Then("tous les terminaux voient le message {string}", async (message) => {
  await browser.waitUntil(async () => {
    const el = await browser.$(`div*=${message}`);
    return el.isDisplayed();
  }, { timeout: 3000, timeoutMsg: `Message broadcast "${message}" non visible` });
});

Then("le message est marqué comme lu", async () => {
  await browser.waitUntil(async () => {
    const unread = await browser.$$("span*=non lu");
    return unread.length === 0;
  }, { timeout: 3000, timeoutMsg: "Le message est encore marqué comme non lu" });
});

Then("l'indicateur de message non lu disparaît", async () => {
  await browser.waitUntil(async () => {
    try {
      const badge = await browser.$('[style*="background: rgb(192, 0, 43)"]');
      return !(await badge.isDisplayed());
    } catch {
      return true; // L'élément n'existe plus = OK
    }
  }, { timeout: 3000, timeoutMsg: "Badge non lu encore visible" });
});

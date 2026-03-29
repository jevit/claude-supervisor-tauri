// e2e/terminal.spec.js
// Tests E2E Claude Supervisor — spawn, kill, multi-terminaux
// Exécutés via WebdriverIO + tauri-driver (WebView2 Windows)

describe("Claude Supervisor — Gestion des terminaux", () => {
  // Naviguer vers l'app Tauri — retry si le WebView n'est pas prêt
  before(async () => {
    for (let attempt = 1; attempt <= 3; attempt++) {
      const url = await browser.getUrl();
      if (!url.includes("tauri")) {
        await browser.url("http://tauri.localhost/");
      }
      await browser.pause(3000);
      const title = await browser.$("span*=CLAUDE SUPERVISOR");
      const exists = await title.isExisting();
      if (exists) return;
      // Retry : recharger la page
      console.log(`App pas prête, tentative ${attempt}/3...`);
      await browser.pause(2000);
    }
    // Dernier essai avec waitForExist (lève l'erreur si timeout)
    const title = await browser.$("span*=CLAUDE SUPERVISOR");
    await title.waitForExist({ timeout: 20000 });
  });

  // Nettoyer tous les terminaux entre les tests via Kill All
  afterEach(async () => {
    try {
      // Utiliser Kill All si disponible
      const killAllBtn = await browser.$("button*=Kill All");
      if (await killAllBtn.isExisting()) {
        // Désactiver le confirm pour le nettoyage
        await browser.execute(() => { window.__origConfirm = window.confirm; window.confirm = () => true; });
        await killAllBtn.click();
        await browser.pause(500);
        await browser.execute(() => { if (window.__origConfirm) window.confirm = window.__origConfirm; });
      }
    } catch (_) {}
  });

  // ---------------------------------------------------------------------------
  // Test 1 — Le header principal est affiché au démarrage
  // ---------------------------------------------------------------------------
  it("doit afficher le titre CLAUDE SUPERVISOR dans le header", async () => {
    const title = await browser.$("span*=CLAUDE SUPERVISOR");
    await title.waitForDisplayed({ timeout: 10000 });
    expect(await title.isDisplayed()).toBe(true);
  });

  // ---------------------------------------------------------------------------
  // Test 2 — Spawn d'un terminal et affichage du panneau
  // ---------------------------------------------------------------------------
  it("doit spawner un terminal et afficher son panneau", async () => {
    const nameInput = await browser.$('input[placeholder="Nom (optionnel)"]');
    await nameInput.setValue("E2E-Spawn");

    const dirInput = await browser.$('input[placeholder="Répertoire"]');
    await dirInput.clearValue();
    await dirInput.setValue("C:\\");

    const cmdInput = await browser.$('input[placeholder="Commande"]');
    await cmdInput.clearValue();
    await cmdInput.setValue("echo bonjour");

    await (await browser.$("button*=Spawn")).click();

    const termHeader = await browser.$("span*=E2E-Spawn");
    await termHeader.waitForDisplayed({ timeout: 8000 });
    expect(await termHeader.isDisplayed()).toBe(true);
  });

  // ---------------------------------------------------------------------------
  // Test 3 — Kill d'un terminal supprime son panneau
  // ---------------------------------------------------------------------------
  it("doit supprimer le panneau après kill", async () => {
    const nameInput = await browser.$('input[placeholder="Nom (optionnel)"]');
    await nameInput.setValue("E2E-Kill");

    const dirInput = await browser.$('input[placeholder="Répertoire"]');
    await dirInput.clearValue();
    await dirInput.setValue("C:\\");

    const cmdInput = await browser.$('input[placeholder="Commande"]');
    await cmdInput.clearValue();
    await cmdInput.setValue("cmd /c echo done");

    await (await browser.$("button*=Spawn")).click();

    const termHeader = await browser.$("span*=E2E-Kill");
    await termHeader.waitForDisplayed({ timeout: 8000 });

    // Désactiver le confirm dialog pour le test kill
    await browser.execute(() => { window.confirm = () => true; });

    // Cliquer le bouton kill du terminal (pas Kill All)
    const killBtns = await browser.$$("button*=kill");
    // Trouver le bouton "kill" qui n'est PAS "Kill All"
    for (const btn of killBtns) {
      const text = await btn.getText();
      if (!text.includes("Kill All")) {
        await btn.click();
        break;
      }
    }

    await termHeader.waitForDisplayed({ timeout: 6000, reverse: true });
    expect(await termHeader.isDisplayed()).toBe(false);
  });

  // ---------------------------------------------------------------------------
  // Test 4 — Spawn de 3 terminaux simultanés dans la grille
  // ---------------------------------------------------------------------------
  it("doit afficher plusieurs terminaux en parallèle dans la grille", async () => {
    const terminals = [
      { name: "Squad-Alpha", cmd: "echo alpha" },
      { name: "Squad-Beta",  cmd: "echo beta" },
      { name: "Squad-Gamma", cmd: "echo gamma" },
    ];

    for (const t of terminals) {
      const nameInput = await browser.$('input[placeholder="Nom (optionnel)"]');
      await nameInput.setValue(t.name);

      const dirInput = await browser.$('input[placeholder="Répertoire"]');
      await dirInput.clearValue();
      await dirInput.setValue("C:\\");

      const cmdInput = await browser.$('input[placeholder="Commande"]');
      await cmdInput.clearValue();
      await cmdInput.setValue(t.cmd);

      await (await browser.$("button*=Spawn")).click();
      await browser.pause(400);
    }

    for (const t of terminals) {
      const header = await browser.$(`span*=${t.name}`);
      await header.waitForDisplayed({ timeout: 8000 });
      expect(await header.isDisplayed()).toBe(true);
    }
  });

  // ---------------------------------------------------------------------------
  // Test 5 — Nom automatique "Terminal N" si le champ nom est vide
  // ---------------------------------------------------------------------------
  it("doit générer un nom automatique 'Terminal N' si le champ nom est vide", async () => {
    const nameInput = await browser.$('input[placeholder="Nom (optionnel)"]');
    await nameInput.clearValue();

    const dirInput = await browser.$('input[placeholder="Répertoire"]');
    await dirInput.clearValue();
    await dirInput.setValue("C:\\");

    const cmdInput = await browser.$('input[placeholder="Commande"]');
    await cmdInput.clearValue();
    await cmdInput.setValue("echo auto");

    await (await browser.$("button*=Spawn")).click();

    const autoHeader = await browser.$("span*=Terminal ");
    await autoHeader.waitForDisplayed({ timeout: 8000 });
    expect(await autoHeader.isDisplayed()).toBe(true);
  });
});

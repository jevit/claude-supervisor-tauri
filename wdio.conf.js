// wdio.conf.js — Configuration WebdriverIO pour Tauri v2 (Windows / WebView2)
// Prérequis:
//   1. npm run tauri -- build --debug  (produit src-tauri/target/debug/claude-supervisor.exe)
//   2. msedgedriver dans PATH (https://developer.microsoft.com/microsoft-edge/tools/webdriver/)
//   3. cargo install tauri-driver  (installé une seule fois)

import path from "path";
import { fileURLToPath } from "url";
import { spawn } from "child_process";
import { existsSync } from "fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const APP_BINARY = path.join(
  __dirname,
  "src-tauri",
  "target",
  "debug",
  "claude-supervisor.exe"
);

let tauriDriver;

export const config = {
  hostname: "localhost",
  port: 4444,
  path: "/",

  specs: ["./e2e/**/*.spec.js"],

  maxInstances: 1,

  capabilities: [
    {
      browserName: "chrome",
      "goog:chromeOptions": {
        args: [],
      },
      "ms:edgeOptions": {
        args: [],
      },
      "tauri:options": {
        application: APP_BINARY,
      },
      // Accepter automatiquement les alertes (confirm/alert)
      unhandledPromptBehavior: "accept",
    },
  ],

  logLevel: "warn",
  waitforTimeout: 15000,
  connectionRetryTimeout: 90000,
  connectionRetryCount: 10,

  runner: "local",
  framework: "mocha",
  reporters: ["spec"],

  // Retry le fichier spec entier si un test échoue (flakiness WebView2)
  specFileRetries: 1,

  mochaOpts: {
    ui: "bdd",
    timeout: 60000,
  },

  async onPrepare() {
    if (!existsSync(APP_BINARY)) {
      throw new Error(
        `Binaire Tauri introuvable: ${APP_BINARY}\n` +
        `Lancez d'abord: npm run tauri -- build --debug`
      );
    }

    tauriDriver = spawn(
      path.join(__dirname, "node_modules", ".bin", "tauri-driver"),
      [],
      { stdio: [null, process.stdout, process.stderr] }
    );

    // Laisse tauri-driver démarrer (plus long en debug)
    await new Promise((resolve) => setTimeout(resolve, 3000));
  },

  onComplete() {
    if (tauriDriver) tauriDriver.kill();
  },
};

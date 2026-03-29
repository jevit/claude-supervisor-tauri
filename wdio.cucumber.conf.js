// wdio.cucumber.conf.js — Config WebdriverIO BDD (Cucumber) pour Tauri v2 Windows
// Prérequis:
//   1. npm run tauri -- build --debug
//   2. msedgedriver dans PATH
//   3. cargo install tauri-driver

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
  port: 4445,
  path: "/",

  specs: ["./features/**/*.feature"],

  maxInstances: 1,

  capabilities: [
    {
      browserName: "chrome",
      "tauri:options": {
        application: APP_BINARY,
      },
    },
  ],

  logLevel: "warn",
  waitforTimeout: 10000,
  connectionRetryTimeout: 60000,
  connectionRetryCount: 5,

  runner: "local",
  framework: "cucumber",
  reporters: ["spec"],

  cucumberOpts: {
    require: ["./features/step-definitions/**/*.steps.js"],
    language: "fr",
    timeout: 30000,
    retry: 0,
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
      ["--port", "4445"],
      { stdio: [null, process.stdout, process.stderr] }
    );

    await new Promise((resolve) => setTimeout(resolve, 1500));
  },

  onComplete() {
    if (tauriDriver) tauriDriver.kill();
  },
};

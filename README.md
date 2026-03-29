# Claude Supervisor

Superviseur multi-agents pour Claude Code — interface Tauri permettant de gerer plusieurs sessions Claude CLI simultanement depuis une seule fenetre.

## Fonctionnalites

- Grille de terminaux PTY (ConPTY Windows) avec spawn, kill, resize automatique
- 9 vues de supervision : Terminaux, Contexte, Squads, Conflits, Timeline, Analytics, Health, Messages, Settings
- Systeme de squads : taches paralleles avec detection de dependances et cycles
- MCP (Model Context Protocol) : partage de contexte entre agents
- Bus de messages inter-terminaux (broadcast et point a point)
- Detection de conflits de fichiers en temps reel
- Health checks periodiques avec resultats pass/fail
- Timeline des evenements systeme

## Prerequis

- [Node.js](https://nodejs.org/) >= 18
- [Rust](https://rustup.rs/) >= 1.75 (avec target `x86_64-pc-windows-msvc`)
- [msedgedriver](https://developer.microsoft.com/en-us/microsoft-edge/tools/webdriver/) (optionnel — pour les tests E2E uniquement)

## Installation

```bash
npm install
```

## Lancement en developpement

```bat
run-dev.bat
```

Ce script tue le port 5173 si occupe, puis lance `tauri dev`.

## Architecture

```
src/                        # Frontend React 18 + Vite + xterm.js
  App.jsx                   # Racine : navigation, spawn, TerminalBusProvider
  hooks/useTerminalBus.js   # Context partage des listeners PTY
  components/
    TerminalGrid.jsx         # Grille adaptive (1-4 colonnes)
    TerminalPane.jsx         # Terminal xterm.js + sparkline + quick-reply
    ContextPanel.jsx         # Partage de contexte MCP
    SquadsView.jsx           # Gestion des squads de taches
    ConflictsView.jsx        # Conflits de fichiers
    TimelineView.jsx         # Timeline des evenements
    AnalyticsView.jsx        # Statistiques terminaux
    HealthPanel.jsx          # Health checks
    MessagesPanel.jsx        # Messagerie inter-terminaux
    ErrorBoundary.jsx        # Gestion d'erreurs par vue

src-tauri/src/              # Backend Rust + Tauri v2
  lib.rs                    # Point d'entree Tauri
  state.rs                  # AppState global (RwLock)
  terminal.rs               # PTY via portable-pty (ConPTY)
  squads.rs                 # Taches paralleles + detection de cycles
  context.rs                # SharedContext MCP
  messages.rs               # MessageStore
  locks.rs                  # LockStore (conflits)
  health.rs                 # HealthStore
  timeline.rs               # TimelineStore

features/                   # Scenarios BDD Cucumber (francais)
e2e/                        # Tests E2E WebdriverIO Mocha
```

**IPC** : `invoke()` pour les commandes synchrones, `listen()` pour les evenements PTY asynchrones (`terminal:output`, `terminal:exited`, `terminal:file_activity`, `file:conflict`).

## Commandes de test

```bash
npm test                    # Tests unitaires frontend (Vitest) — rapide, sans Tauri
npm run test:watch          # Mode watch Vitest
npm run test:backend        # Tests unitaires Rust (cargo test)
npm run test:e2e            # E2E WebdriverIO Mocha (necessite build debug + msedgedriver)
npm run test:bdd            # E2E BDD Cucumber (necessite build debug + msedgedriver)
```

## Agents disponibles

| Agent | Role |
|-------|------|
| `orchestrator` | Planification et sequencage multi-agents |
| `coordinator` | Locks, conflits, messagerie runtime |
| `product-owner` | User stories, backlog, acceptance criteria |
| `tech-lead` | Architecture, code review, ADR |
| `frontend-dev` | React, xterm.js, composants UI |
| `backend-dev` | Express API, WebSocket, services |
| `rust-dev` | Tauri, PTY, code systeme |
| `qa-engineer` | TDD, BDD, Cucumber, Vitest |
| `devops` | Build, CI/CD, packaging, release |
| `security-engineer` | Audit OWASP, securite, vulnerabilites |

# Rapport d'Audit Complet — Claude Supervisor Tauri

**Date** : 2026-03-29
**Version** : 0.1.0
**Auditeurs** : Tech Lead, Security Engineer, Frontend Dev, Rust Dev, QA Engineer, DevOps

---

## Table des matières

1. [Synthèse exécutive](#1-synthèse-exécutive)
2. [Audit Architecture (Tech Lead)](#2-audit-architecture)
3. [Audit Sécurité (Security Engineer)](#3-audit-sécurité)
4. [Audit Frontend (Frontend Dev)](#4-audit-frontend)
5. [Audit Backend Rust (Rust Dev)](#5-audit-backend-rust)
6. [Audit QA / Tests (QA Engineer)](#6-audit-qa--tests)
7. [Audit DevOps (DevOps)](#7-audit-devops)
8. [Plan d'action consolidé](#8-plan-daction-consolidé)

---

## 1. Synthèse exécutive

### Métriques clés

| Métrique | Valeur |
|----------|--------|
| LOC Rust (hors tests) | ~3 100 |
| LOC Tests Rust | ~1 570 |
| Tests Rust | 103 |
| LOC React (hors tests) | ~4 680 |
| Tests Frontend (Vitest) | 153 |
| Scénarios BDD Cucumber | ~30 |
| Tests E2E WebdriverIO | 5 |
| **Total tests** | **~291** |
| Composants React | 18 |
| Modules Rust | 13 |
| Vulnérabilités npm (High) | 3 (devDependencies) |
| Pipeline CI/CD | `.github/workflows/ci.yml` |

### Verdict global

Le projet est **bien architecturé** avec une séparation claire des responsabilités, une bonne couverture de tests (0.8 ratio tests/code Rust), et une maturité sécuritaire notable (module `security.rs` dédié, validation systématique aux frontières IPC). Les principaux risques sont :

- ~~**Sécurité** : constantes de validation définies mais non déployées~~ — **DONE** : `validate_text_input` déployé sur tous les endpoints, `MAX_TERMINAL_WRITE_LEN` appliqué dans `write_terminal`
- **Stabilité** : race condition dans le squad monitoring (polling 2s au lieu d'event-driven)
- ~~**Build** : le build release échouera (icônes manquantes, identifier non conforme)~~ — **DONE** : `bundle.icon` et `identifier` corrigés
- **Qualité** : composants monolithiques (`TerminalPane.jsx` = 589 lignes, `App.jsx` = 503 lignes)
- ~~**CI/CD** : aucun pipeline automatisé~~ — **DONE** : `.github/workflows/ci.yml` créé

### Points forts

- Architecture modulaire propre (stores Rust séparés des wrappers Tauri)
- Module `security.rs` avec ADR documenté (formalisé dans `docs/adr/001-security-path-validation.md`)
- Écriture atomique pour la persistance (tmp + rename)
- TerminalBusProvider event-bus élégant côté React
- Pattern `cancelled` flag compatible React StrictMode
- 291 tests avec nommage en français (Given/When/Then)
- Design tokens centralisés
- Capabilities Tauri minimales + CSP restrictif
- Aucun secret dans le code
- `validate_text_input` déployé sur tous les endpoints sensibles
- `allowed_base()` centralisé (plus de duplication)
- `HashMap<Uuid, Terminal>` pour les lookups O(1)
- Pipeline CI/CD fonctionnel
- ESLint configuré
- ADR formalisées dans `docs/adr/`

---

## 2. Audit Architecture

**Auditeur** : Tech Lead

### BLOQUANT

#### A-B1. Race condition dans `start_squad` — polling 2s au lieu d'event-driven

**Fichier** : `src-tauri/src/squads.rs:301-354`

Le monitoring des tâches squad utilise `tokio::time::sleep(Duration::from_secs(2))` alors que `TerminalExitNotifier` existe dans `state.rs:18-39` et est signalé dans `terminal.rs:374` à l'EOF, mais **jamais consommé** dans `squads.rs`.

De plus, les tâches dépendantes de profondeur 3+ ne seront jamais démarrées car le monitoring ne lance pas de nouvelle coroutine pour les tâches suivantes.

**Fix** : Remplacer le polling par `state.terminal_exit_notifier.wait().await` et lancer une coroutine de monitoring par tâche spawnée.

### MAJEUR

| ID | Problème | Fichier | Impact |
|----|----------|---------|--------|
| A-M1 | `start_squad` monolithique (100+ lignes), impossible à tester | `squads.rs:262-365` | Testabilité |
| ~~A-M2~~ | ~~`allowed_base` dupliqué 11 fois (violation DRY)~~ — **DONE** : centralisé via `security::allowed_base()` | `security.rs:53-55` | ~~Maintenabilité~~ |
| ~~A-M3~~ | ~~`Vec<Terminal>` avec recherche O(n) au lieu de `HashMap<Uuid, Terminal>`~~ — **DONE** : migré vers `HashMap<Uuid, Terminal>` (voir ADR-003) | `state.rs:91` | ~~Scalabilité~~ |
| A-M4 | `TerminalPane.jsx` = 589 lignes, 14 `useState`, 11 `useRef`, 4 `useEffect` | `src/components/TerminalPane.jsx` | Maintenabilité |
| A-M5 | `App.jsx` = 503 lignes, gère navigation + formulaire + raccourcis + modale | `src/App.jsx` | Maintenabilité |
| ~~A-M6~~ | ~~`validate_text_input` défini dans `security.rs` mais jamais appelé sur plusieurs endpoints~~ — **DONE** : déployé sur `rename_terminal`, `send_message`, `git_commit`, `context_set`, `health_check`, `squads` | Multiples fichiers | ~~Sécurité~~ |
| A-M7 | `main.rs` = une seule fonction `main()` de 200 lignes (setup + scheduler + events) | `src-tauri/src/main.rs` | Testabilité |

### MINEUR

| ID | Problème | Fichier |
|----|----------|---------|
| A-m1 | Duplication STYLES dans chaque composant React | Tous les composants |
| A-m2 | Incohérence `display:none` (permanent) vs montage conditionnel | `App.jsx:388-465` |
| A-m3 | `TerminalExitNotifier` = code mort (défini, signalé, jamais consommé) | `state.rs:18-39` |
| A-m4 | Timeline limitée à 100 événements sans pagination | `timeline.rs:7` |
| A-m5 | Wrappers Tauri `#[cfg(not(test))]` = jamais testés | Tous les modules Rust |
| A-m6 | `extract_commit_hash` = exactement 7 chars hex (fragile sur gros repos) | `git.rs:54-68` |
| A-m7 | Couleurs hardcodées malgré l'existence des tokens | Multiples composants |

### SUGGESTIONS

| ID | Proposition |
|----|-------------|
| A-S1 | Générer types TypeScript depuis Rust via `ts-rs` ou `specta` (type-safe IPC) |
| A-S2 | Migrer inline styles vers CSS modules |
| A-S3 | Déplacer `validate_prog` de `health.rs` vers `security.rs` |
| ~~A-S4~~ | ~~Créer dossier `docs/adr/` pour les décisions d'architecture~~ — **DONE** : 3 ADR formalisées |

---

## 3. Audit Sécurité

**Auditeur** : Security Engineer

### HAUTE

| ID | Vulnérabilité | Fichier:Ligne | OWASP | Fix |
|----|--------------|---------------|-------|-----|
| ~~S-H1~~ | ~~`write_terminal` sans limite de taille~~ — **DONE** : `MAX_TERMINAL_WRITE_LEN` appliqué dans `terminal.rs:204-208` | `terminal.rs:204` | A03 | ~~Corrigé~~ |
| S-H2 | 3 vulnérabilités High dans devDependencies npm | `package.json` | A06 | `npm audit fix` |

### MOYENNE

| ID | Vulnérabilité | Fichier:Ligne | OWASP | Fix |
|----|--------------|---------------|-------|-----|
| S-M1 | `build_command` utilise `sh -c` sur Linux — injection possible si `validate_prog` est contourné | `terminal.rs:508-511` | A03 | Split en tokens + `execvp` direct sans shell intermédiaire |
| ~~S-M2~~ | ~~`context_set` — `value` non validée avec `validate_text_input`~~ — **DONE** : `validate_text_input` sur key, namespace et value dans `context.rs:122-124` | `context.rs:122-124` | A03 | ~~Corrigé~~ |
| ~~S-M3~~ | ~~`git_commit` — message non validé~~ — **DONE** : `validate_text_input(&message, ..., MAX_COMMIT_MSG_LEN)` dans `git.rs:358` | `git.rs:358` | A03 | ~~Corrigé~~ |
| S-M4 | Feature `devtools` activée par défaut en release (surface d'attaque élargie) | `Cargo.toml:17` | A05 | Conditionner à `#[cfg(debug_assertions)]` |

### BASSE

| ID | Vulnérabilité | Fichier |
|----|--------------|---------|
| S-B1 | `allowed_base = C:\` couvre tout le système de fichiers | Tous les endpoints |
| S-B2 | Données persistées en clair (`data/supervisor-data.json`) | `persistence.rs:104-112` |
| S-B3 | `validate_prog` n'interdit pas les guillemets | `health.rs:71` |
| S-B4 | TOCTOU potentiel dans `start_squad` (read lock → write lock) | `squads.rs:268-269` |

### INFO (bonnes pratiques observées)

- Aucun secret hardcodé dans le code
- Commandes git construites avec `Command::new("git").args([...])` (pas d'interpolation)
- UUID validés systématiquement avec `Uuid::parse_str`
- Pas de `eval()`, `innerHTML`, `dangerouslySetInnerHTML` dans le frontend
- CSP : `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'`
- Capabilities Tauri minimales (`core:default` uniquement)
- `windows_subsystem = "windows"` en release (pas de fuite de logs console)
- Écriture atomique pour la persistance (tmp + rename)

---

## 4. Audit Frontend

**Auditeur** : Frontend Dev

### BLOQUANT

| ID | Problème | Fichier:Ligne |
|----|----------|---------------|
| F-B1 | `useEffect` principal de 150 lignes avec dépendances incomplètes (intentionnel mais non documenté) | `TerminalPane.jsx:275-439` |
| F-B2 | `killedRef` déclaré **après** le `useEffect` qui l'utilise — fragile à toute réorganisation | `TerminalPane.jsx:426 + 472` |
| F-B3 | `TerminalPane.jsx` = 589 lignes, responsabilité excessive (SRP violé) | `TerminalPane.jsx` |

### MAJEUR

| ID | Problème | Fichier |
|----|----------|---------|
| F-M1 | Raccourcis clavier avec closure potentiellement stale | `App.jsx:262` |
| F-M2 | Polling `setInterval` sans pause quand onglet en arrière-plan, sans backoff | `TimelineView.jsx:103`, `AnalyticsView.jsx:108` |
| F-M3 | Comparaison delta fragile (vérifie seulement 1er élément + taille) | `TimelineView.jsx:91-94` |
| F-M4 | Pattern affichage d'erreur inline copié-collé dans 5 composants | `ConflictsView`, `TimelineView`, `AnalyticsView`, `HealthPanel`, `ContextPanel` |
| F-M5 | Couleurs hardcodées hors du système de tokens (30+ occurrences) | Multiples fichiers |
| F-M6 | Incohérence mount permanent vs conditionnel — `MessagesPanel` perd son listener quand démonté | `App.jsx:388-465`, `MessagesPanel.jsx:141-155` |
| F-M7 | `MessagesPanel` perd les messages entrants quand la vue n'est pas active | `MessagesPanel.jsx` |

### MINEUR

| ID | Problème | Fichier |
|----|----------|---------|
| F-m1 | `quickReplyInputRef` déclaré mais jamais lu | `TerminalPane.jsx:231` |
| F-m2 | `readSettings()` dupliqué entre `App.jsx` et `SettingsView.jsx` | `App.jsx:162`, `SettingsView.jsx` |
| F-m3 | `onRemove` non mémoïsé dans App → re-renders inutiles de TerminalGrid | `App.jsx:288` |
| F-m4 | Styles dynamiques `STYLES.status()` recréés à chaque render | `TerminalPane.jsx:46-64` |
| F-m5 | Modal d'aide sans focus trap clavier | `App.jsx:470` |
| F-m6 | Aucun `data-testid` sur les éléments interactifs | Tous les composants |
| F-m7 | Pas de debounce sur soumission Enter (double-appui possible) | `ContextPanel`, `HealthPanel` |

### SUGGESTIONS

| ID | Proposition |
|----|-------------|
| F-S1 | Créer hook `useTauriQuery(command, args)` — encapsule chargement, erreur, polling |
| F-S2 | Extraire `duration()` / `avgDuration()` dans `src/utils/time.js` |
| F-S3 | Rendre `WAITING_PATTERNS` configurables via Settings |
| F-S4 | Supporter un thème clair via tokens + React Context |

### Accessibilité (a11y)

- **Bien** : `aria-label` sur inputs/boutons, `role="tablist"/"tab"/"dialog"`, `aria-live="polite"` sur ActivityFeed
- **Manque** : focus trap dans la modale, contraste `textDimmer` (#666) sur fond sombre potentiellement insuffisant (ratio ~3.1:1, WCAG AA exige 4.5:1)

---

## 5. Audit Backend Rust

**Auditeur** : Rust Dev

### BLOQUANT

| ID | Problème | Fichier:Ligne |
|----|----------|---------------|
| R-B1 | `_guard` du logger non-blocking peut être optimisé par le compilateur (underscore prefix) | `main.rs:32` |
| R-B2 | Race condition `start_squad` — polling 2s, `TerminalExitNotifier` jamais utilisé | `squads.rs:311-354` |
| R-B3 | `start_squad` ne valide pas commandes/répertoires des tâches (validation contournée si état restauré) | `squads.rs:262-365` |

### MAJEUR

| ID | Problème | Fichier:Ligne |
|----|----------|---------------|
| ~~R-M1~~ | ~~`validate_path("")` accepté silencieusement~~ — **DONE** : chemin vide retourne erreur explicite (`security.rs:83-85`) | `security.rs:83-85` |
| R-M2 | `extract_commit_hash` rigide sur 7 chars (casse sur gros dépôts) | `git.rs:54-68` |
| R-M3 | Pas de validation `interval_secs` dans `add_health_check` — 0 cause une boucle infinie | `health.rs:42-56` |
| R-M4 | `on_window_event` acquiert 2 locks (writers → PTY_MASTERS) — ordre non documenté | `main.rs:129-155` |
| R-M5 | `read_pty_output` peut accumuler `residual` indéfiniment (binaire brut) | `terminal.rs:375-385` |

### MINEUR

| ID | Problème | Fichier |
|----|----------|---------|
| ~~R-m1~~ | ~~`allowed_base` dupliqué 10 fois (DRY)~~ — **DONE** : centralisé via `security::allowed_base()` | `security.rs:53-55` |
| R-m2 | `TerminalExitNotifier` = code mort | `state.rs:18-39` |
| R-m3 | `history.remove(0)` est O(n) — `VecDeque` serait idiomatique | `context.rs:51` |
| R-m4 | `#[cfg(not(test))]` sur modules entiers — fonctions pures non testables | `main.rs:14-17`, `lib.rs:16-17` |
| R-m5 | `get_conflicts()` alloue un `HashMap` dans le hot path (`read_pty_output`) | `locks.rs:75-95` |
| R-m6 | `parking_lot` et `std::sync` mélangés sans documentation | `state.rs`, `terminal.rs:7` |
| R-m7 | `save_state` "async" fait du I/O synchrone (`std::fs::write`) | `persistence.rs:98-128` |
| R-m8 | Validation injection dans `persistence.rs` diverge de `validate_prog` | `persistence.rs:162-163` |

### SUGGESTIONS

| ID | Proposition |
|----|-------------|
| R-S1 | `#[serde(rename_all = "camelCase")]` sur les structs IPC |
| R-S2 | `tokio` features `["full"]` → features minimales (compile time + taille binaire) |
| R-S3 | Extraire fonctions pures dans `terminal_core.rs` pour testabilité |
| R-S4 | `extract_file_activities` patterns hardcodés — documenter ou rendre configurable |

---

## 6. Audit QA / Tests

**Auditeur** : QA Engineer

### Couverture actuelle

| Catégorie | Fichiers | Tests | Verdict |
|-----------|----------|-------|---------|
| Frontend Vitest | 15 | 129 | **Bonne** — couverture 1:1 composants/tests |
| Backend Rust | 11 modules | 111 | **Excellente** — sécurité, cycles, concurrence |
| BDD Cucumber | 8 features | ~30 scénarios | **Bonne** — tous les domaines couverts |
| E2E WebdriverIO | 1 fichier | 5 | **Minimale** — terminaux seulement |

### Zones excellentes

- `security.rs` : 18 tests couvrant path traversal, null bytes, URL encoding, contrôle chars
- `squads.rs` : 17 tests couvrant cycles, dépendances, statuts
- `health.rs` : 17 tests couvrant CRUD + validation injection (10 chars dangereux)
- `useTerminalBus` : 6 tests couvrant routage, exit, conflict, buffering
- Mocks centralisés dans `setup.js` : 32 commandes mockées, reset entre tests

### Gaps critiques

| Priorité | Gap | Action | Fichier cible |
|----------|-----|--------|---------------|
| **HAUTE** | `spawn_terminal` non testé en Rust (fonction la plus critique) | Tests de validation d'arguments | `terminal.rs` |
| **HAUTE** | `maxTerminals` non testé en frontend | Test spawn au-delà de la limite | `App.test.jsx` |
| **HAUTE** | `killAllTerminals` non testé | Test spawn 2 + Kill All = grille vide | `App.test.jsx` |
| **HAUTE** | Persistance au démarrage non testée | Test `list_terminals` restaure au montage | `App.test.jsx` |
| **HAUTE** | Warnings `act()` sur `SquadsView`/`ConflictsView` dans contexte App | Wrapper assertions async dans `act()` | `App.test.jsx` |
| MOYENNE | Raccourcis Alt+6 à Alt+9 non testés | Compléter tests raccourcis | `App.test.jsx` |
| MOYENNE | `git_commit` non testé en frontend | Test commit dans GitDiffPanel | `GitDiffPanel.test.jsx` |
| MOYENNE | Feature BDD manquante pour Settings | Écrire `features/settings.feature` | Nouveau fichier |
| MOYENNE | Feature BDD manquante pour GitDiff | Écrire `features/git.feature` | Nouveau fichier |
| MOYENNE | ConflictsView — conflits réels non mockés | Mocker `get_conflicts` avec holders | `ConflictsView.test.jsx` |
| BASSE | Test fragile `WAITING_PATTERNS.length === 10` | Remplacer par test fonctionnel | `TerminalPane.test.jsx` |
| BASSE | `persistence.rs` — round-trip fichier non testé | Test avec tempdir | `persistence.rs` |
| BASSE | `timeline.rs` — couverture minimale (4 tests) | Tests limites (100 events, types) | `timeline.rs` |

---

## 7. Audit DevOps

**Auditeur** : DevOps

### P0 — BLOQUANT (le build release échoue)

| ID | Problème | Fichier | Fix |
|----|----------|---------|-----|
| ~~D-P0-1~~ | ~~`bundle.icon: []` — aucune icône = build release KO~~ — **DONE** | `tauri.conf.json:29` | ~~`"icon": ["icons/icon.ico"]` configuré~~ |
| ~~D-P0-2~~ | ~~`identifier: "dev.claude-supervisor"` — tiret non conforme pour MSI/NSIS~~ — **DONE** | `tauri.conf.json:5` | ~~Corrigé en `"dev.claude.supervisor"`~~ |

### P1 — CRITIQUE

| ID | Problème | Fix |
|----|----------|-----|
| ~~D-P1-1~~ | ~~**Aucun pipeline CI/CD**~~ — **DONE** | ~~`.github/workflows/ci.yml` créé~~ |
| ~~D-P1-2~~ | ~~**Pas d'ESLint** pour le frontend~~ — **DONE** | ~~`eslint.config.js` configuré~~ |
| D-P1-3 | **`cargo-audit` non installé** | `cargo install cargo-audit` + intégrer CI |
| D-P1-4 | **Pas de `.env.example`** | Créer avec variables documentées |

### P2 — IMPORTANT

| ID | Problème | Fix |
|----|----------|-----|
| D-P2-1 | 3 vulns High dans devDependencies (WebdriverIO, serialize-javascript) | `npm audit fix` ou montée de version |
| ~~D-P2-2~~ | ~~`bundle.targets: "all"` génère des formats inutiles sur Windows~~ — **DONE** | ~~Restreint à `["msi", "nsis"]`~~ |
| D-P2-3 | Pas de `[profile.release]` dans Cargo.toml (LTO, strip, opt-level) | Ajouter pour réduire la taille binaire |
| D-P2-4 | `tokio features = ["full"]` tire tout tokio | Réduire aux features nécessaires |
| ~~D-P2-5~~ | ~~Pas de `CHANGELOG.md`~~ — **DONE** | ~~`CHANGELOG.md` créé~~ |
| ~~D-P2-6~~ | ~~`coverage/` absent du `.gitignore`~~ — **DONE** | ~~Ajouté~~ |
| D-P2-7 | Chemin utilisateur hardcodé dans `run-dev.bat` | Utiliser `%USERPROFILE%` |

### P3 — MINEUR

| ID | Problème | Fix |
|----|----------|-----|
| D-P3-1 | Scripts npm manquants : `lint`, `clean`, `release` | Ajouter dans package.json |
| D-P3-2 | Pas de code signing Windows | Configurer certificat + timestamp |
| D-P3-3 | Versions npm non pinées (`^2`, `^18`) | Utiliser `~` ou versions exactes |

---

## 8. Plan d'action consolidé

### Phase 1 — Corrections critiques (1-2 jours)

| # | Action | Agent | Effort | Impact |
|---|--------|-------|--------|--------|
| ~~1~~ | ~~Ajouter validation taille dans `write_terminal` (`MAX_TERMINAL_WRITE_LEN`)~~ — **DONE** | `rust-dev` | 15 min | Sécurité |
| ~~2~~ | ~~Déployer `validate_text_input` sur `context_set`, `git_commit`, `rename_terminal`, `send_message`~~ — **DONE** | `rust-dev` | 30 min | Sécurité |
| ~~3~~ | ~~Corriger `bundle.icon` et `identifier` dans `tauri.conf.json`~~ — **DONE** | `devops` | 10 min | Build |
| 4 | Désactiver `devtools` par défaut en release | `rust-dev` | 10 min | Sécurité |
| 5 | Ajouter validation `interval_secs >= 5` dans `add_health_check` | `rust-dev` | 10 min | Stabilité |
| 6 | Valider commandes/répertoires dans `start_squad` (pas seulement `create_squad`) | `rust-dev` | 20 min | Sécurité |
| 7 | Déplacer `killedRef` avant le `useEffect` dans `TerminalPane.jsx` | `frontend-dev` | 5 min | Robustesse |
| 8 | `npm audit fix` pour les devDependencies | `devops` | 15 min | Sécurité |

> **Progression Phase 1** : 3/8 actions terminées (items 1, 2, 3). Restent : 4 (devtools), 5 (interval_secs), 6 (start_squad), 7 (killedRef), 8 (npm audit).

### Phase 2 — Qualité et maintenabilité (3-5 jours)

| # | Action | Agent | Effort |
|---|--------|-------|--------|
| ~~9~~ | ~~Extraire `security::allowed_base()` — supprimer les 11 duplications~~ — **DONE** | `rust-dev` | 1h |
| 10 | Remplacer polling 2s par `TerminalExitNotifier` dans `start_squad` | `rust-dev` | 2h |
| 11 | Décomposer `TerminalPane.jsx` → `useTerminalLifecycle`, `TerminalHeader`, `QuickReply` | `frontend-dev` | 4h |
| ~~12~~ | ~~Créer pipeline CI/CD (`.github/workflows/ci.yml`)~~ — **DONE** | `devops` | 2h |
| 13 | Monter `MessagesPanel` en permanent (comme `ConflictsView`) | `frontend-dev` | 30 min |
| 14 | Migrer couleurs hardcodées vers `tokens.js` (30+ occurrences) | `frontend-dev` | 2h |
| 15 | Borner `residual` dans `read_pty_output` (max 16 octets) | `rust-dev` | 30 min |
| 16 | Extraire fonctions pures dans `terminal_core.rs` (testabilité) | `rust-dev` | 2h |
| 17 | Ajouter `[profile.release]` + réduire features tokio | `devops` | 30 min |

### Phase 3 — Tests manquants (2-3 jours)

| # | Action | Agent | Effort |
|---|--------|-------|--------|
| 18 | Tests `App.test.jsx` : maxTerminals, killAll, persistance, raccourcis Alt+6-9 | `qa-engineer` | 2h |
| 19 | Test validation arguments `spawn_terminal` en Rust | `qa-engineer` | 1h |
| 20 | Tests interaction ConflictsView (conflits réels), GitDiffPanel (commit) | `qa-engineer` | 2h |
| 21 | Fixer warnings `act()` dans App.test.jsx | `qa-engineer` | 1h |
| 22 | Features BDD : `settings.feature`, `git.feature` | `qa-engineer` | 3h |
| 23 | Tests `persistence.rs` round-trip fichier avec tempdir | `qa-engineer` | 1h |

### Phase 4 — Améliorations (nice-to-have)

| # | Action | Agent | Effort |
|---|--------|-------|--------|
| 24 | Générer types TypeScript IPC via `ts-rs` ou `specta` | `tech-lead` | 4h |
| 25 | Décomposer `App.jsx` → `AppHeader`, `AppSidebar`, `HelpModal` | `frontend-dev` | 3h |
| 26 | Hook `useTauriQuery` (chargement, erreur, polling unifié) | `frontend-dev` | 2h |
| 27 | State management global (Zustand ou useReducer + Context) | `frontend-dev` | 4h |
| ~~28~~ | ~~`Vec<Terminal>` → `HashMap<Uuid, Terminal>`~~ — **DONE** (voir ADR-003) | `rust-dev` | 2h |
| 29 | Remplacer `sh -c` par split tokens + `execvp` sur Linux | `rust-dev` | 2h |
| 30 | Buffer PTY circulaire côté Rust (données perdues si onglet inactif) | `rust-dev` | 4h |
| 31 | Support thème clair via tokens + React Context | `frontend-dev` | 4h |
| 32 | Git discard + git push dans GitDiffPanel | `rust-dev` + `frontend-dev` | 4h |
| ~~33~~ | ~~Installer ESLint~~ + rustfmt.toml + scripts lint — **PARTIELLEMENT DONE** (ESLint configuré, rustfmt.toml reste à faire) | `devops` | 2h |
| ~~34~~ | ~~CHANGELOG.md + convention de release~~ — **DONE** | `devops` | 1h |
| 35 | Polling intelligent (pause arrière-plan + backoff erreur) | `frontend-dev` | 2h |
| 36 | Focus trap dans la modale d'aide | `frontend-dev` | 1h |
| 37 | `data-testid` sur tous les éléments interactifs | `frontend-dev` | 2h |
| ~~38~~ | ~~Dossier `docs/adr/` pour les décisions d'architecture~~ — **DONE** (3 ADR formalisées) | `tech-lead` | 1h |

---

## Annexe — Récapitulatif par sévérité

| Sévérité | Nb total | Répartition |
|----------|----------|-------------|
| **Bloquant** | 8 | Archi: 1, Sécu: 0, Frontend: 3, Rust: 3, DevOps: 2 |
| **Haute/Critique** | 8 | Sécu: 2, QA: 5, DevOps: 4 |
| **Majeur** | 22 | Archi: 7, Sécu: 4, Frontend: 7, Rust: 5 |
| **Mineur** | 23 | Archi: 7, Frontend: 7, Rust: 8, DevOps: 3 |
| **Suggestion** | 14 | Archi: 4, Frontend: 4, Rust: 4, DevOps: 0 |
| **Total** | **75** | |

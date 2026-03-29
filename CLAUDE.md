# Claude Supervisor — Guide pour Claude Code

## Stratégie de tests

### Philosophie TDD/BDD
- **TDD** : écrire le test avant le code pour toute nouvelle fonction logique
- **BDD** : décrire les fonctionnalités en langage naturel (français) via Cucumber avant d'implémenter
- **Non-régression** : chaque bug fixé doit avoir un test qui aurait détecté la régression

### Commandes de test
```bash
npm test                        # Tests unitaires frontend (Vitest) — rapide, sans Tauri
npm run test:watch              # Mode watch Vitest
npm run test:backend            # Tests unitaires Rust (cargo test)
npm run test:e2e                # E2E WebdriverIO Mocha (nécessite build debug + msedgedriver)
npm run test:bdd                # E2E BDD Cucumber (nécessite build debug + msedgedriver)
```

### Quand écrire quel type de test

| Situation | Type de test | Fichier |
|-----------|-------------|---------|
| Nouvelle fonction Rust pure (ex: `build_command`) | Unitaire Rust `#[test]` | `src-tauri/src/<module>.rs` → bloc `#[cfg(test)]` |
| Nouveau composant React | Unitaire frontend | `src/test/<Composant>.test.jsx` |
| Nouveau comportement utilisateur | BDD Cucumber | `features/<domaine>.feature` + step definitions |
| Bug fixé | Non-régression unitaire ou E2E | Test qui aurait détecté le bug |
| Intégration Tauri IPC | Mock dans `src/test/setup.js` | Ajouter case dans `mockInvoke` |

### Règles

1. **Avant tout fix** : écrire un test qui reproduit le bug (il doit échouer en rouge), puis fixer
2. **Avant toute feature** : écrire le scénario Cucumber en `.feature`, puis implémenter
3. **Toujours** : `npm test` et `npm run test:backend` doivent passer avant de considérer le travail terminé
4. **Nommage** : tests en français, style Given/When/Then même dans les tests Vitest (`describe`/`it`)
5. **Mocks** : ne pas mocker ce qu'on ne possède pas — utiliser les mocks Tauri dans `setup.js`

### Structure des tests
```
src/
  test/
    setup.js              # Mocks Tauri globaux (invoke, listen, xterm)
    App.test.jsx          # Tests unitaires/intégration React
    <Composant>.test.jsx  # Un fichier par composant testé

features/
  terminal.feature        # Scénarios BDD en français
  step-definitions/
    terminal.steps.js     # Implémentation des steps

e2e/
  terminal.spec.js        # Tests E2E Mocha WebdriverIO

src-tauri/src/
  state.rs                # → bloc #[cfg(test)] en bas du fichier
  terminal.rs             # → bloc #[cfg(test)] en bas du fichier
```

## Architecture

### Stack
- **Frontend** : React 18 + Vite + xterm.js
- **Backend** : Rust + Tauri v2 + portable-pty (ConPTY Windows)
- **IPC** : `invoke()` pour les commandes, `listen()` pour les événements PTY

### Points critiques
- `pair.master` (PTY) doit rester en vie → stocké dans `PTY_MASTERS` static
- Les listeners Tauri (`listen()`) sont async → utiliser le pattern `cancelled` flag pour éviter les listeners fantômes avec React StrictMode
- `resize_terminal` doit appeler `master.resize()` — ne jamais laisser en no-op

### Lancement en dev
```bash
run-dev.bat   # Windows — tue le port 5173 orphelin puis lance tauri dev
```

---

## Règles d'équipe — Best Practices

### Code

| Principe | Règle |
|----------|-------|
| **SOLID** | Chaque module/composant a une seule responsabilité. Étendre sans modifier. Dépendre des abstractions. |
| **YAGNI** | Ne pas abstraire ou généraliser pour des cas hypothétiques. Écrire le code minimum qui résout le problème. |
| **KISS** | Favoriser la solution la plus simple. La complexité doit être justifiée par un besoin réel. |
| **DRY** | Éviter la duplication de logique — pas de copier-coller. Mais pas d'abstraction prématurée non plus. |
| **No magic** | Pas de valeurs numériques hardcodées sans constante nommée. Pas de comportements implicites. |

### Git

- **Commits atomiques** : un commit = un changement logique cohérent
- **Convention de message** : `type(scope): description` — types : `feat`, `fix`, `refactor`, `test`, `docs`, `chore`
- **Jamais committer** : `.env`, secrets, binaires compilés, `node_modules`
- **Branches** : `feat/nom-feature`, `fix/nom-bug`, `chore/tâche` — toujours depuis `main` à jour
- **Pas de self-merge** : toute PR doit être reviewée par au moins un autre agent/développeur

### Revue de code

- **Comprendre avant de critiquer** : lire le contexte (issue, user story) avant de reviewer
- **Suggestions, pas d'ordres** : "Je suggère X car Y" plutôt que "Fais X"
- **Pas de bike-shedding** : ne pas bloquer sur le style si un linter peut l'automatiser
- **Sécurité non négociable** : path traversal, injection, secrets — bloquer systématiquement
- **Tests obligatoires** : pas de merge sans tests pour le code ajouté

### API Design

- **REST sémantique** : noms pluriels, verbes HTTP corrects (GET/POST/PUT/PATCH/DELETE)
- **Codes HTTP précis** : 400 (input), 401 (non auth), 403 (non autorisé), 404 (non trouvé), 409 (conflit), 429 (rate limit)
- **Validation à la frontière** : toujours valider les inputs en entrée de contrôleur
- **Pas de logique dans les routes** : déléguer aux services
- **Erreurs descriptives** : `{ "error": "message clair" }` — jamais une stack trace en production

### Sécurité (non négociable)

- **Path traversal** : résoudre et valider tous les chemins contre la base autorisée
- **Injection** : `execFile()` avec tableau d'args, jamais `exec()` avec interpolation
- **Secrets** : jamais dans le code, jamais dans les logs, toujours dans `.env` (non commité)
- **Moindre privilège** : n'exposer que les commandes Tauri strictement nécessaires
- **Audit** : `npm audit` + `cargo audit` à chaque release

### Performance

- **Mesurer avant d'optimiser** : profiler d'abord, optimiser ensuite
- **Pas de re-render inutile** : vérifier les dépendances des `useEffect`
- **Buffers bornés** : le buffer PTY est limité à 50KB — ne pas dépasser
- **Debounce les écritures** : JsonStore à 500ms, resize à 16ms minimum
- **Cache avec TTL** : les diffs Git sont cachés 5s — invalider explicitement si besoin

### Equipe et collaboration

- **Escalade rapide** : si bloqué >30min, escalader plutôt que de tourner en rond
- **Contexte partagé** : toute décision technique structurante va dans `supervisor_set_context`
- **Pas de décision silencieuse** : les changements d'architecture sont documentés (ADR)
- **Bienveillance** : les erreurs sont des opportunités d'amélioration, pas des fautes

---

## Agents disponibles

| Agent | Rôle | Quand l'invoquer |
|-------|------|-----------------|
| `orchestrator` | Planification + séquençage multi-agents | Objectif complexe multi-phases |
| `coordinator` | Locks, conflits, messagerie runtime | Agents en parallèle sur fichiers partagés |
| `product-owner` | User stories, backlog, acceptance criteria | Définir/clarifier une feature |
| `tech-lead` | Architecture, code review, ADR | Décision technique structurante, review PR |
| `frontend-dev` | React, xterm.js, composants UI | Tout travail dans `src/` |
| `backend-dev` | Express API, WebSocket, services | Tout travail sur les API et services |
| `rust-dev` | Tauri, PTY, code système | Tout travail dans `src-tauri/` |
| `qa-engineer` | TDD, BDD, Cucumber, Vitest | Écrire des tests, reproduire des bugs |
| `devops` | Build, CI/CD, packaging, release | Build Tauri, pipeline CI, release |
| `security-engineer` | Audit OWASP, sécurité, vulnérabilités | Audit pré-release, code sensible |

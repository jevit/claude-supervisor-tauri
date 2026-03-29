> **ARCHIVE** -- Ce document decrit l'architecture Express/WebSocket originale, remplacee par Tauri v2.
> Il est conserve uniquement pour reference historique. L'architecture actuelle utilise un backend Rust
> natif avec IPC Tauri (invoke/listen) et ConPTY pour les terminaux. Il n'y a plus de serveur Express,
> plus de WebSocket, et plus de port 3001.

---

> **Document historique** -- Cette specification decrit une architecture Express/WebSocket (port 3001) qui n'est PAS celle du projet actuel. Le projet reel est une application Tauri avec backend Rust. Ce fichier est conserve pour reference historique uniquement.

# Fonctionnalites -- Claude Supervisor

Liste exhaustive des fonctionnalites de l'application, issue de l'exploration du code source.

---

## Frontend (Dashboard React -- port 3000)

### `/terminals` -- Terminaux PTY
- Lancer/stopper/renommer/tuer des terminaux Claude Code
- Layouts en grille : 1x1, 1x2, 2x1, 2x2, 2x3
- Affichage xterm.js avec couleurs ANSI temps reel
- Badges de statut : running, idle, exited, ghost (session interrompue)
- Restauration de sessions ghost (resume)
- Detection d'attente : signal quand le terminal attend une action utilisateur
- Badge modele (Opus/Sonnet/Haiku) + tag couleur
- Sparkline d'activite (60s, 12 buckets x 5s)
- Overlay de reponse rapide (quick-reply)
- Envoi de texte au terminal (`sendTerminalInput`)

### Git Diff (panneau par terminal)
- Vue unifiee ou cote-a-cote
- Arbre de fichiers avec badges S/M/D/? (staged/modified/deleted/untracked)
- Stage, Unstage, Discard (avec confirmation 2 clics), Stage All, Commit
- Chargement a la demande des diffs (lazy-load)
- Cache des diffs (TTL 5s)
- Feed d'activite : detecte les ecritures de fichiers par Claude (Write/Edit/MultiEdit)

### `/conflicts` -- Conflits
- Vue globale des fichiers modifies par plusieurs sessions
- Heatmap de conflits (orange -> rouge selon le nombre de sessions)
- Tableau des locks actifs + bouton force-release
- Envoi de notifications aux sessions impliquees

### `/context` -- Contexte partage
- Store cle-valeur inter-sessions (lecture/ajout/edition/suppression)
- Regroupement par namespace
- Historique des versions par entree + restauration
- Auto-injection dans les prompts des nouveaux terminaux

### `/analytics` -- Metriques
- Compteurs actif/idle/erreur par session
- Graphiques Recharts : activite par heure, actions, squads, duree de vie
- KPIs : sessions totales, duree moyenne, taux de completion
- Detail par squad

### `/timeline` -- Journal d'evenements
- Feed unifie temps reel de tous les evenements
- Code couleur par type (session, terminal, squad, lock, contexte, messages, health)
- Filtres par type et source
- Limite d'evenements configurable

### `/squads` & `/squads/:id` -- Squads multi-agents
- Creer des squads avec graphes de dependances de taches
- Templates pre-configures (sauvegarde/restauration/import/export JSON)
- Detection de cycles dans les dependances
- Broadcast a tous les membres
- Retry d'un membre en erreur
- Support worktrees git isoles par membre
- Suivi de progression par membre

### `/agents` -- Sous-agents
- Historique des invocations de sous-agents
- Badges colores par type d'agent

### Settings
- Modele par defaut, limite terminaux, intervalles, repertoire worktrees
- Toggles de fonctionnalites (conflits, analytics, journal)
- Mode dangereux

### Navigation & UI globale
- Sidebar collapsible avec mini-timeline (15 derniers events)
- RecapPanel (compteurs actif/idle/deconnecte)
- ConnectionBanner (etat WebSocket)
- Toast notifications
- Raccourcis clavier : Alt+1-6 (navigation), Alt+T (nouveau terminal), `?` (aide), Esc (fermer)

---

## Backend API (Express -- port 3001)

### Terminaux (`/api/terminals`)
- CRUD complet des PTY (spawn, kill, rename, resize, resume)
- Sortie buffee (50KB rolling) + streaming WebSocket
- Rate limiting (10 spawns/min)
- Limite max terminaux configurable
- Injection contexte partage dans le prompt de demarrage
- Browsing systeme de fichiers + lecture fichiers (max 1MB)
- Protection traversee de chemins

### Git (`/api/git`)
- Diff complet (cache 5s) ou par fichier (lazy)
- Stage, Unstage, Discard, Stage All, Commit, Push
- Vue globale cross-sessions des fichiers modifies
- File d'attente de commits (FIFO, operations sequentielles)
- Log de commits, liste de branches

### Squads (`/api/squads`)
- CRUD squads + broadcast + retry membre
- Templates avec versioning

### Sessions (`/api/sessions`)
- Enregistrement/mise a jour/heartbeat
- Messages, injection de donnees, commandes
- Suivi des sous-agents invoques

### Locks (`/api/locks`)
- Acquisition/release de locks soft
- Force-release admin
- Detection conflits (>=2 holders)

### Contexte partage (`/api/context`)
- CRUD cle-valeur avec namespaces
- Historique + restauration de versions

### Messages (`/api/messages`)
- Routing inter-sessions
- Marquage lu/non-lu

### Health checks (`/api/health-checks`)
- Checks periodiques configurables (commande, cwd, intervalle, timeout)
- Declenchement manuel

### Surveillance d'environnement (`/api/env`)
- Watch de fichiers de config
- Historique des changements

### Autres endpoints
- `/api/timeline` -- journal filtrable par type et source
- `/api/conflicts` -- conflits + analyse forcee
- `/api/agents` -- liste des agents depuis `.claude/agents/`
- `/api/health` -- etat du serveur

---

## WebSocket (evenements temps reel)

| Sens | Exemples d'evenements |
|------|----------------------|
| Server -> Client | `terminal:output`, `terminal:spawned/exited/resumed/attention`, `session:*`, `file:activity`, `lock:acquired/released`, `conflict:detected`, `squad:*`, `context:updated`, `message:sent`, `health:check-*` |
| Client -> Server | `heartbeat`, `lock:request/release`, `message:send` |

---

## MCP (14 outils pour les sessions Claude Code)

| Categorie | Outils |
|-----------|--------|
| Statut | `supervisor_set_status`, `supervisor_set_thinking`, `supervisor_report_task` |
| Logs | `supervisor_log_action`, `supervisor_get_sessions` |
| Contexte | `supervisor_get_context`, `supervisor_set_context` |
| Locks | `supervisor_lock_file`, `supervisor_unlock_file` |
| Messages | `supervisor_send_message`, `supervisor_get_messages` |
| Conflits | `supervisor_get_conflicts` |
| Git | `supervisor_git_enqueue`, `supervisor_git_complete` |
| Sante | `supervisor_health_status` |

---

## CLI (`cli/session-reporter.js`)
- Connecte un terminal existant au supervisor via WebSocket
- Commandes interactives : `task`, `action`, `status`, `thinking`, `info`, `quit`
- Auto-reconnexion avec backoff exponentiel
- Heartbeat configurable
- Detection auto du nom de projet (git, package.json)
- Classe `SessionReporter` utilisable en API programmatique

## Hook (`hooks/post-tool-reporter.js`)
- Declenche apres chaque outil Claude Code (Read, Write, Edit, Bash...)
- Envoie automatiquement heartbeat + resume d'action au supervisor
- Detecte les invocations de sous-agents
- Generation d'un ID stable de session depuis le repertoire
- Resilient : supervisor optionnel, erreurs ignorees silencieusement

---

## Services backend cles

| Service | Role |
|---------|------|
| TerminalManager | Spawn/kill/resize PTY, buffer 50KB, persistence toutes les 30s |
| SquadManager | Orchestration multi-agents, graphe de dependances, worktrees |
| WsProtocol | Hub central broadcast, declenchement EventLog + ConflictDetector |
| EventLog | Journal unifie configurable (max 500 events par defaut) |
| FileLockManager | Locks soft, detection conflits, force-release |
| SharedContext | Cle-valeur + namespaces + historique versions |
| MessageBus | Routing inter-sessions avec suivi lu/non-lu |
| ConflictDetector | Detecte les fichiers modifies par >=2 sessions, calcul heatmap |
| HealthChecker | Checks periodiques configurables, historique des resultats |
| JsonStore | Persistance JSON debounced (500ms) + sauvegarde periodique |
| GitOrchestrator | File FIFO de commits pour operations sequentielles sures |
| WorktreeManager | Creation/nettoyage de worktrees git par membre de squad |
| EnvWatcher | Surveillance de fichiers de config, historique des changements |

---

## Persistance & Configuration

### Donnees persistees (`data/supervisor-data.json`)
- Metadonnees terminaux + buffers de sortie
- Etat des sessions
- Squads et templates
- Journal d'evenements
- Contexte partage et historique
- Messages inter-sessions
- Resultats health checks

### Configuration
- `.env` (backend) : `PORT`, `MAX_EVENTS`, `MAX_TERMINALS`, `ANTHROPIC_API_KEY`
- `.claude/settings.json` : CORS, token auth, modele par defaut, worktrees, regles de notification, feature toggles
- `.mcp.json` : configuration du serveur MCP

### Securite
- Protection traversee de chemins (path traversal)
- Authentification optionnelle par token (`X-Supervisor-Token`)
- CORS limite aux origines localhost par defaut
- Rate limiting sur le spawn de terminaux (10/min)
- Locks soft sans escalade de permissions

---

*Derniere mise a jour : 2026-03-28*

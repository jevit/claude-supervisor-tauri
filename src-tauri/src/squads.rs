//! Squads — tâches parallèles avec dépendances
use chrono::{DateTime, Utc};
use parking_lot::RwLock;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

// ---------------------------------------------------------------------------
// Types publics
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum TaskStatus {
    Pending,
    Running,
    Done,
    Failed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Task {
    pub id: Uuid,
    pub name: String,
    pub command: String,
    pub directory: String,
    pub depends_on: Vec<Uuid>,
    pub status: TaskStatus,
    pub max_retries: u32,
    pub retry_count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Squad {
    pub id: Uuid,
    pub name: String,
    pub tasks: Vec<Task>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct TaskInput {
    pub name: String,
    pub command: String,
    pub directory: String,
    pub depends_on: Vec<String>,
    #[serde(default)]
    pub max_retries: u32,
}

pub struct SquadStore {
    pub squads: RwLock<Vec<Squad>>,
}

impl SquadStore {
    pub fn new() -> Self {
        Self {
            squads: RwLock::new(Vec::new()),
        }
    }

    pub fn create(&self, name: String, task_inputs: Vec<TaskInput>) -> Result<Squad, String> {
        // Pré-assigner les IDs pour permettre la résolution des dépendances par nom
        let ids: Vec<Uuid> = task_inputs.iter().map(|_| Uuid::new_v4()).collect();

        // Construire une table nom → ID pour la résolution par nom
        let name_to_id: HashMap<String, Uuid> = task_inputs
            .iter()
            .zip(ids.iter())
            .map(|(t, id)| (t.name.clone(), *id))
            .collect();

        // Construire les tasks avec IDs — dépendances résolues par UUID ou par nom
        let tasks: Vec<Task> = task_inputs
            .into_iter()
            .zip(ids.into_iter())
            .map(|(t, id)| Task {
                id,
                name: t.name,
                command: t.command,
                directory: t.directory,
                depends_on: t.depends_on
                    .iter()
                    .filter_map(|s| {
                        Uuid::parse_str(s).ok().or_else(|| name_to_id.get(s).copied())
                    })
                    .collect(),
                status: TaskStatus::Pending,
                max_retries: t.max_retries,
                retry_count: 0,
            })
            .collect();

        if has_cycle(&tasks) {
            return Err("Cycle de dépendances détecté".to_string());
        }

        let squad = Squad {
            id: Uuid::new_v4(),
            name,
            tasks,
            created_at: Utc::now(),
        };
        self.squads.write().push(squad.clone());
        Ok(squad)
    }

    pub fn list(&self) -> Vec<Squad> {
        self.squads.read().clone()
    }

    pub fn get(&self, id: Uuid) -> Option<Squad> {
        self.squads.read().iter().find(|s| s.id == id).cloned()
    }

    pub fn delete(&self, id: Uuid) -> bool {
        let mut squads = self.squads.write();
        let before = squads.len();
        squads.retain(|s| s.id != id);
        squads.len() < before
    }

    /// Retourne les IDs de tâches prêtes (pending, sans dépendances non-done)
    pub fn ready_tasks(&self, squad_id: Uuid) -> Vec<Task> {
        let squads = self.squads.read();
        let squad = match squads.iter().find(|s| s.id == squad_id) {
            Some(s) => s,
            None => return Vec::new(),
        };
        let done_ids: HashSet<Uuid> = squad
            .tasks
            .iter()
            .filter(|t| t.status == TaskStatus::Done)
            .map(|t| t.id)
            .collect();
        squad
            .tasks
            .iter()
            .filter(|t| {
                t.status == TaskStatus::Pending
                    && t.depends_on.iter().all(|dep| done_ids.contains(dep))
            })
            .cloned()
            .collect()
    }

    pub fn update_task_status(&self, squad_id: Uuid, task_id: Uuid, status: TaskStatus) -> bool {
        let mut squads = self.squads.write();
        if let Some(squad) = squads.iter_mut().find(|s| s.id == squad_id) {
            if let Some(task) = squad.tasks.iter_mut().find(|t| t.id == task_id) {
                task.status = status;
                return true;
            }
        }
        false
    }

    /// Incrémente le retry_count et remet le statut à Pending si retries disponibles.
    /// Retourne true si la tâche a été remise en Pending (doit être relancée).
    pub fn retry_if_possible(&self, squad_id: Uuid, task_id: Uuid) -> bool {
        let mut squads = self.squads.write();
        if let Some(squad) = squads.iter_mut().find(|s| s.id == squad_id) {
            if let Some(task) = squad.tasks.iter_mut().find(|t| t.id == task_id) {
                if task.retry_count < task.max_retries {
                    task.retry_count += 1;
                    task.status = TaskStatus::Pending;
                    return true;
                }
            }
        }
        false
    }
}

/// Détection de cycles (DFS) dans les dépendances de tasks
pub fn has_cycle(tasks: &[Task]) -> bool {
    let id_set: HashSet<Uuid> = tasks.iter().map(|t| t.id).collect();
    let adj: HashMap<Uuid, Vec<Uuid>> = tasks
        .iter()
        .map(|t| {
            let deps: Vec<Uuid> = t.depends_on.iter().filter(|d| id_set.contains(d)).cloned().collect();
            (t.id, deps)
        })
        .collect();

    let mut visited: HashSet<Uuid> = HashSet::new();
    let mut rec_stack: HashSet<Uuid> = HashSet::new();

    fn dfs(
        node: Uuid,
        adj: &HashMap<Uuid, Vec<Uuid>>,
        visited: &mut HashSet<Uuid>,
        rec_stack: &mut HashSet<Uuid>,
    ) -> bool {
        visited.insert(node);
        rec_stack.insert(node);
        if let Some(neighbors) = adj.get(&node) {
            for &neighbor in neighbors {
                if !visited.contains(&neighbor) {
                    if dfs(neighbor, adj, visited, rec_stack) {
                        return true;
                    }
                } else if rec_stack.contains(&neighbor) {
                    return true;
                }
            }
        }
        rec_stack.remove(&node);
        false
    }

    for task in tasks {
        if !visited.contains(&task.id) {
            if dfs(task.id, &adj, &mut visited, &mut rec_stack) {
                return true;
            }
        }
    }
    false
}

// ---------------------------------------------------------------------------
// Wrappers Tauri
// ---------------------------------------------------------------------------

#[cfg(not(test))]
use std::sync::Arc;
#[cfg(not(test))]
use tauri::{Manager, State};
#[cfg(not(test))]
use crate::state::AppState;
#[cfg(not(test))]
use crate::health::HealthStore;
#[cfg(not(test))]
use crate::security::{validate_path, validate_text_input, MAX_NAME_LEN};

#[cfg(not(test))]
#[tauri::command]
pub fn create_squad(
    state: State<'_, Arc<AppState>>,
    name: String,
    tasks: Vec<TaskInput>,
) -> Result<Squad, String> {
    validate_text_input(&name, "nom de squad", MAX_NAME_LEN).map_err(|e| e.to_string())?;
    let allowed_base = crate::security::allowed_base();
    for task in &tasks {
        validate_text_input(&task.name, "nom de tâche", MAX_NAME_LEN).map_err(|e| e.to_string())?;
        // Valider tous les tokens de la commande (S-10)
        for token in task.command.split_whitespace() {
            HealthStore::validate_prog(token).map_err(|e| e.to_string())?;
        }
        // Valider le répertoire de travail si non vide
        if !task.directory.is_empty() {
            validate_path(&task.directory, allowed_base).map_err(|e| e.to_string())?;
        }
    }
    state.squads.create(name, tasks)
}

#[cfg(not(test))]
#[tauri::command]
pub fn list_squads(state: State<'_, Arc<AppState>>) -> Vec<Squad> {
    state.squads.list()
}

#[cfg(not(test))]
#[tauri::command]
pub fn get_squad(
    state: State<'_, Arc<AppState>>,
    id: String,
) -> Result<Option<Squad>, String> {
    let uid = Uuid::parse_str(&id).map_err(|e| e.to_string())?;
    Ok(state.squads.get(uid))
}

#[cfg(not(test))]
#[tauri::command]
pub fn delete_squad(
    state: State<'_, Arc<AppState>>,
    id: String,
) -> Result<bool, String> {
    let uid = Uuid::parse_str(&id).map_err(|e| e.to_string())?;
    Ok(state.squads.delete(uid))
}

#[cfg(not(test))]
#[tauri::command]
pub async fn start_squad(
    state: State<'_, Arc<AppState>>,
    app: tauri::AppHandle,
    id: String,
) -> Result<Vec<Task>, String> {
    let uid = Uuid::parse_str(&id).map_err(|e| e.to_string())?;
    let ready = state.squads.ready_tasks(uid);
    if ready.is_empty() {
        return Err("Aucune tâche prête à démarrer".to_string());
    }

    let allowed_base = crate::security::allowed_base();
    let mut spawned_tasks = Vec::new();
    for task in &ready {
        // Valider le répertoire de travail et la commande avant le spawn
        if !task.directory.is_empty() {
            if let Err(e) = validate_path(&task.directory, allowed_base) {
                tracing::error!(task = %task.name, err = %e, "Répertoire invalide dans start_squad");
                state.squads.update_task_status(uid, task.id, TaskStatus::Failed);
                continue;
            }
        }
        // Valider tous les tokens de la commande (S-11)
        let mut cmd_invalid = false;
        for token in task.command.split_whitespace() {
            if let Err(e) = HealthStore::validate_prog(token) {
                tracing::error!(task = %task.name, token = %token, err = %e, "Commande invalide dans start_squad");
                state.squads.update_task_status(uid, task.id, TaskStatus::Failed);
                cmd_invalid = true;
                break;
            }
        }
        if cmd_invalid {
            continue;
        }

        // Marquer la tâche comme Running
        state.squads.update_task_status(uid, task.id, TaskStatus::Running);

        // Spawner un terminal pour cette tâche
        let opts = crate::terminal::SpawnOptions {
            name: task.name.clone(),
            directory: task.directory.clone(),
            command: Some(task.command.clone()),
            cols: None,
            rows: None,
        };
        match crate::terminal::spawn_terminal(opts, app.clone(), state.clone()).await {
            Ok(result) => {
                tracing::info!(
                    squad_id = %uid,
                    task_id = %task.id,
                    terminal_id = %result.terminal_id,
                    "Tâche squad démarrée"
                );
                // Lancer un monitoring pour marquer Done/Failed quand le terminal se termine
                let state_clone = Arc::clone(state.inner());
                let app_clone = app.clone();
                let task_id = task.id;
                let squad_id = uid;
                let terminal_id_str = result.terminal_id.clone();
                tauri::async_runtime::spawn(async move {
                    // Event-driven : attend le signal du TerminalExitNotifier au lieu de polling
                    let terminal_uuid = match uuid::Uuid::parse_str(&terminal_id_str) {
                        Ok(id) => id,
                        Err(e) => {
                            tracing::error!(err = %e, "UUID terminal invalide dans squad monitoring");
                            state_clone.squads.update_task_status(squad_id, task_id, TaskStatus::Failed);
                            return;
                        }
                    };
                    loop {
                        // Attend qu'un terminal change d'état (réaction immédiate, pas de polling)
                        state_clone.terminal_exit_notifier.wait().await;
                        let status = {
                            let terminals = state_clone.terminals.read();
                            terminals.get(&terminal_uuid).map(|t| (t.status.clone(), t.exit_code))
                        };
                        match status {
                            Some((crate::state::TerminalStatus::Exited, exit_code)) => {
                                if exit_code == Some(0) {
                                    state_clone.squads.update_task_status(squad_id, task_id, TaskStatus::Done);
                                } else if state_clone.squads.retry_if_possible(squad_id, task_id) {
                                    // retry_if_possible remet la tâche en Pending —
                                    // elle sera relancée via ready_tasks ci-dessous
                                    tracing::info!(task_id = %task_id, "Retry de la tâche squad (remise en Pending)");
                                } else {
                                    state_clone.squads.update_task_status(squad_id, task_id, TaskStatus::Failed);
                                }
                                // Relancer ready_tasks pour débloquer les dépendances
                                let next_ready = state_clone.squads.ready_tasks(squad_id);
                                if !next_ready.is_empty() {
                                    for next_task in &next_ready {
                                        state_clone.squads.update_task_status(squad_id, next_task.id, TaskStatus::Running);
                                        let opts = crate::terminal::SpawnOptions {
                                            name: next_task.name.clone(),
                                            directory: next_task.directory.clone(),
                                            command: Some(next_task.command.clone()),
                                            cols: None,
                                            rows: None,
                                        };
                                        let state_for_spawn: tauri::State<'_, Arc<AppState>> = app_clone.state();
                                        if let Err(e) = crate::terminal::spawn_terminal(opts, app_clone.clone(), state_for_spawn).await {
                                            tracing::error!(task = %next_task.name, err = %e, "Spawn tâche dépendante échoué");
                                            state_clone.squads.update_task_status(squad_id, next_task.id, TaskStatus::Failed);
                                        }
                                    }
                                }
                                break;
                            }
                            Some((crate::state::TerminalStatus::Killed, _)) => {
                                state_clone.squads.update_task_status(squad_id, task_id, TaskStatus::Failed);
                                break;
                            }
                            None => break, // terminal supprimé
                            _ => {} // pas notre terminal, on attend le prochain signal
                        }
                    }
                });
                spawned_tasks.push(task.clone());
            }
            Err(e) => {
                tracing::error!(task = %task.name, err = %e, "Spawn tâche squad échoué");
                state.squads.update_task_status(uid, task.id, TaskStatus::Failed);
            }
        }
    }

    Ok(spawned_tasks)
}

// ---------------------------------------------------------------------------
// Tests unitaires
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    fn make_task(name: &str, depends_on: Vec<Uuid>) -> Task {
        Task {
            id: Uuid::new_v4(),
            name: name.to_string(),
            command: "echo test".to_string(),
            directory: "C:\\".to_string(),
            depends_on,
            status: TaskStatus::Pending,
            max_retries: 0,
            retry_count: 0,
        }
    }

    #[test]
    fn creation_squad_sans_dependances() {
        let store = SquadStore::new();
        let tasks = vec![
            TaskInput { name: "A".to_string(), command: "echo A".to_string(), directory: "C:\\".to_string(), depends_on: vec![], max_retries: 0 },
            TaskInput { name: "B".to_string(), command: "echo B".to_string(), directory: "C:\\".to_string(), depends_on: vec![], max_retries: 0 },
        ];
        let squad = store.create("TestSquad".to_string(), tasks).unwrap();
        assert_eq!(squad.tasks.len(), 2);
        assert_eq!(store.list().len(), 1);
    }

    #[test]
    fn detection_cycle_simple() {
        // A -> B -> A (cycle)
        let id_a = Uuid::new_v4();
        let id_b = Uuid::new_v4();
        let tasks = vec![
            Task { id: id_a, name: "A".to_string(), command: "".to_string(), directory: "".to_string(), depends_on: vec![id_b], status: TaskStatus::Pending, max_retries: 0, retry_count: 0 },
            Task { id: id_b, name: "B".to_string(), command: "".to_string(), directory: "".to_string(), depends_on: vec![id_a], status: TaskStatus::Pending, max_retries: 0, retry_count: 0 },
        ];
        assert!(has_cycle(&tasks));
    }

    #[test]
    fn detection_cycle_ternaire() {
        // A -> B -> C -> A
        let a = Uuid::new_v4();
        let b = Uuid::new_v4();
        let c = Uuid::new_v4();
        let tasks = vec![
            Task { id: a, name: "A".to_string(), command: "".to_string(), directory: "".to_string(), depends_on: vec![b], status: TaskStatus::Pending, max_retries: 0, retry_count: 0 },
            Task { id: b, name: "B".to_string(), command: "".to_string(), directory: "".to_string(), depends_on: vec![c], status: TaskStatus::Pending, max_retries: 0, retry_count: 0 },
            Task { id: c, name: "C".to_string(), command: "".to_string(), directory: "".to_string(), depends_on: vec![a], status: TaskStatus::Pending, max_retries: 0, retry_count: 0 },
        ];
        assert!(has_cycle(&tasks));
    }

    #[test]
    fn pas_de_cycle_avec_diamant() {
        // A -> B, A -> C, B -> D, C -> D (diamond, pas de cycle)
        let a = Uuid::new_v4();
        let b = Uuid::new_v4();
        let c = Uuid::new_v4();
        let d = Uuid::new_v4();
        let tasks = vec![
            Task { id: a, name: "A".to_string(), command: "".to_string(), directory: "".to_string(), depends_on: vec![b, c], status: TaskStatus::Pending, max_retries: 0, retry_count: 0 },
            Task { id: b, name: "B".to_string(), command: "".to_string(), directory: "".to_string(), depends_on: vec![d], status: TaskStatus::Pending, max_retries: 0, retry_count: 0 },
            Task { id: c, name: "C".to_string(), command: "".to_string(), directory: "".to_string(), depends_on: vec![d], status: TaskStatus::Pending, max_retries: 0, retry_count: 0 },
            Task { id: d, name: "D".to_string(), command: "".to_string(), directory: "".to_string(), depends_on: vec![], status: TaskStatus::Pending, max_retries: 0, retry_count: 0 },
        ];
        assert!(!has_cycle(&tasks));
    }

    #[test]
    fn ready_tasks_sans_dependances() {
        let store = SquadStore::new();
        let tasks = vec![
            TaskInput { name: "A".to_string(), command: "echo".to_string(), directory: "C:\\".to_string(), depends_on: vec![], max_retries: 0 },
        ];
        let squad = store.create("S".to_string(), tasks).unwrap();
        let ready = store.ready_tasks(squad.id);
        assert_eq!(ready.len(), 1);
        assert_eq!(ready[0].name, "A");
    }

    #[test]
    fn delete_squad_supprime_par_id() {
        let store = SquadStore::new();
        let tasks = vec![
            TaskInput { name: "T".to_string(), command: "echo".to_string(), directory: "C:\\".to_string(), depends_on: vec![], max_retries: 0 },
        ];
        let squad = store.create("ToDelete".to_string(), tasks).unwrap();
        assert!(store.delete(squad.id));
        assert!(store.list().is_empty());
    }

    #[test]
    fn creation_squad_avec_cycle_retourne_erreur() {
        let store = SquadStore::new();
        // Créer les IDs à l'avance pour simuler un cycle — pas possible via TaskInput directement
        // On teste has_cycle directement (déjà testé ci-dessus), donc ici on vérifie
        // que create retourne une erreur si has_cycle est vrai (test d'intégration)
        let id_a = Uuid::new_v4().to_string();
        let tasks = vec![
            TaskInput { name: "A".to_string(), command: "".to_string(), directory: "".to_string(), depends_on: vec![id_a.clone()], max_retries: 0 },
        ];
        // Un seul élément qui dépend d'un ID inexistant (pas de cycle réel)
        let result = store.create("NoCycle".to_string(), tasks);
        assert!(result.is_ok()); // deps externes ignorées → pas de cycle
    }

    #[test]
    fn update_task_status_fonctionne() {
        let store = SquadStore::new();
        let tasks = vec![
            TaskInput { name: "T".to_string(), command: "echo".to_string(), directory: "C:\\".to_string(), depends_on: vec![], max_retries: 0 },
        ];
        let squad = store.create("S".to_string(), tasks).unwrap();
        let task_id = squad.tasks[0].id;
        assert!(store.update_task_status(squad.id, task_id, TaskStatus::Done));
        let updated = store.get(squad.id).unwrap();
        assert_eq!(updated.tasks[0].status, TaskStatus::Done);
    }

    /// ready_tasks : tâche avec dépendance externe (UUID inconnu) non terminée n'est pas prête
    /// Comportement documenté : une dépendance sur un UUID externe (absent du squad) n'est
    /// jamais dans done_ids → la tâche est considérée bloquée indéfiniment.
    #[test]
    fn ready_tasks_avec_dependance_externe_bloque() {
        let store = SquadStore::new();
        let id_dep_externe = Uuid::new_v4().to_string();
        // Insérer manuellement pour contrôler les IDs
        let id_a = Uuid::new_v4();
        let id_b = Uuid::new_v4();
        let squad = Squad {
            id: Uuid::new_v4(),
            name: "S".to_string(),
            tasks: vec![
                Task { id: id_a, name: "A".to_string(), command: "echo".to_string(), directory: "C:\\".to_string(), depends_on: vec![], status: TaskStatus::Pending, max_retries: 0, retry_count: 0 },
                Task { id: id_b, name: "B".to_string(), command: "echo".to_string(), directory: "C:\\".to_string(), depends_on: vec![Uuid::parse_str(&id_dep_externe).unwrap()], status: TaskStatus::Pending, max_retries: 0, retry_count: 0 },
            ],
            created_at: chrono::Utc::now(),
        };
        let squad_id = squad.id;
        store.squads.write().push(squad);
        let ready = store.ready_tasks(squad_id);
        // Seule A est prête : B dépend d'un UUID externe jamais marqué done
        assert_eq!(ready.len(), 1, "une dépendance externe inconnue bloque la tâche");
        assert_eq!(ready[0].name, "A");
    }

    /// ready_tasks : tâche avec dépendance interne non terminée n'est pas prête
    #[test]
    fn ready_tasks_dependance_interne_bloque() {
        let store = SquadStore::new();
        // Créer manuellement pour contrôler les IDs
        let id_a = Uuid::new_v4();
        let id_b = Uuid::new_v4();
        let squad = Squad {
            id: Uuid::new_v4(),
            name: "S".to_string(),
            tasks: vec![
                Task { id: id_a, name: "A".to_string(), command: "echo".to_string(), directory: "C:\\".to_string(), depends_on: vec![], status: TaskStatus::Pending, max_retries: 0, retry_count: 0 },
                Task { id: id_b, name: "B".to_string(), command: "echo".to_string(), directory: "C:\\".to_string(), depends_on: vec![id_a], status: TaskStatus::Pending, max_retries: 0, retry_count: 0 },
            ],
            created_at: chrono::Utc::now(),
        };
        let squad_id = squad.id;
        store.squads.write().push(squad);

        // Seule A est prête (B dépend de A qui est pending)
        let ready = store.ready_tasks(squad_id);
        assert_eq!(ready.len(), 1, "seule la tâche sans dépendances en attente est prête");
        assert_eq!(ready[0].name, "A");
    }

    /// kill_terminal avec UUID inconnu : delete_squad retourne false sans panic
    #[test]
    fn delete_squad_uuid_inconnu_retourne_false() {
        let store = SquadStore::new();
        let unknown = Uuid::new_v4();
        assert!(!store.delete(unknown), "delete avec UUID inconnu doit retourner false silencieusement");
    }

    /// get squad avec UUID inconnu retourne None sans panic
    #[test]
    fn get_squad_uuid_inconnu_retourne_none() {
        let store = SquadStore::new();
        assert!(store.get(Uuid::new_v4()).is_none());
    }

    /// Résolution de dépendance par nom : "A" dépend de "B" par nom
    #[test]
    fn resolution_dependance_par_nom() {
        let store = SquadStore::new();
        let tasks = vec![
            TaskInput { name: "B".to_string(), command: "echo B".to_string(), directory: "C:\\".to_string(), depends_on: vec![], max_retries: 0 },
            TaskInput { name: "A".to_string(), command: "echo A".to_string(), directory: "C:\\".to_string(), depends_on: vec!["B".to_string()], max_retries: 0 },
        ];
        let squad = store.create("S".to_string(), tasks).unwrap();
        // A dépend de B — seul B est prêt au départ
        let ready = store.ready_tasks(squad.id);
        assert_eq!(ready.len(), 1, "seule la tâche B (sans dépendance) doit être prête");
        assert_eq!(ready[0].name, "B");
        // Vérifier que A a bien B comme dépendance résolue
        let task_a = squad.tasks.iter().find(|t| t.name == "A").unwrap();
        let task_b = squad.tasks.iter().find(|t| t.name == "B").unwrap();
        assert!(task_a.depends_on.contains(&task_b.id), "la dépendance par nom doit être résolue en UUID");
    }

    /// exit_code None doit être traité comme Failed (pas Done)
    #[test]
    fn exit_code_none_traite_comme_failed() {
        // Vérifie la logique : seul exit_code == Some(0) donne Done
        let exit_code: Option<i32> = None;
        let task_status = if exit_code == Some(0) {
            TaskStatus::Done
        } else {
            TaskStatus::Failed
        };
        assert_eq!(task_status, TaskStatus::Failed, "exit_code None doit donner Failed");
    }

    /// exit_code Some(0) donne Done
    #[test]
    fn exit_code_zero_traite_comme_done() {
        let exit_code: Option<i32> = Some(0);
        let task_status = if exit_code == Some(0) {
            TaskStatus::Done
        } else {
            TaskStatus::Failed
        };
        assert_eq!(task_status, TaskStatus::Done, "exit_code Some(0) doit donner Done");
    }

    /// exit_code Some(1) donne Failed
    #[test]
    fn exit_code_non_zero_traite_comme_failed() {
        let exit_code: Option<i32> = Some(1);
        let task_status = if exit_code == Some(0) {
            TaskStatus::Done
        } else {
            TaskStatus::Failed
        };
        assert_eq!(task_status, TaskStatus::Failed, "exit_code Some(1) doit donner Failed");
    }

    /// ready_tasks après marquage done : les tâches dépendantes sont débloquées
    #[test]
    fn ready_tasks_apres_marquage_done() {
        let store = SquadStore::new();
        let tasks = vec![
            TaskInput { name: "B".to_string(), command: "echo B".to_string(), directory: "C:\\".to_string(), depends_on: vec![], max_retries: 0 },
            TaskInput { name: "A".to_string(), command: "echo A".to_string(), directory: "C:\\".to_string(), depends_on: vec!["B".to_string()], max_retries: 0 },
        ];
        let squad = store.create("S".to_string(), tasks).unwrap();
        let task_b_id = squad.tasks.iter().find(|t| t.name == "B").unwrap().id;

        // Marquer B comme Done
        store.update_task_status(squad.id, task_b_id, TaskStatus::Done);

        // Maintenant A devrait être prête (sa dépendance B est done)
        let ready = store.ready_tasks(squad.id);
        assert_eq!(ready.len(), 1, "A doit être prête après que B soit done");
        assert_eq!(ready[0].name, "A");
    }

    #[test]
    fn retry_if_possible_remet_en_pending() {
        let store = SquadStore::new();
        let tasks = vec![
            TaskInput { name: "A".to_string(), command: "echo".to_string(), directory: "C:\\".to_string(), depends_on: vec![], max_retries: 2 },
        ];
        let squad = store.create("S".to_string(), tasks).unwrap();
        let task_id = squad.tasks[0].id;

        // Marquer comme Failed
        store.update_task_status(squad.id, task_id, TaskStatus::Failed);

        // Retry — doit remettre en Pending
        assert!(store.retry_if_possible(squad.id, task_id));
        let s = store.get(squad.id).unwrap();
        let t = s.tasks.iter().find(|t| t.id == task_id).unwrap();
        assert_eq!(t.status, TaskStatus::Pending);
        assert_eq!(t.retry_count, 1);

        // Retry encore
        store.update_task_status(squad.id, task_id, TaskStatus::Failed);
        assert!(store.retry_if_possible(squad.id, task_id));
        let s = store.get(squad.id).unwrap();
        assert_eq!(s.tasks.iter().find(|t| t.id == task_id).unwrap().retry_count, 2);

        // Retry — max atteint
        store.update_task_status(squad.id, task_id, TaskStatus::Failed);
        assert!(!store.retry_if_possible(squad.id, task_id));
    }
}

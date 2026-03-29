//! Persistance JSON — sauvegarde/chargement de l'état applicatif
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use uuid::Uuid;

use crate::context::ContextEntry;
use crate::locks::FileLock;
use crate::messages::Message;
use crate::squads::Squad;
use crate::health::HealthCheck;
use crate::state::Terminal;

const DATA_FILE: &str = "data/supervisor-data.json";

/// Structure sérialisable de l'état — exclut les PTY et les writers
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PersistableState {
    pub terminals: Vec<Terminal>,
    pub context: Vec<ContextEntry>,
    pub messages: Vec<Message>,
    pub file_locks: Vec<FileLock>,
    pub squads: Vec<Squad>,
    pub health_checks: Vec<HealthCheck>,
    pub file_activity: HashMap<String, Vec<crate::state::FileActivity>>,
}

impl PersistableState {
    pub fn new() -> Self {
        Self {
            terminals: Vec::new(),
            context: Vec::new(),
            messages: Vec::new(),
            file_locks: Vec::new(),
            squads: Vec::new(),
            health_checks: Vec::new(),
            file_activity: HashMap::new(),
        }
    }
}

pub fn serialize_state(state: &PersistableState) -> Result<String, String> {
    serde_json::to_string_pretty(state).map_err(|e| e.to_string())
}

pub fn deserialize_state(json: &str) -> Result<PersistableState, String> {
    serde_json::from_str(json).map_err(|e| e.to_string())
}

// ---------------------------------------------------------------------------
// Wrappers Tauri
// ---------------------------------------------------------------------------

#[cfg(not(test))]
use std::sync::Arc;
#[cfg(not(test))]
use tauri::{AppHandle, Manager, State};
#[cfg(not(test))]
use crate::state::AppState;
#[cfg(not(test))]
use crate::health::HealthStore;

/// Collecte l'état applicatif dans une structure sérialisable.
#[cfg(not(test))]
fn build_persistable(state: &AppState) -> PersistableState {
    let terminals: Vec<Terminal> = state.terminals.read().values().cloned().collect();
    let context = state.shared_context.get_all(None);
    let messages = state.messages.messages.read().clone();
    let file_locks = state.file_locks.list_locks();
    let squads = state.squads.list();
    let health_checks = state.health_checks.list();
    let raw_activity = state.file_activity.read().clone();
    let file_activity: HashMap<String, Vec<crate::state::FileActivity>> = raw_activity
        .into_iter()
        .map(|(k, v)| (k.to_string(), v))
        .collect();

    PersistableState {
        terminals,
        context,
        messages,
        file_locks,
        squads,
        health_checks,
        file_activity,
    }
}

#[cfg(not(test))]
fn data_path(app_handle: &AppHandle) -> std::path::PathBuf {
    app_handle
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| std::path::PathBuf::from("."))
        .join(DATA_FILE)
}

#[cfg(not(test))]
#[tauri::command]
pub async fn save_state(
    state: State<'_, Arc<AppState>>,
    app_handle: AppHandle,
) -> Result<(), String> {
    let persistable = build_persistable(&state);
    let json = serialize_state(&persistable)?;
    let path = data_path(&app_handle);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    // B3 — écriture atomique : écrire dans un .tmp puis renommer
    let tmp_path = path.with_extension("tmp");
    std::fs::write(&tmp_path, &json).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp_path, &path).map_err(|e| e.to_string())
}

/// B3 — version synchrone appelable depuis les handlers non-async (ex: CloseRequested)
#[cfg(not(test))]
pub fn save_state_sync(state: &Arc<AppState>, app_handle: &AppHandle) -> Result<(), String> {
    let persistable = build_persistable(state);
    let json = serialize_state(&persistable)?;
    let path = data_path(app_handle);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    // B3 — écriture atomique
    let tmp_path = path.with_extension("tmp");
    std::fs::write(&tmp_path, &json).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp_path, &path).map_err(|e| e.to_string())
}

#[cfg(not(test))]
#[tauri::command]
pub async fn load_state(
    state: State<'_, Arc<AppState>>,
    app_handle: AppHandle,
) -> Result<(), String> {
    let path = data_path(&app_handle);
    if !path.exists() {
        return Ok(()); // Pas de données persistées
    }

    let json = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
    let persistable = deserialize_state(&json)?;

    // Restaurer les terminaux (sans PTY) — remettre le statut à Exited car aucun PTY n'est actif
    {
        use crate::state::TerminalStatus;
        let allowed_base = crate::security::allowed_base();
        let mut t = state.terminals.write();
        // S2 — valider le répertoire et la commande de chaque terminal chargé
        *t = persistable.terminals.into_iter().filter(|terminal| {
            // Valider le répertoire
            if let Err(e) = crate::security::validate_path(&terminal.directory, allowed_base) {
                tracing::warn!(
                    id = %terminal.id,
                    dir = %terminal.directory,
                    err = %e,
                    "Terminal ignoré au chargement (répertoire invalide)"
                );
                return false;
            }
            // Valider tous les tokens de la commande via validate_prog (S-12)
            for token in terminal.command.split_whitespace() {
                if let Err(e) = HealthStore::validate_prog(token) {
                    tracing::warn!(
                        id = %terminal.id,
                        cmd = %terminal.command,
                        err = %e,
                        "Terminal ignoré au chargement (commande invalide)"
                    );
                    return false;
                }
            }
            true
        }).map(|terminal| (terminal.id, terminal)).collect();
        for terminal in t.values_mut() {
            terminal.status = TerminalStatus::Exited;
            terminal.pid = None;
            terminal.exit_code = None;
        }
    }

    // Restaurer le contexte
    {
        let mut ctx = state.shared_context.entries.write();
        ctx.clear();
        for entry in persistable.context {
            ctx.insert(entry.key.clone(), entry);
        }
    }

    // Restaurer les messages
    {
        let mut msgs = state.messages.messages.write();
        *msgs = persistable.messages;
    }

    // Restaurer les locks
    {
        let mut locks = state.file_locks.locks.write();
        *locks = persistable.file_locks;
    }

    // Restaurer les squads
    {
        let mut squads = state.squads.squads.write();
        *squads = persistable.squads;
    }

    // Restaurer les health checks — rejeter ceux dont la commande contient des caractères interdits
    {
        let mut checks = state.health_checks.checks.write();
        let valid: Vec<_> = persistable.health_checks.into_iter().filter(|hc| {
            let prog = hc.command.split_whitespace().next().unwrap_or("");
            match HealthStore::validate_prog(prog) {
                Ok(_) => true,
                Err(e) => {
                    tracing::warn!(id = %hc.id, prog = %prog, err = %e, "health check ignoré au chargement (commande invalide)");
                    false
                }
            }
        }).collect();
        *checks = valid;
    }

    // Restaurer file_activity
    {
        let mut fa = state.file_activity.write();
        fa.clear();
        for (k, v) in persistable.file_activity {
            if let Ok(uid) = Uuid::parse_str(&k) {
                fa.insert(uid, v);
            }
        }
    }

    Ok(())
}

// ---------------------------------------------------------------------------
// Tests unitaires
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serialize_etat_vide() {
        let state = PersistableState::new();
        let json = serialize_state(&state).unwrap();
        assert!(json.contains("terminals"));
        assert!(json.contains("squads"));
    }

    #[test]
    fn deserialize_json_valide() {
        let state = PersistableState::new();
        let json = serialize_state(&state).unwrap();
        let restored = deserialize_state(&json).unwrap();
        assert!(restored.terminals.is_empty());
        assert!(restored.squads.is_empty());
    }

    #[test]
    fn deserialize_json_invalide_retourne_erreur() {
        let result = deserialize_state("pas du json valide");
        assert!(result.is_err());
    }

    #[test]
    fn round_trip_preserve_les_donnees() {
        use crate::state::{Terminal, TerminalStatus};
        use chrono::Utc;

        let mut state = PersistableState::new();
        state.terminals.push(Terminal {
            id: Uuid::new_v4(),
            name: "Test".to_string(),
            directory: "C:\\".to_string(),
            command: "echo".to_string(),
            status: TerminalStatus::Running,
            pid: Some(1234),
            exit_code: None,
            created_at: Utc::now(),
            exited_at: None,
        });

        let json = serialize_state(&state).unwrap();
        let restored = deserialize_state(&json).unwrap();
        assert_eq!(restored.terminals.len(), 1);
        assert_eq!(restored.terminals[0].name, "Test");
        assert_eq!(restored.terminals[0].pid, Some(1234));
    }
}

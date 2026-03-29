//! Locks de fichiers et détection de conflits
use chrono::{DateTime, Utc};
use parking_lot::RwLock;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

// S1 — limite de longueur de chemin
const MAX_PATH_LEN: usize = 4096;

// ---------------------------------------------------------------------------
// Types publics
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileLock {
    pub path: String,
    pub holder: Uuid,
    pub acquired_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Conflict {
    pub path: String,
    pub holders: Vec<Uuid>,
}

pub struct LockStore {
    pub locks: RwLock<Vec<FileLock>>,
}

impl LockStore {
    pub fn new() -> Self {
        Self {
            locks: RwLock::new(Vec::new()),
        }
    }

    /// Acquiert un lock pour (terminal_id, path). Toujours accepté (pas de blocage).
    /// Si le (holder, path) existe déjà, met à jour acquired_at au lieu de créer un doublon.
    pub fn lock_file(&self, holder: Uuid, path: String) -> Result<FileLock, String> {
        if path.len() > MAX_PATH_LEN {
            return Err(format!("Chemin trop long : {} caractères (max {})", path.len(), MAX_PATH_LEN));
        }
        let mut locks = self.locks.write();
        // Vérifier si (holder, path) existe déjà — mise à jour au lieu de doublon
        if let Some(existing) = locks.iter_mut().find(|l| l.holder == holder && l.path == path) {
            existing.updated_at = Utc::now();
            return Ok(existing.clone());
        }
        let now = Utc::now();
        let lock = FileLock {
            path,
            holder,
            acquired_at: now,
            updated_at: now,
        };
        locks.push(lock.clone());
        Ok(lock)
    }

    /// Libère tous les locks du holder sur le path donné.
    pub fn unlock_file(&self, holder: Uuid, path: &str) -> usize {
        let mut locks = self.locks.write();
        let before = locks.len();
        locks.retain(|l| !(l.holder == holder && l.path == path));
        before - locks.len()
    }

    pub fn list_locks(&self) -> Vec<FileLock> {
        self.locks.read().clone()
    }

    /// Retourne les chemins avec plusieurs holders distincts.
    pub fn get_conflicts(&self) -> Vec<Conflict> {
        let locks = self.locks.read();
        let mut by_path: std::collections::HashMap<String, Vec<Uuid>> = std::collections::HashMap::new();
        for lock in locks.iter() {
            by_path.entry(lock.path.clone()).or_default().push(lock.holder);
        }
        by_path
            .into_iter()
            .filter_map(|(path, holders)| {
                // Dédoublonner les holders
                let mut unique: Vec<Uuid> = holders.clone();
                unique.sort_unstable();
                unique.dedup();
                if unique.len() >= 2 {
                    Some(Conflict { path, holders: unique })
                } else {
                    None
                }
            })
            .collect()
    }

    /// Supprime les locks dont `updated_at` est plus ancien que `ttl_secs` secondes.
    pub fn gc_stale_locks(&self, ttl_secs: i64) -> usize {
        let cutoff = Utc::now() - chrono::Duration::seconds(ttl_secs);
        let mut locks = self.locks.write();
        let before = locks.len();
        locks.retain(|l| l.updated_at > cutoff);
        before - locks.len()
    }

    pub fn release_all_for(&self, holder: Uuid) -> usize {
        let mut locks = self.locks.write();
        let before = locks.len();
        locks.retain(|l| l.holder != holder);
        before - locks.len()
    }
}

// ---------------------------------------------------------------------------
// Wrappers Tauri
// ---------------------------------------------------------------------------

#[cfg(not(test))]
use std::sync::Arc;
#[cfg(not(test))]
use tauri::{AppHandle, Emitter, State};
#[cfg(not(test))]
use crate::state::AppState;
#[cfg(not(test))]
use crate::timeline::EventType;
#[cfg(not(test))]
use crate::security::validate_path;

#[cfg(not(test))]
#[tauri::command]
pub fn lock_file(
    state: State<'_, Arc<AppState>>,
    app_handle: AppHandle,
    terminal_id: String,
    path: String,
) -> Result<FileLock, String> {
    let holder = Uuid::parse_str(&terminal_id).map_err(|e| e.to_string())?;
    validate_path(&path, crate::security::allowed_base()).map_err(|e| e.to_string())?;
    let lock = state.file_locks.lock_file(holder, path.clone())?;
    state.timeline.log(
        EventType::Lock,
        holder.to_string(),
        format!("Lock acquis sur '{}'", path),
    );
    // Vérifier si conflit
    let conflicts = state.file_locks.get_conflicts();
    if !conflicts.is_empty() {
        state.timeline.log(
            EventType::Conflict,
            holder.to_string(),
            format!("Conflit détecté sur '{}'", path),
        );
        let _ = app_handle.emit("file:conflict", &conflicts);
    }
    Ok(lock)
}

#[cfg(not(test))]
#[tauri::command]
pub fn unlock_file(
    state: State<'_, Arc<AppState>>,
    terminal_id: String,
    path: String,
) -> Result<usize, String> {
    let holder = Uuid::parse_str(&terminal_id).map_err(|e| e.to_string())?;
    validate_path(&path, crate::security::allowed_base()).map_err(|e| e.to_string())?;
    Ok(state.file_locks.unlock_file(holder, &path))
}

#[cfg(not(test))]
#[tauri::command]
pub fn list_locks(state: State<'_, Arc<AppState>>) -> Vec<FileLock> {
    state.file_locks.list_locks()
}

#[cfg(not(test))]
#[tauri::command]
pub fn get_conflicts(state: State<'_, Arc<AppState>>) -> Vec<Conflict> {
    state.file_locks.get_conflicts()
}

// ---------------------------------------------------------------------------
// Tests unitaires
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lock_ajoute_un_verrou() {
        let store = LockStore::new();
        let holder = Uuid::new_v4();
        store.lock_file(holder, "/src/main.rs".to_string()).unwrap();
        assert_eq!(store.list_locks().len(), 1);
    }

    #[test]
    fn unlock_supprime_le_verrou() {
        let store = LockStore::new();
        let holder = Uuid::new_v4();
        store.lock_file(holder, "/src/main.rs".to_string()).unwrap();
        let removed = store.unlock_file(holder, "/src/main.rs");
        assert_eq!(removed, 1);
        assert!(store.list_locks().is_empty());
    }

    #[test]
    fn conflit_detecte_avec_deux_holders() {
        let store = LockStore::new();
        let h1 = Uuid::new_v4();
        let h2 = Uuid::new_v4();
        store.lock_file(h1, "/shared.rs".to_string()).unwrap();
        store.lock_file(h2, "/shared.rs".to_string()).unwrap();
        let conflicts = store.get_conflicts();
        assert_eq!(conflicts.len(), 1);
        assert_eq!(conflicts[0].path, "/shared.rs");
        assert_eq!(conflicts[0].holders.len(), 2);
    }

    #[test]
    fn pas_de_conflit_avec_un_seul_holder() {
        let store = LockStore::new();
        let h = Uuid::new_v4();
        store.lock_file(h, "/solo.rs".to_string()).unwrap();
        assert!(store.get_conflicts().is_empty());
    }

    #[test]
    fn release_all_libere_tous_les_locks_du_holder() {
        let store = LockStore::new();
        let h1 = Uuid::new_v4();
        let h2 = Uuid::new_v4();
        store.lock_file(h1, "/a.rs".to_string()).unwrap();
        store.lock_file(h1, "/b.rs".to_string()).unwrap();
        store.lock_file(h2, "/c.rs".to_string()).unwrap();
        store.release_all_for(h1);
        let remaining = store.list_locks();
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].holder, h2);
    }

    #[test]
    fn lock_chemin_trop_long_retourne_erreur() {
        let store = LockStore::new();
        let h = Uuid::new_v4();
        let long_path = "/".to_string() + &"a".repeat(MAX_PATH_LEN);
        let result = store.lock_file(h, long_path);
        assert!(result.is_err(), "chemin trop long doit être rejeté");
    }

    /// Déduplication : même (holder, path) ne crée pas de doublon
    #[test]
    fn lock_file_deduplique_holder_path() {
        let store = LockStore::new();
        let h = Uuid::new_v4();
        store.lock_file(h, "/src/main.rs".to_string()).unwrap();
        store.lock_file(h, "/src/main.rs".to_string()).unwrap();
        assert_eq!(store.list_locks().len(), 1, "pas de doublon pour le même (holder, path)");
    }

    /// Déduplique mais accepte des paths différents pour le même holder
    #[test]
    fn lock_file_paths_differents_meme_holder() {
        let store = LockStore::new();
        let h = Uuid::new_v4();
        store.lock_file(h, "/a.rs".to_string()).unwrap();
        store.lock_file(h, "/b.rs".to_string()).unwrap();
        assert_eq!(store.list_locks().len(), 2, "paths différents doivent créer des locks distincts");
    }

    #[test]
    fn gc_stale_locks_supprime_locks_perimes() {
        let store = LockStore::new();
        let h = Uuid::new_v4();
        store.lock_file(h, "/old.rs".to_string()).unwrap();
        // Forcer updated_at dans le passé
        {
            let mut locks = store.locks.write();
            locks[0].updated_at = Utc::now() - chrono::Duration::seconds(200);
        }
        // Ajouter un lock récent
        store.lock_file(h, "/recent.rs".to_string()).unwrap();
        let removed = store.gc_stale_locks(120);
        assert_eq!(removed, 1, "le lock périmé doit être supprimé");
        assert_eq!(store.list_locks().len(), 1);
        assert_eq!(store.list_locks()[0].path, "/recent.rs");
    }

    #[test]
    fn gc_stale_locks_garde_locks_recents() {
        let store = LockStore::new();
        let h = Uuid::new_v4();
        store.lock_file(h, "/a.rs".to_string()).unwrap();
        store.lock_file(h, "/b.rs".to_string()).unwrap();
        let removed = store.gc_stale_locks(120);
        assert_eq!(removed, 0, "aucun lock récent ne doit être supprimé");
        assert_eq!(store.list_locks().len(), 2);
    }
}

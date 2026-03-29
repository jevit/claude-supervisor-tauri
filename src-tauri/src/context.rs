//! Contexte partagé inter-sessions
use chrono::{DateTime, Utc};
use parking_lot::RwLock;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

// S1 — limite de taille d'une valeur de contexte
const MAX_VALUE_LEN: usize = 256 * 1024; // 256 Ko

// ---------------------------------------------------------------------------
// Types publics
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HistoryEntry {
    pub value: String,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ContextEntry {
    pub key: String,
    pub namespace: String,
    pub value: String,
    pub updated_at: DateTime<Utc>,
    pub history: Vec<HistoryEntry>,
}

/// Wrapper thread-safe autour du HashMap de contexte
pub struct SharedContext {
    pub entries: RwLock<HashMap<String, ContextEntry>>,
}

impl SharedContext {
    pub fn new() -> Self {
        Self {
            entries: RwLock::new(HashMap::new()),
        }
    }

    pub fn set(&self, key: String, value: String, namespace: String) {
        let mut map = self.entries.write();
        let now = Utc::now();
        if let Some(entry) = map.get_mut(&key) {
            // Conserver l'historique (max 20 entrées)
            entry.history.push(HistoryEntry {
                value: entry.value.clone(),
                updated_at: entry.updated_at,
            });
            if entry.history.len() > 20 {
                entry.history.remove(0);
            }
            entry.value = value;
            entry.namespace = namespace;
            entry.updated_at = now;
        } else {
            map.insert(
                key.clone(),
                ContextEntry {
                    key,
                    namespace,
                    value,
                    updated_at: now,
                    history: Vec::new(),
                },
            );
        }
    }

    pub fn get_all(&self, namespace: Option<&str>) -> Vec<ContextEntry> {
        let map = self.entries.read();
        map.values()
            .filter(|e| namespace.map_or(true, |ns| e.namespace == ns))
            .cloned()
            .collect()
    }

    pub fn delete(&self, key: &str) -> bool {
        self.entries.write().remove(key).is_some()
    }

    pub fn get_history(&self, key: &str) -> Vec<HistoryEntry> {
        let map = self.entries.read();
        map.get(key)
            .map(|e| e.history.clone())
            .unwrap_or_default()
    }
}

// ---------------------------------------------------------------------------
// Wrappers Tauri
// ---------------------------------------------------------------------------

#[cfg(not(test))]
use std::sync::Arc;
#[cfg(not(test))]
use tauri::State;
#[cfg(not(test))]
use crate::state::AppState;
#[cfg(not(test))]
use crate::security::{validate_text_input, MAX_KEY_LEN};
#[cfg(not(test))]
const MAX_VALUE_VALIDATE_LEN: usize = MAX_VALUE_LEN;

#[cfg(not(test))]
#[tauri::command]
pub fn context_get_all(
    state: State<'_, Arc<AppState>>,
    namespace: Option<String>,
) -> Vec<ContextEntry> {
    state.shared_context.get_all(namespace.as_deref())
}

#[cfg(not(test))]
#[tauri::command]
pub fn context_set(
    state: State<'_, Arc<AppState>>,
    key: String,
    value: String,
    namespace: String,
) -> Result<(), String> {
    validate_text_input(&key, "clé de contexte", MAX_KEY_LEN).map_err(|e| e.to_string())?;
    validate_text_input(&namespace, "namespace", MAX_KEY_LEN).map_err(|e| e.to_string())?;
    validate_text_input(&value, "valeur de contexte", MAX_VALUE_VALIDATE_LEN).map_err(|e| e.to_string())?;
    state.shared_context.set(key, value, namespace);
    Ok(())
}

#[cfg(not(test))]
#[tauri::command]
pub fn context_delete(state: State<'_, Arc<AppState>>, key: String) -> bool {
    state.shared_context.delete(&key)
}

#[cfg(not(test))]
#[tauri::command]
pub fn context_get_history(
    state: State<'_, Arc<AppState>>,
    key: String,
) -> Vec<HistoryEntry> {
    state.shared_context.get_history(&key)
}

// ---------------------------------------------------------------------------
// Tests unitaires
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn set_et_get_all_retourne_entree() {
        let ctx = SharedContext::new();
        ctx.set("cle".to_string(), "valeur".to_string(), "ns1".to_string());
        let entries = ctx.get_all(None);
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].key, "cle");
        assert_eq!(entries[0].value, "valeur");
        assert_eq!(entries[0].namespace, "ns1");
    }

    #[test]
    fn get_all_filtre_par_namespace() {
        let ctx = SharedContext::new();
        ctx.set("a".to_string(), "1".to_string(), "ns1".to_string());
        ctx.set("b".to_string(), "2".to_string(), "ns2".to_string());
        let ns1 = ctx.get_all(Some("ns1"));
        assert_eq!(ns1.len(), 1);
        assert_eq!(ns1[0].key, "a");
        let all = ctx.get_all(None);
        assert_eq!(all.len(), 2);
    }

    #[test]
    fn set_met_a_jour_et_conserve_historique() {
        let ctx = SharedContext::new();
        ctx.set("k".to_string(), "v1".to_string(), "ns".to_string());
        ctx.set("k".to_string(), "v2".to_string(), "ns".to_string());
        let entries = ctx.get_all(None);
        assert_eq!(entries[0].value, "v2");
        let history = ctx.get_history("k");
        assert_eq!(history.len(), 1);
        assert_eq!(history[0].value, "v1");
    }

    #[test]
    fn delete_supprime_entree() {
        let ctx = SharedContext::new();
        ctx.set("del".to_string(), "x".to_string(), "ns".to_string());
        assert!(ctx.delete("del"));
        assert!(ctx.get_all(None).is_empty());
        assert!(!ctx.delete("del")); // double delete retourne false
    }

    #[test]
    fn get_history_cle_inexistante_retourne_vide() {
        let ctx = SharedContext::new();
        assert!(ctx.get_history("inconnu").is_empty());
    }

    #[test]
    fn historique_limite_a_20_entrees() {
        let ctx = SharedContext::new();
        for i in 0..25u32 {
            ctx.set("k".to_string(), format!("v{i}"), "ns".to_string());
        }
        let history = ctx.get_history("k");
        assert!(history.len() <= 20);
    }

    /// Thread-safety : accès concurrent sans panic ni data race
    #[test]
    fn thread_safety_concurrent() {
        use std::sync::Arc;
        use std::thread;

        let ctx = Arc::new(SharedContext::new());
        let handles: Vec<_> = (0..10).map(|i| {
            let c = Arc::clone(&ctx);
            thread::spawn(move || {
                c.set(format!("k{i}"), format!("v{i}"), "ns".to_string());
                c.get_all(None);
                c.get_history(&format!("k{i}"));
            })
        }).collect();
        for h in handles {
            h.join().unwrap();
        }
        let all = ctx.get_all(None);
        assert_eq!(all.len(), 10, "10 clés distinctes insérées en parallèle");
    }
}

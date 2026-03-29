/// État global partagé — simple, lisible, debuggable
use chrono::{DateTime, Utc};
use parking_lot::RwLock;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use uuid::Uuid;

use crate::context::SharedContext;
use crate::messages::MessageStore;
use crate::locks::LockStore;
use crate::squads::SquadStore;
use crate::health::HealthStore;
use crate::timeline::TimelineStore;

/// Notification event-driven pour les changements d'état des terminaux.
/// Remplace le polling 2s dans le squad monitor — les waiters sont réveillés
/// immédiatement quand un terminal change d'état (exit, kill).
pub struct TerminalExitNotifier {
    notify: tokio::sync::Notify,
}

impl TerminalExitNotifier {
    pub fn new() -> Self {
        Self {
            notify: tokio::sync::Notify::new(),
        }
    }

    /// Signale que l'état d'un terminal a changé (exit, kill, erreur).
    /// Réveille tous les waiters (squad monitors, etc.).
    pub fn signal(&self) {
        self.notify.notify_waiters();
    }

    /// Attend qu'un terminal change d'état. Non-bloquant pour tokio.
    pub async fn wait(&self) {
        self.notify.notified().await;
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum TerminalStatus {
    Running,
    Exited,
    Killed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Terminal {
    pub id: Uuid,
    pub name: String,
    pub directory: String,
    pub command: String,
    pub status: TerminalStatus,
    pub pid: Option<u32>,
    pub exit_code: Option<i32>,
    pub created_at: DateTime<Utc>,
    pub exited_at: Option<DateTime<Utc>>,
}

impl Terminal {
    pub fn new(name: String, directory: String, command: String) -> Self {
        Self {
            id: Uuid::new_v4(),
            name,
            directory,
            command,
            status: TerminalStatus::Running,
            pid: None,
            exit_code: None,
            created_at: Utc::now(),
            exited_at: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileActivity {
    pub path: String,
    pub operation: String, // "Write" | "Edit" | "MultiEdit"
    pub detected_at: DateTime<Utc>,
}

/// Nombre maximal de chunks stockés par terminal dans le buffer circulaire.
/// Chaque chunk correspond a une émission terminal:output.
pub const MAX_BUFFER_CHUNKS: usize = 200;

/// État global thread-safe
pub struct AppState {
    pub terminals: RwLock<HashMap<Uuid, Terminal>>,
    /// Buffer circulaire PTY par terminal — stocke les derniers MAX_BUFFER_CHUNKS chunks de sortie
    pub terminal_buffers: RwLock<HashMap<Uuid, VecDeque<String>>>,
    /// Writers PTY indexés par terminal_id — Mutex pour satisfaire Sync (requis par Tauri State)
    pub writers: parking_lot::Mutex<HashMap<Uuid, Box<dyn std::io::Write + Send>>>,
    pub file_activity: RwLock<HashMap<Uuid, Vec<FileActivity>>>,
    pub shared_context: SharedContext,
    pub messages: MessageStore,
    pub file_locks: LockStore,
    pub squads: SquadStore,
    pub health_checks: HealthStore,
    pub timeline: TimelineStore,
    /// Notifier event-driven : réveille les squad monitors quand un terminal change d'état.
    /// Remplace le polling 2s — réaction immédiate aux changements.
    pub terminal_exit_notifier: TerminalExitNotifier,
}

impl AppState {
    pub fn new() -> Self {
        Self {
            terminals: RwLock::new(HashMap::new()),
            terminal_buffers: RwLock::new(HashMap::new()),
            writers: parking_lot::Mutex::new(HashMap::new()),
            file_activity: RwLock::new(HashMap::new()),
            shared_context: SharedContext::new(),
            messages: MessageStore::new(),
            file_locks: LockStore::new(),
            squads: SquadStore::new(),
            health_checks: HealthStore::new(),
            timeline: TimelineStore::new(),
            terminal_exit_notifier: TerminalExitNotifier::new(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;
    use std::thread;

    #[test]
    fn appstate_demarre_vide() {
        let state = AppState::new();
        assert!(state.terminals.read().is_empty());
        assert!(state.writers.lock().is_empty());
        assert!(state.terminal_buffers.read().is_empty());
    }

    #[test]
    fn terminal_new_statut_running() {
        let t = Terminal::new("T".to_string(), "C:\\".to_string(), "echo".to_string());
        assert_eq!(t.status, TerminalStatus::Running);
        assert!(t.pid.is_none());
        assert!(t.exit_code.is_none());
        assert!(t.exited_at.is_none());
    }

    #[test]
    fn terminal_ids_uniques() {
        let ids: Vec<Uuid> = (0..50)
            .map(|i| Terminal::new(format!("T{i}"), "C:\\".to_string(), "".to_string()).id)
            .collect();
        let unique: std::collections::HashSet<_> = ids.iter().collect();
        assert_eq!(unique.len(), 50);
    }

    #[test]
    fn appstate_ajoute_liste_terminals() {
        let state = AppState::new();
        {
            let mut t = state.terminals.write();
            let term_a = Terminal::new("A".to_string(), "C:\\".to_string(), "cmd".to_string());
            let term_b = Terminal::new("B".to_string(), "C:\\".to_string(), "cmd".to_string());
            t.insert(term_a.id, term_a);
            t.insert(term_b.id, term_b);
        }
        let t = state.terminals.read();
        assert_eq!(t.len(), 2);
        assert!(t.values().any(|x| x.name == "A"));
        assert!(t.values().any(|x| x.name == "B"));
    }

    #[test]
    fn terminal_transition_killed() {
        let state = AppState::new();
        let id = {
            let mut t = state.terminals.write();
            let term = Terminal::new("V".to_string(), "C:\\".to_string(), "pause".to_string());
            let id = term.id;
            t.insert(id, term);
            id
        };
        {
            let mut t = state.terminals.write();
            if let Some(term) = t.get_mut(&id) {
                term.status = TerminalStatus::Killed;
                term.exited_at = Some(Utc::now());
            }
        }
        let t = state.terminals.read();
        let term = t.get(&id).unwrap();
        assert_eq!(term.status, TerminalStatus::Killed);
        assert!(term.exited_at.is_some());
    }

    #[test]
    fn terminal_transition_exited() {
        let state = AppState::new();
        let id = {
            let mut t = state.terminals.write();
            let term = Terminal::new("E".to_string(), "C:\\".to_string(), "echo".to_string());
            let id = term.id;
            t.insert(id, term);
            id
        };
        {
            let mut t = state.terminals.write();
            if let Some(term) = t.get_mut(&id) {
                term.status = TerminalStatus::Exited;
                term.exit_code = Some(0);
                term.exited_at = Some(Utc::now());
            }
        }
        let t = state.terminals.read();
        let term = t.get(&id).unwrap();
        assert_eq!(term.status, TerminalStatus::Exited);
        assert_eq!(term.exit_code, Some(0));
    }

    #[test]
    fn terminal_rename_met_a_jour_le_nom() {
        let state = AppState::new();
        let id = {
            let mut t = state.terminals.write();
            let term = Terminal::new("Ancien".to_string(), "C:\\".to_string(), "cmd".to_string());
            let id = term.id;
            t.insert(id, term);
            id
        };
        {
            let mut t = state.terminals.write();
            t.get_mut(&id).unwrap().name = "Nouveau".to_string();
        }
        let t = state.terminals.read();
        assert_eq!(t.get(&id).unwrap().name, "Nouveau");
    }

    #[test]
    fn file_activity_initialise_vide() {
        let state = AppState::new();
        assert!(state.file_activity.read().is_empty());
    }

    #[test]
    fn appstate_thread_safe() {
        let state = Arc::new(AppState::new());
        let handles: Vec<_> = (0..10).map(|i| {
            let s = Arc::clone(&state);
            thread::spawn(move || {
                let term = Terminal::new(
                    format!("T{i}"), "C:\\".to_string(), "cmd".to_string(),
                );
                s.terminals.write().insert(term.id, term);
            })
        }).collect();
        for h in handles { h.join().unwrap(); }
        assert_eq!(state.terminals.read().len(), 10);
    }

    #[test]
    fn terminal_buffer_circulaire_respecte_limite() {
        use crate::state::MAX_BUFFER_CHUNKS;
        let state = AppState::new();
        let id = Uuid::new_v4();
        {
            let mut buffers = state.terminal_buffers.write();
            let buf = buffers.entry(id).or_insert_with(VecDeque::new);
            for i in 0..MAX_BUFFER_CHUNKS + 50 {
                buf.push_back(format!("chunk {i}"));
                if buf.len() > MAX_BUFFER_CHUNKS {
                    buf.pop_front();
                }
            }
        }
        let buffers = state.terminal_buffers.read();
        let buf = buffers.get(&id).unwrap();
        assert_eq!(buf.len(), MAX_BUFFER_CHUNKS);
        // Le premier chunk conserve est le 50e (les 50 premiers ont ete evictes)
        assert_eq!(buf.front().unwrap(), "chunk 50");
    }
}

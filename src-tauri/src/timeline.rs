//! Timeline — journal des événements système
use chrono::{DateTime, Utc};
use parking_lot::RwLock;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

const MAX_EVENTS: usize = 100;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum EventType {
    Spawn,
    Kill,
    Exited,
    Message,
    Lock,
    Conflict,
    Commit,
    HealthCheck,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TimelineEvent {
    pub id: Uuid,
    pub event_type: EventType,
    pub source: String,
    pub description: String,
    pub occurred_at: DateTime<Utc>,
}

impl TimelineEvent {
    pub fn new(event_type: EventType, source: String, description: String) -> Self {
        Self {
            id: Uuid::new_v4(),
            event_type,
            source,
            description,
            occurred_at: Utc::now(),
        }
    }
}

pub struct TimelineStore {
    pub events: RwLock<Vec<TimelineEvent>>,
}

impl TimelineStore {
    pub fn new() -> Self {
        Self {
            events: RwLock::new(Vec::new()),
        }
    }

    pub fn push(&self, event: TimelineEvent) {
        let mut events = self.events.write();
        events.push(event);
        // Garder seulement les MAX_EVENTS derniers
        if events.len() > MAX_EVENTS {
            let drain_count = events.len() - MAX_EVENTS;
            events.drain(0..drain_count);
        }
    }

    pub fn log(&self, event_type: EventType, source: String, description: String) -> TimelineEvent {
        let event = TimelineEvent::new(event_type, source, description);
        self.push(event.clone());
        event
    }

    pub fn get_all(&self) -> Vec<TimelineEvent> {
        self.events.read().clone()
    }

    pub fn get_by_type(&self, event_type: &EventType) -> Vec<TimelineEvent> {
        self.events
            .read()
            .iter()
            .filter(|e| &e.event_type == event_type)
            .cloned()
            .collect()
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
#[tauri::command]
pub fn get_timeline(state: State<'_, Arc<AppState>>) -> Vec<TimelineEvent> {
    state.timeline.get_all()
}

// ---------------------------------------------------------------------------
// Tests unitaires
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn log_ajoute_un_evenement() {
        let store = TimelineStore::new();
        store.log(EventType::Spawn, "terminal-1".to_string(), "Spawn test".to_string());
        assert_eq!(store.get_all().len(), 1);
    }

    #[test]
    fn limite_a_100_evenements() {
        let store = TimelineStore::new();
        for i in 0..110usize {
            store.log(EventType::Spawn, format!("t{i}"), format!("event {i}"));
        }
        assert_eq!(store.get_all().len(), 100);
    }

    #[test]
    fn get_by_type_filtre_correctement() {
        let store = TimelineStore::new();
        store.log(EventType::Spawn, "t1".to_string(), "spawn".to_string());
        store.log(EventType::Kill, "t1".to_string(), "kill".to_string());
        store.log(EventType::Spawn, "t2".to_string(), "spawn".to_string());
        let spawns = store.get_by_type(&EventType::Spawn);
        assert_eq!(spawns.len(), 2);
    }

    #[test]
    fn store_vide_initialement() {
        let store = TimelineStore::new();
        assert!(store.get_all().is_empty());
    }
}

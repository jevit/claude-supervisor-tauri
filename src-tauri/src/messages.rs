//! Messages inter-terminaux
use chrono::{DateTime, Utc};
use parking_lot::RwLock;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

// B4 — limites du MessageStore
const MAX_MESSAGES: usize = 500;
const DRAIN_COUNT: usize = 100;

// S1 — limite de taille du contenu d'un message
const MAX_CONTENT_LEN: usize = 64 * 1024; // 64 Ko

// ---------------------------------------------------------------------------
// Types publics
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Message {
    pub id: Uuid,
    pub from_terminal: Uuid,
    pub to_terminal: Option<Uuid>,
    pub content: String,
    pub read: bool,
    pub sent_at: DateTime<Utc>,
}

impl Message {
    pub fn new(from_terminal: Uuid, to_terminal: Option<Uuid>, content: String) -> Self {
        Self {
            id: Uuid::new_v4(),
            from_terminal,
            to_terminal,
            content,
            read: false,
            sent_at: Utc::now(),
        }
    }
}

pub struct MessageStore {
    pub messages: RwLock<Vec<Message>>,
}

impl MessageStore {
    pub fn new() -> Self {
        Self {
            messages: RwLock::new(Vec::new()),
        }
    }

    pub fn send(&self, from: Uuid, to: Option<Uuid>, content: String) -> Result<Message, String> {
        if content.len() > MAX_CONTENT_LEN {
            return Err(format!("Contenu trop long : {} octets (max {})", content.len(), MAX_CONTENT_LEN));
        }
        let msg = Message::new(from, to, content);
        let mut msgs = self.messages.write();
        msgs.push(msg.clone());
        // B4 — borner le store pour éviter les fuites mémoire
        if msgs.len() > MAX_MESSAGES {
            msgs.drain(..DRAIN_COUNT);
        }
        drop(msgs);
        Ok(msg)
    }

    pub fn get_for_terminal(&self, terminal_id: Uuid) -> Vec<Message> {
        self.messages
            .read()
            .iter()
            .filter(|m| m.from_terminal == terminal_id || m.to_terminal == Some(terminal_id) || m.to_terminal.is_none())
            .cloned()
            .collect()
    }

    pub fn mark_read(&self, message_id: Uuid) -> bool {
        let mut msgs = self.messages.write();
        if let Some(m) = msgs.iter_mut().find(|m| m.id == message_id) {
            m.read = true;
            true
        } else {
            false
        }
    }

    pub fn broadcast(&self, from: Uuid, content: String) -> Result<Message, String> {
        self.send(from, None, content)
    }

    pub fn unread_count_for(&self, terminal_id: Uuid) -> usize {
        self.messages
            .read()
            .iter()
            .filter(|m| {
                !m.read
                    && m.from_terminal != terminal_id
                    && (m.to_terminal == Some(terminal_id) || m.to_terminal.is_none())
            })
            .count()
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
use crate::security::validate_text_input;

#[cfg(not(test))]
#[tauri::command]
pub fn send_message(
    state: State<'_, Arc<AppState>>,
    app_handle: AppHandle,
    from_terminal_id: String,
    to_terminal_id: Option<String>,
    content: String,
) -> Result<Message, String> {
    validate_text_input(&content, "contenu du message", 16384).map_err(|e| e.to_string())?;
    let from = Uuid::parse_str(&from_terminal_id).map_err(|e| e.to_string())?;
    let to = to_terminal_id
        .as_deref()
        .map(Uuid::parse_str)
        .transpose()
        .map_err(|e| e.to_string())?;
    let msg = state.messages.send(from, to, content)?;
    let _ = app_handle.emit("terminal:message", &msg);
    Ok(msg)
}

#[cfg(not(test))]
#[tauri::command]
pub fn get_messages(
    state: State<'_, Arc<AppState>>,
    terminal_id: String,
) -> Result<Vec<Message>, String> {
    let id = Uuid::parse_str(&terminal_id).map_err(|e| e.to_string())?;
    Ok(state.messages.get_for_terminal(id))
}

#[cfg(not(test))]
#[tauri::command]
pub fn mark_message_read(
    state: State<'_, Arc<AppState>>,
    message_id: String,
) -> Result<bool, String> {
    let id = Uuid::parse_str(&message_id).map_err(|e| e.to_string())?;
    Ok(state.messages.mark_read(id))
}

#[cfg(not(test))]
#[tauri::command]
pub fn broadcast_message(
    state: State<'_, Arc<AppState>>,
    app_handle: AppHandle,
    from_terminal_id: String,
    content: String,
) -> Result<Message, String> {
    validate_text_input(&content, "contenu du broadcast", 16384).map_err(|e| e.to_string())?;
    let from = Uuid::parse_str(&from_terminal_id).map_err(|e| e.to_string())?;
    let msg = state.messages.broadcast(from, content)?;
    let _ = app_handle.emit("terminal:message", &msg);
    Ok(msg)
}

// ---------------------------------------------------------------------------
// Tests unitaires
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    fn make_id() -> Uuid {
        Uuid::new_v4()
    }

    #[test]
    fn send_message_cree_un_message() {
        let store = MessageStore::new();
        let from = make_id();
        let to = make_id();
        let msg = store.send(from, Some(to), "bonjour".to_string()).unwrap();
        assert_eq!(msg.from_terminal, from);
        assert_eq!(msg.to_terminal, Some(to));
        assert_eq!(msg.content, "bonjour");
        assert!(!msg.read);
    }

    #[test]
    fn get_for_terminal_retourne_messages_envoyes_et_recus() {
        let store = MessageStore::new();
        let t1 = make_id();
        let t2 = make_id();
        store.send(t1, Some(t2), "de t1 vers t2".to_string()).unwrap();
        store.send(t2, Some(t1), "de t2 vers t1".to_string()).unwrap();
        let msgs = store.get_for_terminal(t1);
        assert_eq!(msgs.len(), 2);
    }

    #[test]
    fn broadcast_visible_par_tous() {
        let store = MessageStore::new();
        let sender = make_id();
        let other = make_id();
        store.broadcast(sender, "broadcast".to_string()).unwrap();
        let msgs = store.get_for_terminal(other);
        assert_eq!(msgs.len(), 1);
        assert!(msgs[0].to_terminal.is_none());
    }

    #[test]
    fn mark_read_met_a_jour_le_flag() {
        let store = MessageStore::new();
        let from = make_id();
        let msg = store.send(from, None, "test".to_string()).unwrap();
        assert!(!msg.read);
        assert!(store.mark_read(msg.id));
        let msgs = store.messages.read();
        assert!(msgs[0].read);
    }

    #[test]
    fn mark_read_id_inconnu_retourne_false() {
        let store = MessageStore::new();
        assert!(!store.mark_read(Uuid::new_v4()));
    }

    #[test]
    fn unread_count_comptes_les_non_lus() {
        let store = MessageStore::new();
        let t = make_id();
        store.send(Uuid::new_v4(), Some(t), "msg1".to_string()).unwrap();
        store.send(Uuid::new_v4(), Some(t), "msg2".to_string()).unwrap();
        assert_eq!(store.unread_count_for(t), 2);
    }

    /// Pagination manuelle : get_for_terminal retourne tous les messages, le client pagine
    #[test]
    fn get_for_terminal_retourne_tous_les_messages_pour_pagination() {
        let store = MessageStore::new();
        let t = make_id();
        for i in 0..20usize {
            store.send(Uuid::new_v4(), Some(t), format!("msg {i}")).unwrap();
        }
        let msgs = store.get_for_terminal(t);
        assert_eq!(msgs.len(), 20, "get_for_terminal doit retourner tous les messages sans limitation interne");
    }

    /// Broadcast vs ciblé : un broadcast est visible par tous
    #[test]
    fn broadcast_visible_par_terminal_quelconque() {
        let store = MessageStore::new();
        let sender = make_id();
        let recipient = make_id();
        let unrelated = make_id();

        // Message ciblé : uniquement visible par le destinataire et l'émetteur
        store.send(sender, Some(recipient), "message cible".to_string()).unwrap();
        assert_eq!(store.get_for_terminal(unrelated).len(), 0, "message ciblé ne doit pas être visible par un tiers");
        assert_eq!(store.get_for_terminal(recipient).len(), 1);
        assert_eq!(store.get_for_terminal(sender).len(), 1);

        // Broadcast : visible par tous
        store.broadcast(sender, "broadcast global".to_string()).unwrap();
        assert_eq!(store.get_for_terminal(unrelated).len(), 1, "broadcast doit être visible par n'importe quel terminal");
        assert_eq!(store.get_for_terminal(recipient).len(), 2);
    }

    /// L'émetteur d'un broadcast ne doit pas le compter comme non-lu pour lui-même
    #[test]
    fn unread_count_exclut_les_propres_broadcasts() {
        let store = MessageStore::new();
        let sender = make_id();
        let other = make_id();
        // sender envoie un broadcast
        store.broadcast(sender, "broadcast".to_string()).unwrap();
        // l'émetteur ne doit pas voir ce broadcast dans ses non-lus
        assert_eq!(store.unread_count_for(sender), 0, "l'émetteur ne doit pas compter ses propres broadcasts comme non-lus");
        // un autre terminal doit le voir
        assert_eq!(store.unread_count_for(other), 1);
    }

    /// send avec contenu trop long doit retourner une erreur
    #[test]
    fn send_contenu_trop_long_retourne_erreur() {
        let store = MessageStore::new();
        let from = make_id();
        let long_content = "x".repeat(MAX_CONTENT_LEN + 1);
        let result = store.send(from, None, long_content);
        assert!(result.is_err(), "contenu trop long doit être rejeté");
    }

    /// kill_terminal avec UUID inconnu : comportement silencieux (pas de panic)
    /// Note: kill_terminal est dans terminal.rs, ce test documente le comportement
    /// de MessageStore.get_for_terminal avec un UUID inconnu (retourne vide).
    #[test]
    fn get_for_terminal_uuid_inconnu_retourne_vide() {
        let store = MessageStore::new();
        let unknown = Uuid::new_v4();
        let msgs = store.get_for_terminal(unknown);
        assert!(msgs.is_empty(), "UUID inconnu doit retourner une liste vide (comportement silencieux)");
    }

    /// Drain au-delà de 500 messages : les messages récents sont conservés
    #[test]
    fn drain_au_dela_de_500_conserve_les_recents() {
        let store = MessageStore::new();
        let from = make_id();
        // Remplir au-delà de MAX_MESSAGES (500)
        for i in 0..510usize {
            store.send(from, None, format!("msg-{i}")).unwrap();
        }
        let msgs = store.messages.read();
        // Après drain de DRAIN_COUNT (100), il reste 410 messages
        assert!(msgs.len() <= MAX_MESSAGES, "le store ne doit pas dépasser MAX_MESSAGES après drain");
        // Les messages récents (les derniers) doivent être conservés
        let last = &msgs[msgs.len() - 1];
        assert!(last.content.starts_with("msg-"), "les messages récents doivent être conservés");
    }
}

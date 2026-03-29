//! Health checks — vérifications périodiques de services
use chrono::{DateTime, Utc};
use parking_lot::RwLock;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

// ---------------------------------------------------------------------------
// Types publics
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HealthResult {
    pub success: bool,
    pub output: String,
    pub checked_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HealthCheck {
    pub id: Uuid,
    pub name: String,
    pub command: String,
    pub cwd: String,
    pub interval_secs: u64,
    pub last_result: Option<HealthResult>,
}

/// Nombre maximal de health checks enregistrés
const MAX_HEALTH_CHECKS: usize = 50;

pub struct HealthStore {
    pub checks: RwLock<Vec<HealthCheck>>,
}

impl HealthStore {
    pub fn new() -> Self {
        Self {
            checks: RwLock::new(Vec::new()),
        }
    }

    pub fn add(&self, name: String, command: String, cwd: String, interval_secs: u64) -> Result<HealthCheck, String> {
        if interval_secs < 5 {
            return Err("Intervalle minimum : 5 secondes".to_string());
        }
        if self.checks.read().len() >= MAX_HEALTH_CHECKS {
            return Err(format!("Limite de {} health checks atteinte", MAX_HEALTH_CHECKS));
        }
        let check = HealthCheck {
            id: Uuid::new_v4(),
            name,
            command,
            cwd,
            interval_secs,
            last_result: None,
        };
        self.checks.write().push(check.clone());
        Ok(check)
    }

    pub fn list(&self) -> Vec<HealthCheck> {
        self.checks.read().clone()
    }

    pub fn delete(&self, id: Uuid) -> bool {
        let mut checks = self.checks.write();
        let before = checks.len();
        checks.retain(|c| c.id != id);
        checks.len() < before
    }

    /// Valide qu'un programme ne contient pas de caractères dangereux d'injection shell.
    pub fn validate_prog(prog: &str) -> Result<(), String> {
        const FORBIDDEN: &[char] = &[';', '&', '|', '>', '<', '\n', '`', '$', '%', '^', '(', ')'];
        if let Some(c) = prog.chars().find(|c| FORBIDDEN.contains(c)) {
            return Err(format!("Caractère interdit dans la commande: '{c}'"));
        }
        Ok(())
    }

    /// Exécute le check et stocke le résultat. Retourne le résultat.
    pub fn run(&self, id: Uuid) -> Option<HealthResult> {
        let (command, cwd) = {
            let checks = self.checks.read();
            checks.iter().find(|c| c.id == id).map(|c| (c.command.clone(), c.cwd.clone()))?
        };

        // Découpe la commande en tokens
        let mut parts = command.split_whitespace();
        let prog = parts.next().unwrap_or("echo");
        let args: Vec<&str> = parts.collect();

        // Valider prog avant exécution
        if let Err(e) = Self::validate_prog(prog) {
            tracing::warn!(id = %id, prog = %prog, err = %e, "health check refusé");
            return Some(HealthResult {
                success: false,
                output: e,
                checked_at: Utc::now(),
            });
        }

        tracing::info!(id = %id, prog = %prog, cwd = %cwd, "health check exécuté");

        let result = std::process::Command::new(prog)
            .args(&args)
            .current_dir(&cwd)
            .output();

        let health_result = match result {
            Ok(output) => HealthResult {
                success: output.status.success(),
                output: String::from_utf8_lossy(&output.stdout).to_string()
                    + &String::from_utf8_lossy(&output.stderr),
                checked_at: Utc::now(),
            },
            Err(e) => HealthResult {
                success: false,
                output: e.to_string(),
                checked_at: Utc::now(),
            },
        };

        // Stocker dans le check
        let mut checks = self.checks.write();
        if let Some(check) = checks.iter_mut().find(|c| c.id == id) {
            check.last_result = Some(health_result.clone());
        }

        Some(health_result)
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
use crate::security::{validate_path, validate_text_input, MAX_NAME_LEN};

#[cfg(not(test))]
#[tauri::command]
pub fn add_health_check(
    state: State<'_, Arc<AppState>>,
    name: String,
    command: String,
    cwd: String,
    interval_secs: u64,
) -> Result<HealthCheck, String> {
    validate_text_input(&name, "nom du health check", MAX_NAME_LEN).map_err(|e| e.to_string())?;
    // Valider tous les tokens de la commande
    for token in command.split_whitespace() {
        HealthStore::validate_prog(token)?;
    }
    // Valider le répertoire de travail
    validate_path(&cwd, crate::security::allowed_base()).map_err(|e| e.to_string())?;
    state.health_checks.add(name, command, cwd, interval_secs)
}

#[cfg(not(test))]
#[tauri::command]
pub fn list_health_checks(state: State<'_, Arc<AppState>>) -> Vec<HealthCheck> {
    state.health_checks.list()
}

#[cfg(not(test))]
#[tauri::command]
pub async fn run_health_check(
    state: State<'_, Arc<AppState>>,
    id: String,
) -> Result<Option<HealthResult>, String> {
    let uid = Uuid::parse_str(&id).map_err(|e| e.to_string())?;

    // Valider prog et cwd avant spawn_blocking (validation de sécurité en amont)
    let (command, cwd) = {
        let checks = state.health_checks.checks.read();
        match checks.iter().find(|c| c.id == uid) {
            Some(c) => (c.command.clone(), c.cwd.clone()),
            None => return Ok(None),
        }
    };
    for token in command.split_whitespace() {
        HealthStore::validate_prog(token).map_err(|e| e.to_string())?;
    }
    validate_path(&cwd, crate::security::allowed_base()).map_err(|e| e.to_string())?;

    // Déléguer à HealthStore::run() via spawn_blocking pour ne pas bloquer Tokio
    let app_state = Arc::clone(state.inner());
    let result = tokio::task::spawn_blocking(move || {
        app_state.health_checks.run(uid)
    })
    .await
    .map_err(|e| e.to_string())?;

    Ok(result)
}

#[cfg(not(test))]
#[tauri::command]
pub fn delete_health_check(
    state: State<'_, Arc<AppState>>,
    id: String,
) -> Result<bool, String> {
    let uid = Uuid::parse_str(&id).map_err(|e| e.to_string())?;
    Ok(state.health_checks.delete(uid))
}

// ---------------------------------------------------------------------------
// Tests unitaires
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn add_cree_un_health_check() {
        let store = HealthStore::new();
        let hc = store.add("ping".to_string(), "echo ok".to_string(), "C:\\".to_string(), 60).unwrap();
        assert_eq!(hc.name, "ping");
        assert!(hc.last_result.is_none());
        assert_eq!(store.list().len(), 1);
    }

    #[test]
    fn delete_supprime_par_id() {
        let store = HealthStore::new();
        let hc = store.add("test".to_string(), "echo ok".to_string(), "C:\\".to_string(), 30).unwrap();
        assert!(store.delete(hc.id));
        assert!(store.list().is_empty());
    }

    #[test]
    fn run_stocke_le_resultat() {
        let store = HealthStore::new();
        let hc = store.add("echo".to_string(), "echo hello".to_string(), "C:\\".to_string(), 10).unwrap();
        let result = store.run(hc.id);
        assert!(result.is_some());
        let checks = store.list();
        assert!(checks[0].last_result.is_some());
    }

    #[test]
    fn run_id_inconnu_retourne_none() {
        let store = HealthStore::new();
        assert!(store.run(Uuid::new_v4()).is_none());
    }

    // --- Tests Q-1 : validate_prog ---

    #[test]
    fn validate_prog_commande_valide() {
        assert!(HealthStore::validate_prog("echo").is_ok());
    }

    #[test]
    fn validate_prog_commande_vide() {
        assert!(HealthStore::validate_prog("").is_ok()); // vide = pas de caractère interdit
    }

    #[test]
    fn validate_prog_refuse_point_virgule() {
        assert!(HealthStore::validate_prog("echo;rm").is_err());
    }

    #[test]
    fn validate_prog_refuse_pipe() {
        assert!(HealthStore::validate_prog("echo|rm").is_err());
    }

    #[test]
    fn validate_prog_refuse_et_commercial() {
        assert!(HealthStore::validate_prog("echo&rm").is_err());
    }

    #[test]
    fn validate_prog_refuse_redirection_sortie() {
        assert!(HealthStore::validate_prog("echo>file").is_err());
    }

    #[test]
    fn validate_prog_refuse_redirection_entree() {
        assert!(HealthStore::validate_prog("cat<file").is_err());
    }

    #[test]
    fn validate_prog_refuse_backtick() {
        assert!(HealthStore::validate_prog("echo`id`").is_err());
    }

    #[test]
    fn validate_prog_refuse_dollar() {
        assert!(HealthStore::validate_prog("echo$HOME").is_err());
    }

    #[test]
    fn validate_prog_refuse_pourcentage() {
        assert!(HealthStore::validate_prog("echo%PATH%").is_err());
    }

    #[test]
    fn validate_prog_refuse_accent_circonflexe() {
        assert!(HealthStore::validate_prog("cmd^dir").is_err());
    }

    #[test]
    fn validate_prog_refuse_parenthese_ouvrante() {
        assert!(HealthStore::validate_prog("cmd(dir").is_err());
    }

    #[test]
    fn validate_prog_refuse_parenthese_fermante() {
        assert!(HealthStore::validate_prog("cmd)dir").is_err());
    }

    #[test]
    fn add_intervalle_trop_court_retourne_erreur() {
        let store = HealthStore::new();
        let result = store.add("test".to_string(), "echo ok".to_string(), "C:\\".to_string(), 4);
        assert!(result.is_err(), "intervalle < 5 secondes doit être refusé");
        assert!(result.unwrap_err().contains("5 secondes"));
    }

    #[test]
    fn add_intervalle_minimum_accepte() {
        let store = HealthStore::new();
        let result = store.add("test".to_string(), "echo ok".to_string(), "C:\\".to_string(), 5);
        assert!(result.is_ok(), "intervalle de 5 secondes doit être accepté");
    }

    #[test]
    fn max_health_checks_limite_atteinte() {
        let store = HealthStore::new();
        for i in 0..MAX_HEALTH_CHECKS {
            store.add(format!("hc-{i}"), "echo ok".to_string(), "C:\\".to_string(), 60).unwrap();
        }
        let result = store.add("un-de-trop".to_string(), "echo ok".to_string(), "C:\\".to_string(), 60);
        assert!(result.is_err(), "doit refuser au-delà de la limite");
        assert!(result.unwrap_err().contains("50"));
    }
}

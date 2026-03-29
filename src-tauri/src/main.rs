#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::Manager;

mod state;
mod context;
mod messages;
mod locks;
mod squads;
mod health;
mod timeline;
mod persistence;
mod security;
#[cfg(not(test))]
mod git;
#[cfg(not(test))]
mod terminal;

use std::sync::Arc;
use state::AppState;
#[cfg(not(test))]
use chrono::Utc;

fn main() {
    // Logging : console (debug) + fichier JSON (debug+)
    // Le fichier logs/app.log est lisible par l'IA pour diagnostiquer
    let log_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.join("logs")))
        .unwrap_or_else(|| std::path::PathBuf::from("logs"));
    let file_appender = tracing_appender::rolling::daily(log_dir, "app.log");
    let (non_blocking, _guard) = tracing_appender::non_blocking(file_appender);

    use tracing_subscriber::prelude::*;
    tracing_subscriber::registry()
        .with(
            tracing_subscriber::fmt::layer()
                .with_filter(
                    tracing_subscriber::EnvFilter::from_default_env()
                        .add_directive("claude_supervisor=debug".parse().unwrap())
                        .add_directive("warn".parse().unwrap()),
                ),
        )
        .with(
            tracing_subscriber::fmt::layer()
                .json()
                .with_writer(non_blocking)
                .with_filter(
                    tracing_subscriber::EnvFilter::new("claude_supervisor=debug,warn"),
                ),
        )
        .init();

    tracing::info!("Démarrage Claude Supervisor");

    let app_state = Arc::new(AppState::new());

    #[cfg(not(test))]
    tauri::Builder::default()
        .manage(app_state.clone())
        .setup(move |app| {
            // B3 — charger l'état persisté au démarrage (bloquant pour garantir état prêt avant UI)
            let handle = app.handle().clone();
            tauri::async_runtime::block_on(async {
                let state: tauri::State<'_, Arc<AppState>> = handle.state();
                let handle2 = handle.clone();
                if let Err(e) = persistence::load_state(state, handle2).await {
                    tracing::warn!("Chargement état persisté échoué : {}", e);
                } else {
                    tracing::info!("État persisté chargé");
                }
            });

            // Item 16 — scheduler automatique des health checks
            let health_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let state: tauri::State<'_, Arc<AppState>> = health_handle.state();
                let checks_snapshot = state.health_checks.list();
                if checks_snapshot.is_empty() {
                    tracing::debug!("Aucun health check à scheduler au démarrage");
                }
                // Boucle de scheduling : toutes les 30s, exécuter les checks dont l'intervalle est écoulé
                let mut interval = tokio::time::interval(tokio::time::Duration::from_secs(30));
                loop {
                    interval.tick().await;
                    let state: tauri::State<'_, Arc<AppState>> = health_handle.state();
                    let checks = state.health_checks.list();
                    let now = chrono::Utc::now();
                    for check in &checks {
                        let should_run = match &check.last_result {
                            Some(result) => {
                                let elapsed = (now - result.checked_at).num_seconds() as u64;
                                elapsed >= check.interval_secs
                            }
                            None => true, // jamais exécuté — exécuter maintenant
                        };
                        if should_run {
                            let check_id = check.id;
                            let state_clone = Arc::clone(state.inner());
                            tokio::task::spawn_blocking(move || {
                                state_clone.health_checks.run(check_id);
                            }).await.ok();
                        }
                    }
                }
            });

            // Item 17 — auto-save périodique toutes les 30s
            let save_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let mut interval = tokio::time::interval(tokio::time::Duration::from_secs(30));
                loop {
                    interval.tick().await;
                    let state: tauri::State<'_, Arc<AppState>> = save_handle.state();
                    // GC des locks périmés (TTL 120s)
                    let gc_count = state.file_locks.gc_stale_locks(120);
                    if gc_count > 0 {
                        tracing::info!(gc_count, "Locks périmés supprimés par GC");
                    }
                    let handle2 = save_handle.clone();
                    if let Err(e) = persistence::save_state(state, handle2).await {
                        tracing::warn!("Auto-save échoué : {}", e);
                    }
                }
            });

            Ok(())
        })
        .on_window_event(move |_window, event| {
            if let tauri::WindowEvent::CloseRequested { .. } = event {
                tracing::info!("Fermeture demandée — nettoyage des PTY actifs");
                // B3 — sauvegarder l'état avant fermeture
                if let Err(e) = persistence::save_state_sync(&app_state, &_window.app_handle()) {
                    tracing::error!("Sauvegarde état échouée à la fermeture : {}", e);
                } else {
                    tracing::info!("État sauvegardé avant fermeture");
                }
                // Vider les writers et masters PTY pour fermer proprement les processus enfants
                app_state.writers.lock().clear();
                // Les PTY_MASTERS sont dans un static — on les vide directement
                if let Some(masters) = terminal::PTY_MASTERS.get() {
                    masters.lock().clear();
                }
                // Marquer tous les terminaux comme Exited
                let mut terminals = app_state.terminals.write();
                for t in terminals.values_mut() {
                    if t.status == state::TerminalStatus::Running {
                        t.status = state::TerminalStatus::Killed;
                        t.exited_at = Some(Utc::now());
                    }
                }
                drop(terminals);
                tracing::info!("Nettoyage PTY terminé");
            }
        })
        .invoke_handler(tauri::generate_handler![
            // Terminal
            terminal::spawn_terminal,
            terminal::write_terminal,
            terminal::resize_terminal,
            terminal::kill_terminal,
            terminal::kill_all_terminals,
            terminal::list_terminals,
            terminal::rename_terminal,
            terminal::get_file_activity,
            terminal::get_terminal_buffer,
            // Git
            git::get_git_status,
            git::get_git_diff,
            git::git_stage,
            git::git_unstage,
            git::git_commit,
            git::git_branches,
            git::git_log,
            git::git_create_branch,
            git::git_switch_branch,
            git::git_delete_branch,
            git::git_discard,
            git::git_push,
            // Context
            context::context_get_all,
            context::context_set,
            context::context_delete,
            context::context_get_history,
            // Messages
            messages::send_message,
            messages::get_messages,
            messages::mark_message_read,
            messages::broadcast_message,
            // Locks
            locks::lock_file,
            locks::unlock_file,
            locks::list_locks,
            locks::get_conflicts,
            // Squads
            squads::create_squad,
            squads::list_squads,
            squads::get_squad,
            squads::delete_squad,
            squads::start_squad,
            // Health
            health::add_health_check,
            health::list_health_checks,
            health::run_health_check,
            health::delete_health_check,
            // Timeline
            timeline::get_timeline,
        ])
        .run(tauri::generate_context!())
        .expect("Erreur au démarrage de l'application Tauri");
}

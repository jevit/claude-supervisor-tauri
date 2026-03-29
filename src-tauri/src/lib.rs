// state est compilé pour les tests (pas de dépendance Tauri/wry)
pub mod state;
pub mod git;
pub mod context;
pub mod messages;
pub mod locks;
pub mod squads;
pub mod health;
pub mod timeline;
pub mod persistence;
pub mod security;
// terminal n'est pas inclus en mode test car il dépend de Tauri/WebView2/portable-pty
// (ces dépendances provoquent STATUS_ENTRYPOINT_NOT_FOUND avec MinGW en test mode)
// Les tests de terminal.rs sont accessibles via `cargo test --test-threads=1 -p claude-supervisor terminal`
// en compilant uniquement le binaire avec les features Tauri.
#[cfg(not(test))]
pub mod terminal;

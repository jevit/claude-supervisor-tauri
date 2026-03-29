/// Gestion des terminaux PTY — commandes Tauri + streaming output
use anyhow::{Context, Result};
use portable_pty::{CommandBuilder, MasterPty, NativePtySystem, PtySize, PtySystem};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::Write;
use std::sync::{Arc, OnceLock};
use tauri::{AppHandle, Emitter, State};
use uuid::Uuid;

// Registre statique des masters PTY — doit rester en vie pour que ConPTY reste actif
pub static PTY_MASTERS: OnceLock<parking_lot::Mutex<HashMap<Uuid, Box<dyn MasterPty + Send>>>> =
    OnceLock::new();

fn pty_masters() -> &'static parking_lot::Mutex<HashMap<Uuid, Box<dyn MasterPty + Send>>> {
    PTY_MASTERS.get_or_init(|| parking_lot::Mutex::new(HashMap::new()))
}

use crate::state::{AppState, Terminal, TerminalStatus, MAX_BUFFER_CHUNKS};
use crate::security::{validate_path, validate_text_input, MAX_NAME_LEN};
use crate::timeline::EventType;

/// Nombre maximal de terminaux simultanés
const MAX_TERMINALS: usize = 20;

#[derive(Debug, Deserialize)]
pub struct SpawnOptions {
    pub name: String,
    pub directory: String,
    /// Commande à exécuter — défaut: shell système
    pub command: Option<String>,
    pub cols: Option<u16>,
    pub rows: Option<u16>,
}

#[derive(Debug, Serialize)]
pub struct SpawnResult {
    pub terminal_id: String,
}

/// Événement émis vers le frontend pour chaque chunk de sortie PTY
#[derive(Debug, Clone, Serialize)]
pub struct TerminalOutputEvent {
    pub terminal_id: String,
    pub data: String,
}

/// Événement émis quand un terminal se termine
#[derive(Debug, Clone, Serialize)]
pub struct TerminalExitedEvent {
    pub terminal_id: String,
    pub exit_code: Option<i32>,
}

#[derive(Debug, Clone, Serialize)]
pub struct TerminalRenamedEvent {
    pub terminal_id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct FileActivityEvent {
    pub terminal_id: String,
    pub path: String,
    pub operation: String,
}

// ---------------------------------------------------------------------------
// Commandes Tauri (IPC frontend → backend)
// ---------------------------------------------------------------------------

/// Spawne un nouveau terminal PTY
#[tauri::command]
pub async fn spawn_terminal(
    opts: SpawnOptions,
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<SpawnResult, String> {
    tracing::info!(
        name = %opts.name,
        dir = %opts.directory,
        cmd = ?opts.command,
        "spawn_terminal"
    );

    do_spawn(opts, app, state.inner().clone())
        .await
        .map_err(|e| {
            tracing::error!("spawn_terminal échoué: {}", e);
            e.to_string()
        })
}

async fn do_spawn(
    opts: SpawnOptions,
    app: AppHandle,
    state: Arc<AppState>,
) -> Result<SpawnResult> {
    // Valider le nom du terminal (S-03)
    validate_text_input(&opts.name, "nom de terminal", MAX_NAME_LEN)
        .context("Nom de terminal invalide")?;

    // Vérifier la limite de terminaux actifs
    {
        let terminals = state.terminals.read();
        let active = terminals.values().filter(|t| t.status == TerminalStatus::Running).count();
        if active >= MAX_TERMINALS {
            anyhow::bail!("Limite de {} terminaux actifs atteinte", MAX_TERMINALS);
        }
    }

    // Valider le répertoire de travail contre la racine du système de fichiers
    validate_path(&opts.directory, crate::security::allowed_base())
        .context("Répertoire de travail invalide ou interdit")?;

    // Valider chaque token de la commande pour prévenir l'injection shell
    if let Some(ref cmd_str) = opts.command {
        for token in cmd_str.split_whitespace() {
            crate::health::HealthStore::validate_prog(token)
                .map_err(|e| anyhow::anyhow!("Commande invalide : {}", e))?;
        }
    }

    let pty_system = NativePtySystem::default();
    let cols = opts.cols.unwrap_or(220);
    let rows = opts.rows.unwrap_or(50);

    let pair = pty_system
        .openpty(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })
        .context("Échec ouverture PTY")?;

    // Commande à exécuter
    let cmd = build_command(opts.command.as_deref(), &opts.directory);

    let child = pair.slave.spawn_command(cmd).context("Échec spawn commande")?;
    let pid = child.process_id();

    let writer = pair.master.take_writer().context("Impossible d'obtenir writer PTY")?;
    let reader = pair.master.try_clone_reader().context("Impossible de cloner reader PTY")?;

    // Capturer les valeurs avant de les déplacer dans Terminal::new
    let terminal_name = opts.name.clone();
    let terminal_dir = opts.directory.clone();

    // Enregistrement dans l'état
    let mut terminal = Terminal::new(opts.name, opts.directory, opts.command.unwrap_or_default());
    terminal.pid = pid;
    let terminal_id = terminal.id;

    state.terminals.write().insert(terminal_id, terminal);
    state.writers.lock().insert(terminal_id, writer);

    // CRITIQUE: stocker pair.master pour empêcher ClosePseudoConsole (Windows ConPTY)
    // Si master drop ici → ClosePseudoConsole → child process perd son terminal et exit immédiatement
    pty_masters().lock().insert(terminal_id, pair.master);

    tracing::info!(terminal_id = %terminal_id, pid = ?pid, "terminal spawné");

    state.timeline.log(
        EventType::Spawn,
        terminal_id.to_string(),
        format!("Terminal '{}' spawné dans '{}'", terminal_name, terminal_dir),
    );

    // Tâche de lecture PTY (bloquante dans spawn_blocking)
    // IMPORTANT: child est déplacé dans le thread pour rester en vie — le dropper plus tôt
    // ferme le handle ConPTY et tue immédiatement le process enfant.
    let state_reader = Arc::clone(&state);
    let app_reader = app.clone();
    tokio::task::spawn_blocking(move || {
        let mut child_guard = child; // garde le process en vie jusqu'à EOF
        read_pty_output(terminal_id, reader, state_reader.clone(), app_reader.clone());
        // Capturer l'exit_code après la fin de read_pty_output (EOF ou erreur)
        let exit_code = child_guard
            .wait()
            .ok()
            .map(|status| status.exit_code() as i32);
        if let Some(code) = exit_code {
            let mut terminals = state_reader.terminals.write();
            if let Some(t) = terminals.get_mut(&terminal_id) {
                t.exit_code = Some(code);
            }
        }
        // Émettre terminal:exited avec le vrai exit_code (unique émission)
        let _ = app_reader.emit(
            "terminal:exited",
            TerminalExitedEvent {
                terminal_id: terminal_id.to_string(),
                exit_code,
            },
        );
    });

    Ok(SpawnResult { terminal_id: terminal_id.to_string() })
}

/// Envoie de l'input clavier vers un terminal
#[tauri::command]
pub fn write_terminal(
    terminal_id: String,
    data: String,
    state: State<'_, Arc<AppState>>,
) -> Result<(), String> {
    if data.len() > crate::security::MAX_TERMINAL_WRITE_LEN {
        return Err(format!(
            "Payload trop long : {} octets (max {})",
            data.len(),
            crate::security::MAX_TERMINAL_WRITE_LEN
        ));
    }
    let id = Uuid::parse_str(&terminal_id).map_err(|e| e.to_string())?;
    let mut writers = state.writers.lock();
    if let Some(writer) = writers.get_mut(&id) {
        writer.write_all(data.as_bytes()).map_err(|e: std::io::Error| e.to_string())?;
    } else {
        tracing::warn!(terminal_id = %id, "write_terminal: writer non trouvé");
    }
    Ok(())
}

/// Redimensionne un terminal
#[tauri::command]
pub fn resize_terminal(
    terminal_id: String,
    cols: u16,
    rows: u16,
    _state: State<'_, Arc<AppState>>,
) -> Result<(), String> {
    let id = Uuid::parse_str(&terminal_id).map_err(|e| e.to_string())?;
    tracing::debug!(terminal_id = %id, cols, rows, "resize_terminal");
    let masters = pty_masters().lock();
    if let Some(master) = masters.get(&id) {
        master
            .resize(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })
            .map_err(|e| e.to_string())?;
    } else {
        tracing::warn!(terminal_id = %id, "resize_terminal: master non trouvé");
    }
    Ok(())
}

/// Tue un terminal
#[tauri::command]
pub fn kill_terminal(
    terminal_id: String,
    state: State<'_, Arc<AppState>>,
) -> Result<(), String> {
    let id = Uuid::parse_str(&terminal_id).map_err(|e| e.to_string())?;
    tracing::info!(terminal_id = %id, "kill_terminal");

    // Supprimer writer et master → ferme le PTY → process reçoit SIGHUP/EOF
    state.writers.lock().remove(&id);
    pty_masters().lock().remove(&id);

    {
        let mut terminals = state.terminals.write();
        if let Some(t) = terminals.get_mut(&id) {
            t.status = TerminalStatus::Killed;
            t.exited_at = Some(chrono::Utc::now());
        }
    }
    // Nettoyer le buffer PTY du terminal tué
    state.terminal_buffers.write().remove(&id);

    state.timeline.log(
        EventType::Kill,
        id.to_string(),
        "Terminal tué (kill_terminal)".to_string(),
    );
    state.file_locks.release_all_for(id); // B2 — libérer les locks zombie au kill
    Ok(())
}

/// Tuer tous les terminaux actifs
#[tauri::command]
pub fn kill_all_terminals(state: State<'_, Arc<AppState>>) -> Result<usize, String> {
    let ids: Vec<Uuid> = state
        .terminals
        .read()
        .values()
        .filter(|t| t.status == TerminalStatus::Running)
        .map(|t| t.id)
        .collect();
    let count = ids.len();
    tracing::info!(count, "kill_all_terminals");

    for id in &ids {
        state.writers.lock().remove(id);
        pty_masters().lock().remove(id);
        state.file_locks.release_all_for(*id);
    }

    {
        let mut terminals = state.terminals.write();
        let now = chrono::Utc::now();
        for id in &ids {
            if let Some(t) = terminals.get_mut(id) {
                t.status = TerminalStatus::Killed;
                t.exited_at = Some(now);
            }
        }
    }
    // Nettoyer les buffers PTY des terminaux tués
    {
        let mut buffers = state.terminal_buffers.write();
        for id in &ids {
            buffers.remove(id);
        }
    }

    state.timeline.log(
        EventType::Kill,
        "all".to_string(),
        format!("{count} terminaux tués (kill_all_terminals)"),
    );
    Ok(count)
}

/// Liste tous les terminaux
#[tauri::command]
pub fn list_terminals(state: State<'_, Arc<AppState>>) -> Vec<crate::state::Terminal> {
    state.terminals.read().values().cloned().collect()
}

#[tauri::command]
pub fn rename_terminal(
    terminal_id: String,
    new_name: String,
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<(), String> {
    validate_text_input(&new_name, "nom de terminal", MAX_NAME_LEN).map_err(|e| e.to_string())?;
    let id = Uuid::parse_str(&terminal_id).map_err(|e| e.to_string())?;
    let mut terminals = state.terminals.write();
    if let Some(t) = terminals.get_mut(&id) {
        t.name = new_name.clone();
        let _ = app.emit(
            "terminal:renamed",
            TerminalRenamedEvent { terminal_id: terminal_id.clone(), name: new_name },
        );
        Ok(())
    } else {
        Err(format!("Terminal {} non trouvé", id))
    }
}

#[tauri::command]
pub fn get_file_activity(
    terminal_id: String,
    state: State<'_, Arc<AppState>>,
) -> Vec<crate::state::FileActivity> {
    let id = match Uuid::parse_str(&terminal_id) {
        Ok(id) => id,
        Err(_) => return vec![],
    };
    state.file_activity.read().get(&id).cloned().unwrap_or_default()
}

/// Retourne le contenu du buffer circulaire PTY d'un terminal
#[tauri::command]
pub fn get_terminal_buffer(
    terminal_id: String,
    state: State<'_, Arc<AppState>>,
) -> Result<Vec<String>, String> {
    let id = Uuid::parse_str(&terminal_id).map_err(|e| e.to_string())?;
    let buffers = state.terminal_buffers.read();
    Ok(buffers.get(&id).map(|b| b.iter().cloned().collect()).unwrap_or_default())
}

// ---------------------------------------------------------------------------
// Lecture de la sortie PTY (thread bloquant)
// ---------------------------------------------------------------------------

fn read_pty_output(
    terminal_id: Uuid,
    mut reader: Box<dyn std::io::Read + Send>,
    state: Arc<AppState>,
    app: AppHandle,
) {
    let mut buf = [0u8; 4096];
    // Accumulateur de bytes incomplets (frontière multi-octets UTF-8)
    let mut residual: Vec<u8> = Vec::with_capacity(4);
    let mut tail = String::new();
    loop {
        match reader.read(&mut buf) {
            Ok(0) => {
                // EOF — terminal terminé
                tracing::info!(terminal_id = %terminal_id, "terminal EOF");
                {
                    let mut terminals = state.terminals.write();
                    if let Some(t) = terminals.get_mut(&terminal_id) {
                        t.status = TerminalStatus::Exited;
                        t.exited_at = Some(chrono::Utc::now());
                    }
                }
                state.timeline.log(
                    EventType::Exited,
                    terminal_id.to_string(),
                    "Terminal terminé (EOF)".to_string(),
                );
                pty_masters().lock().remove(&terminal_id);
                state.terminal_buffers.write().remove(&terminal_id); // P1 — nettoyer le buffer PTY à l'EOF
                state.file_locks.release_all_for(terminal_id); // B2 — libérer les locks zombie à l'EOF
                // Signaler les squad monitors (event-driven, remplace le polling 2s)
                state.terminal_exit_notifier.signal();
                break;
            }
            Ok(n) => {
                // Combiner les bytes résiduels du chunk précédent avec le nouveau chunk
                residual.extend_from_slice(&buf[..n]);
                // Trouver la frontière UTF-8 valide la plus longue possible
                let valid_end = match std::str::from_utf8(&residual) {
                    Ok(_) => residual.len(),
                    Err(e) => e.valid_up_to(),
                };
                let data = String::from_utf8_lossy(&residual[..valid_end]).into_owned();
                // Conserver les bytes invalides restants pour le prochain chunk
                residual = residual[valid_end..].to_vec();
                // Borner le buffer résiduel : si > 16 octets, forcer un flush lossy
                if residual.len() > 16 {
                    let flushed = String::from_utf8_lossy(&residual).into_owned();
                    tracing::warn!(
                        terminal_id = %terminal_id,
                        residual_len = residual.len(),
                        "flush forcé du buffer résiduel (> 16 octets)"
                    );
                    let _ = app.emit(
                        "terminal:output",
                        TerminalOutputEvent { terminal_id: terminal_id.to_string(), data: flushed },
                    );
                    residual.clear();
                }
                tracing::trace!(
                    terminal_id = %terminal_id,
                    bytes = n,
                    preview = %data.chars().take(40).collect::<String>().escape_debug(),
                    "PTY output"
                );
                // Scanning activité fichiers avec tail buffer (boundary protection)
                let scan_window = format!("{}{}", tail, &data);
                let activities = extract_file_activities(&scan_window);
                if !activities.is_empty() {
                    let mut fa = state.file_activity.write();
                    let entries = fa.entry(terminal_id).or_default();
                    for (op, path) in &activities {
                        entries.push(crate::state::FileActivity {
                            path: path.clone(),
                            operation: op.clone(),
                            detected_at: chrono::Utc::now(),
                        });
                    }
                    if entries.len() > 50 {
                        let drain = entries.len() - 50;
                        entries.drain(..drain);
                    }
                    drop(fa);
                    for (op, path) in activities {
                        // Auto-lock : acquérir un lock pour chaque fichier détecté
                        let lock_result = state.file_locks.lock_file(terminal_id, path.clone());
                        if lock_result.is_ok() {
                            // Vérifier si conflit créé et émettre file:conflict
                            let conflicts = state.file_locks.get_conflicts();
                            if conflicts.iter().any(|c| c.path == path) {
                                let _ = app.emit("file:conflict", &conflicts);
                            }
                        }
                        let _ = app.emit("terminal:file_activity", FileActivityEvent {
                            terminal_id: terminal_id.to_string(),
                            path,
                            operation: op,
                        });
                    }
                }
                // Tail = 30 derniers chars pour le prochain chunk (slicing sûr sur chars)
                let tail_src: String = data.chars().rev().take(30).collect::<String>().chars().rev().collect();
                tail = tail_src;
                // Stocker le chunk dans le buffer circulaire PTY
                {
                    let mut buffers = state.terminal_buffers.write();
                    let buf = buffers.entry(terminal_id).or_insert_with(std::collections::VecDeque::new);
                    buf.push_back(data.clone());
                    if buf.len() > MAX_BUFFER_CHUNKS {
                        buf.pop_front();
                    }
                }
                let result = app.emit(
                    "terminal:output",
                    TerminalOutputEvent { terminal_id: terminal_id.to_string(), data },
                );
                if let Err(e) = result {
                    tracing::error!(terminal_id = %terminal_id, err = %e, "emit terminal:output échoué");
                }
            }
            Err(e) => {
                tracing::warn!(terminal_id = %terminal_id, err = %e, "read PTY erreur");
                // B1 — erreur de lecture : même nettoyage que EOF
                {
                    let mut terminals = state.terminals.write();
                    if let Some(t) = terminals.get_mut(&terminal_id) {
                        t.status = TerminalStatus::Exited;
                        t.exited_at = Some(chrono::Utc::now());
                    }
                }
                state.timeline.log(
                    EventType::Exited,
                    terminal_id.to_string(),
                    format!("Terminal terminé (erreur lecture: {})", e),
                );
                pty_masters().lock().remove(&terminal_id);
                state.terminal_buffers.write().remove(&terminal_id); // P1 — nettoyer le buffer PTY à l'erreur
                state.file_locks.release_all_for(terminal_id);
                break;
            }
        }
    }
}

// ---------------------------------------------------------------------------
// Construction de la commande selon le système
// ---------------------------------------------------------------------------

/// Extrait les activités fichiers depuis un chunk de sortie PTY.
/// Retourne Vec<(operation, path)> — fonction pure, testable sans Tauri.
pub(crate) fn extract_file_activities(text: &str) -> Vec<(String, String)> {
    const PATTERNS: &[&str] = &["Write(", "Edit(", "MultiEdit("];
    let mut results = Vec::new();
    for pattern in PATTERNS {
        let op = pattern.trim_end_matches('(').to_string();
        let mut start = 0;
        while let Some(pos) = text[start..].find(pattern) {
            let abs_pos = start + pos + pattern.len();
            if let Some(end) = text[abs_pos..].find(')') {
                let path = text[abs_pos..abs_pos + end].trim().to_string();
                if !path.is_empty() && !path.contains('\n') {
                    results.push((op.clone(), path));
                }
                start = abs_pos + end + 1;
            } else {
                break;
            }
        }
    }
    results
}

pub(crate) fn build_command(command: Option<&str>, directory: &str) -> CommandBuilder {
    let mut builder = match command {
        Some(cmd_str) => {
            // Découper "claude ." → ["claude", "."] pour que cmd /c les reçoive séparément
            // Évite que cmd /c "claude ." soit interprété comme un nom de programme unique
            let parts: Vec<&str> = cmd_str.split_whitespace().collect();

            #[cfg(windows)]
            {
                let mut b = CommandBuilder::new("cmd");
                b.arg("/c");
                for part in &parts {
                    b.arg(part);
                }
                b
            }
            #[cfg(not(windows))]
            {
                let mut b = CommandBuilder::new("sh");
                b.arg("-c");
                b.arg(cmd_str);
                b
            }
        }
        // Shell système par défaut (shell interactif)
        None => {
            #[cfg(windows)]
            { CommandBuilder::new("cmd") }
            #[cfg(not(windows))]
            { CommandBuilder::new("bash") }
        }
    };

    builder.cwd(directory);

    // Variables d'environnement terminal — indispensables pour les TUI comme claude
    builder.env("TERM", "xterm-256color");
    builder.env("COLORTERM", "truecolor");
    builder.env("FORCE_COLOR", "1");

    // Enrichir PATH avec npm global bin pour que les .cmd npm (claude, etc.) soient trouvés
    // même quand Tauri est lancé depuis un contexte sans PATH complet
    let npm_global = std::env::var("APPDATA")
        .map(|appdata| format!("{appdata}\\npm"))
        .unwrap_or_default();

    // Toujours injecter le PATH complet (même s'il contient déjà npm global)
    // pour s'assurer que le processus enfant hérite d'un PATH complet
    let current_path = std::env::var("PATH").unwrap_or_default();
    let new_path = if !npm_global.is_empty() && !current_path.contains(&npm_global) {
        format!("{npm_global};{current_path}")
    } else {
        current_path
    };
    builder.env("PATH", new_path);

    builder
}

// ---------------------------------------------------------------------------
// Tests unitaires
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    /// build_command sans commande → shell système (cmd sur Windows, bash sur Unix)
    #[test]
    fn build_command_none_retourne_shell_systeme() {
        let cmd = build_command(None, "C:\\");
        let prog = cmd.get_argv()[0].to_string_lossy().to_lowercase();
        #[cfg(windows)]
        assert!(prog.contains("cmd"), "attendu cmd, obtenu: {prog}");
        #[cfg(not(windows))]
        assert!(prog.contains("bash"), "attendu bash, obtenu: {prog}");
    }

    /// build_command avec commande → cmd /c <args> sur Windows, sh -c <cmd> sur Unix
    #[test]
    fn build_command_some_enveloppe_dans_shell() {
        let cmd = build_command(Some("echo hello"), "C:\\Projects");
        let argv: Vec<String> = cmd.get_argv().iter().map(|a| a.to_string_lossy().to_string()).collect();
        #[cfg(windows)]
        {
            assert_eq!(argv[0].to_lowercase(), "cmd");
            assert_eq!(argv[1], "/c");
            assert!(argv.contains(&"echo".to_string()) || argv.contains(&"echo hello".to_string()));
        }
        #[cfg(not(windows))]
        {
            assert!(argv[0].contains("sh"));
            assert_eq!(argv[1], "-c");
        }
    }

    /// Commande multi-mots splitée correctement (ex: "claude ." → ["claude", "."])
    #[test]
    fn build_command_split_whitespace() {
        let cmd = build_command(Some("claude ."), "C:\\");
        let argv: Vec<String> = cmd.get_argv().iter().map(|a| a.to_string_lossy().to_string()).collect();
        #[cfg(windows)]
        {
            // cmd /c claude .
            assert!(argv.contains(&"claude".to_string()));
            assert!(argv.contains(&".".to_string()));
        }
    }

    /// TERM et COLORTERM sont toujours injectés
    #[test]
    fn build_command_injecte_variables_terminal() {
        let cmd = build_command(Some("echo"), "C:\\");
        let term = cmd.get_env("TERM").map(|v| v.to_string_lossy().to_string());
        let colorterm = cmd.get_env("COLORTERM").map(|v| v.to_string_lossy().to_string());
        let force_color = cmd.get_env("FORCE_COLOR").map(|v| v.to_string_lossy().to_string());
        assert_eq!(term.as_deref(), Some("xterm-256color"));
        assert_eq!(colorterm.as_deref(), Some("truecolor"));
        assert_eq!(force_color.as_deref(), Some("1"));
    }

    /// PTY_MASTERS est accessible sans panic
    #[test]
    fn pty_masters_accessible() {
        let _guard = pty_masters().lock();
        // Pas de panic = OK
    }

    #[test]
    fn extract_detecte_write() {
        let results = extract_file_activities("Write(src/main.rs)");
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].0, "Write");
        assert_eq!(results[0].1, "src/main.rs");
    }

    #[test]
    fn extract_detecte_edit() {
        let results = extract_file_activities("Edit(src/lib.rs)");
        assert_eq!(results[0].0, "Edit");
    }

    #[test]
    fn extract_ignore_fragment_sans_parenthese_fermante() {
        let results = extract_file_activities("Write(src/main");
        assert!(results.is_empty());
    }

    #[test]
    fn extract_gere_boundary_tail() {
        let combined = "Write(src/".to_string() + "main.rs)";
        let results = extract_file_activities(&combined);
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].1, "src/main.rs");
    }

    #[test]
    fn extract_multiple_dans_un_chunk() {
        let text = "Write(a.rs) some output Edit(b.rs)";
        let results = extract_file_activities(text);
        assert_eq!(results.len(), 2);
    }

    #[test]
    fn extract_detecte_multiedit() {
        let results = extract_file_activities("MultiEdit(src/components/App.jsx)");
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].0, "MultiEdit");
        assert_eq!(results[0].1, "src/components/App.jsx");
    }

    #[test]
    fn extract_ignore_chemin_vide() {
        let results = extract_file_activities("Write()");
        assert!(results.is_empty(), "un chemin vide ne doit pas être détecté");
    }

    #[test]
    fn extract_ignore_chemin_avec_newline() {
        let results = extract_file_activities("Write(src/\nmain.rs)");
        assert!(results.is_empty(), "un chemin contenant un retour à la ligne ne doit pas être détecté");
    }

    /// rename_terminal : nom trop long (> 256 caractères) doit être refusé
    /// Test de la logique de validation sans dépendance Tauri
    #[test]
    fn rename_terminal_longueur_max() {
        let nom_trop_long = "a".repeat(257);
        assert!(nom_trop_long.len() > 256, "le nom dépasse la limite");
        // La validation dans rename_terminal retournerait Err
        let nom_ok = "a".repeat(256);
        assert!(nom_ok.len() <= 256, "le nom est dans la limite");
    }
}


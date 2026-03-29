//! Opérations git via CLI — commandes pures testables + wrappers Tauri
use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use std::process::Command;

#[cfg(not(test))]
use crate::security::{validate_path, validate_text_input, MAX_COMMIT_MSG_LEN};
#[cfg(not(test))]
use std::sync::Arc;
#[cfg(not(test))]
use tauri::State;
#[cfg(not(test))]
use crate::state::AppState;
#[cfg(not(test))]
use crate::timeline::EventType;

// ---------------------------------------------------------------------------
// Types publics
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GitFile {
    pub path: String,
    /// Statut porcelain v1 : "M", "A", "D", "?", "MM", "AM", etc.
    pub status: String,
    /// true si le fichier est dans l'index (staged)
    pub staged: bool,
}

// ---------------------------------------------------------------------------
// Fonctions pures (testables sans Tauri)
// ---------------------------------------------------------------------------

pub fn parse_git_status(porcelain: &str) -> Vec<GitFile> {
    porcelain
        .lines()
        .filter(|line| line.len() >= 4)
        .map(|line| {
            let xy = &line[..2];
            let path = line[3..].trim().to_string();
            let status = if xy.starts_with('?') {
                "?".to_string()
            } else {
                xy.trim().to_string()
            };
            // staged = X (index) != ' ' et != '?'
            let x = xy.chars().next().unwrap_or(' ');
            let staged = x != ' ' && x != '?';
            GitFile { path, status, staged }
        })
        .collect()
}

pub fn extract_commit_hash(git_output: &str) -> Option<String> {
    // Format: "[branch abc1234] message" — cherche un token hex de 7 chars
    // Le hash peut être suivi de ']', on le strip avant de tester
    git_output
        .split_whitespace()
        .filter_map(|w| {
            let w = w.trim_matches(|c: char| !c.is_ascii_hexdigit());
            if w.len() == 7 && w.chars().all(|c| c.is_ascii_hexdigit()) {
                Some(w.to_string())
            } else {
                None
            }
        })
        .next()
}

pub fn get_git_status_impl(directory: &str) -> Result<Vec<GitFile>> {
    let output = Command::new("git")
        .args(["-C", directory, "status", "--porcelain=v1"])
        .output()
        .context("git status échoué")?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(anyhow::anyhow!("git status: {}", stderr.trim()));
    }
    Ok(parse_git_status(&String::from_utf8_lossy(&output.stdout)))
}

pub fn get_git_diff_impl(directory: &str, file_path: Option<&str>, staged: bool) -> Result<String> {
    let mut args = vec!["-C", directory, "diff", "--unified=3"];
    if staged {
        args.push("--cached");
    }
    if let Some(fp) = file_path {
        args.push("--");
        args.push(fp);
    }
    let output = Command::new("git")
        .args(&args)
        .output()
        .context("git diff échoué")?;
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

pub fn git_stage_impl(directory: &str, file_path: &str) -> Result<()> {
    let output = Command::new("git")
        .args(["-C", directory, "add", "--", file_path])
        .output()
        .context("git add échoué")?;
    if !output.status.success() {
        return Err(anyhow::anyhow!("{}", String::from_utf8_lossy(&output.stderr).trim()));
    }
    Ok(())
}

pub fn git_unstage_impl(directory: &str, file_path: &str) -> Result<()> {
    let output = Command::new("git")
        .args(["-C", directory, "restore", "--staged", "--", file_path])
        .output()
        .context("git restore échoué")?;
    if !output.status.success() {
        return Err(anyhow::anyhow!("{}", String::from_utf8_lossy(&output.stderr).trim()));
    }
    Ok(())
}

pub fn git_commit_impl(directory: &str, message: &str) -> Result<String> {
    let output = Command::new("git")
        .args(["-C", directory, "commit", "-m", message])
        .output()
        .context("git commit échoué")?;
    if !output.status.success() {
        return Err(anyhow::anyhow!("{}", String::from_utf8_lossy(&output.stderr).trim()));
    }
    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    Ok(extract_commit_hash(&stdout).unwrap_or_default())
}

// ---------------------------------------------------------------------------
// Types et fonctions pures — branches & log
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GitBranch {
    pub name: String,
    pub is_current: bool,
    pub is_remote: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GitLogEntry {
    pub hash: String,
    pub author: String,
    pub date: String,
    pub message: String,
}

pub fn parse_branches(output: &str) -> Vec<GitBranch> {
    output
        .lines()
        .filter(|l| !l.trim().is_empty())
        .filter(|l| !l.contains("HEAD detached") && !l.contains("->"))
        .map(|line| {
            let is_current = line.starts_with('*');
            let name = line.trim_start_matches('*').trim().to_string();
            let is_remote = name.starts_with("remotes/");
            GitBranch { name, is_current, is_remote }
        })
        .collect()
}

pub fn parse_log(output: &str) -> Vec<GitLogEntry> {
    output
        .lines()
        .filter(|l| !l.trim().is_empty())
        .filter_map(|line| {
            // Format: hash|author|date|message
            let parts: Vec<&str> = line.splitn(4, '|').collect();
            if parts.len() == 4 {
                Some(GitLogEntry {
                    hash: parts[0].to_string(),
                    author: parts[1].to_string(),
                    date: parts[2].to_string(),
                    message: parts[3].to_string(),
                })
            } else {
                None
            }
        })
        .collect()
}

pub fn git_branches_impl(directory: &str) -> Result<Vec<GitBranch>> {
    let output = Command::new("git")
        .args(["-C", directory, "branch", "-a"])
        .output()
        .context("git branch échoué")?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(anyhow::anyhow!("git branch: {}", stderr.trim()));
    }
    Ok(parse_branches(&String::from_utf8_lossy(&output.stdout)))
}

pub fn git_log_impl(directory: &str, count: u32) -> Result<Vec<GitLogEntry>> {
    let n = format!("-{}", count.min(100));
    let output = Command::new("git")
        .args(["-C", directory, "log", &n, "--format=%h|%an|%ai|%s"])
        .output()
        .context("git log échoué")?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(anyhow::anyhow!("git log: {}", stderr.trim()));
    }
    Ok(parse_log(&String::from_utf8_lossy(&output.stdout)))
}

pub fn git_create_branch_impl(directory: &str, branch_name: &str) -> Result<()> {
    let output = Command::new("git")
        .args(["-C", directory, "checkout", "-b", branch_name])
        .output()
        .context("git checkout -b échoué")?;
    if !output.status.success() {
        return Err(anyhow::anyhow!("{}", String::from_utf8_lossy(&output.stderr).trim()));
    }
    Ok(())
}

pub fn git_switch_branch_impl(directory: &str, branch_name: &str) -> Result<()> {
    let output = Command::new("git")
        .args(["-C", directory, "checkout", branch_name])
        .output()
        .context("git checkout échoué")?;
    if !output.status.success() {
        return Err(anyhow::anyhow!("{}", String::from_utf8_lossy(&output.stderr).trim()));
    }
    Ok(())
}

pub fn git_delete_branch_impl(directory: &str, branch_name: &str) -> Result<()> {
    let output = Command::new("git")
        .args(["-C", directory, "branch", "-d", branch_name])
        .output()
        .context("git branch -d échoué")?;
    if !output.status.success() {
        return Err(anyhow::anyhow!("{}", String::from_utf8_lossy(&output.stderr).trim()));
    }
    Ok(())
}

pub fn git_discard_impl(directory: &str, file_path: &str) -> Result<String> {
    // D'abord, vérifier si le fichier est untracked via git status
    let status_output = Command::new("git")
        .args(["-C", directory, "status", "--porcelain=v1", "--", file_path])
        .output()
        .context("git status (discard check) échoué")?;

    let status_line = String::from_utf8_lossy(&status_output.stdout);
    let is_untracked = status_line.trim_start().starts_with("??");

    if is_untracked {
        // Fichier untracked : utiliser git clean -f
        let output = Command::new("git")
            .args(["-C", directory, "clean", "-f", "--", file_path])
            .output()
            .context("git clean échoué")?;
        if !output.status.success() {
            return Err(anyhow::anyhow!("{}", String::from_utf8_lossy(&output.stderr).trim()));
        }
        Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
    } else {
        // Fichier tracked : utiliser git checkout --
        let output = Command::new("git")
            .args(["-C", directory, "checkout", "--", file_path])
            .output()
            .context("git checkout échoué")?;
        if !output.status.success() {
            return Err(anyhow::anyhow!("{}", String::from_utf8_lossy(&output.stderr).trim()));
        }
        Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
    }
}

pub fn git_push_impl(directory: &str) -> Result<String> {
    let output = Command::new("git")
        .args(["-C", directory, "push"])
        .output()
        .context("git push échoué")?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(anyhow::anyhow!("git push: {}", stderr.trim()));
    }
    // git push écrit souvent sur stderr même en succès
    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();
    let result = if stdout.trim().is_empty() { stderr } else { stdout };
    Ok(result.trim().to_string())
}

// ---------------------------------------------------------------------------
// Wrappers Tauri (async, spawn_blocking pour éviter de bloquer Tokio)
// Exclus des tests : tauri/wry provoque STATUS_ENTRYPOINT_NOT_FOUND (MinGW)
// ---------------------------------------------------------------------------

#[cfg(not(test))]
#[tauri::command]
pub async fn get_git_status(directory: String) -> Result<Vec<GitFile>, String> {
    validate_path(&directory, crate::security::allowed_base()).map_err(|e| e.to_string())?;
    tokio::task::spawn_blocking(move || get_git_status_impl(&directory))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

#[cfg(not(test))]
#[tauri::command]
pub async fn get_git_diff(
    directory: String,
    file_path: Option<String>,
    staged: Option<bool>,
) -> Result<String, String> {
    validate_path(&directory, crate::security::allowed_base()).map_err(|e| e.to_string())?;
    if let Some(ref fp) = file_path {
        let abs_path = std::path::Path::new(&directory).join(fp);
        validate_path(abs_path.to_str().unwrap_or(""), std::path::Path::new(&directory)).map_err(|e| e.to_string())?;
    }
    let s = staged.unwrap_or(false);
    tokio::task::spawn_blocking(move || get_git_diff_impl(&directory, file_path.as_deref(), s))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

#[cfg(not(test))]
#[tauri::command]
pub async fn git_stage(directory: String, file_path: String) -> Result<(), String> {
    validate_path(&directory, crate::security::allowed_base()).map_err(|e| e.to_string())?;
    let abs_path = std::path::Path::new(&directory).join(&file_path);
    validate_path(abs_path.to_str().unwrap_or(""), std::path::Path::new(&directory)).map_err(|e| e.to_string())?;
    tokio::task::spawn_blocking(move || git_stage_impl(&directory, &file_path))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

#[cfg(not(test))]
#[tauri::command]
pub async fn git_unstage(directory: String, file_path: String) -> Result<(), String> {
    validate_path(&directory, crate::security::allowed_base()).map_err(|e| e.to_string())?;
    let abs_path = std::path::Path::new(&directory).join(&file_path);
    validate_path(abs_path.to_str().unwrap_or(""), std::path::Path::new(&directory)).map_err(|e| e.to_string())?;
    tokio::task::spawn_blocking(move || git_unstage_impl(&directory, &file_path))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

#[cfg(not(test))]
#[tauri::command]
pub async fn git_commit(
    directory: String,
    message: String,
    state: State<'_, Arc<AppState>>,
) -> Result<String, String> {
    validate_text_input(&message, "message de commit", MAX_COMMIT_MSG_LEN).map_err(|e| e.to_string())?;
    validate_path(&directory, crate::security::allowed_base()).map_err(|e| e.to_string())?;
    let dir_clone = directory.clone();
    let msg_clone = message.clone();
    let hash = tokio::task::spawn_blocking(move || git_commit_impl(&dir_clone, &msg_clone))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
    state.timeline.log(
        EventType::Commit,
        directory,
        format!("Commit {} : {}", hash, message),
    );
    Ok(hash)
}

#[cfg(not(test))]
#[tauri::command]
pub async fn git_branches(directory: String) -> Result<Vec<GitBranch>, String> {
    validate_path(&directory, crate::security::allowed_base()).map_err(|e| e.to_string())?;
    tokio::task::spawn_blocking(move || git_branches_impl(&directory))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

#[cfg(not(test))]
#[tauri::command]
pub async fn git_log(directory: String, count: Option<u32>) -> Result<Vec<GitLogEntry>, String> {
    validate_path(&directory, crate::security::allowed_base()).map_err(|e| e.to_string())?;
    let n = count.unwrap_or(20);
    tokio::task::spawn_blocking(move || git_log_impl(&directory, n))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

#[cfg(not(test))]
#[tauri::command]
pub async fn git_create_branch(
    directory: String,
    branch_name: String,
    state: State<'_, Arc<AppState>>,
) -> Result<(), String> {
    validate_text_input(&branch_name, "nom de branche", 256).map_err(|e| e.to_string())?;
    validate_path(&directory, crate::security::allowed_base()).map_err(|e| e.to_string())?;
    let dir_clone = directory.clone();
    let name_clone = branch_name.clone();
    tokio::task::spawn_blocking(move || git_create_branch_impl(&dir_clone, &name_clone))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
    state.timeline.log(
        EventType::Commit,
        directory,
        format!("Branche créée : {}", branch_name),
    );
    Ok(())
}

#[cfg(not(test))]
#[tauri::command]
pub async fn git_switch_branch(
    directory: String,
    branch_name: String,
    state: State<'_, Arc<AppState>>,
) -> Result<(), String> {
    validate_text_input(&branch_name, "nom de branche", 256).map_err(|e| e.to_string())?;
    validate_path(&directory, crate::security::allowed_base()).map_err(|e| e.to_string())?;
    let dir_clone = directory.clone();
    let name_clone = branch_name.clone();
    tokio::task::spawn_blocking(move || git_switch_branch_impl(&dir_clone, &name_clone))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
    state.timeline.log(
        EventType::Commit,
        directory,
        format!("Branche switchée : {}", branch_name),
    );
    Ok(())
}

#[cfg(not(test))]
#[tauri::command]
pub async fn git_delete_branch(
    directory: String,
    branch_name: String,
    state: State<'_, Arc<AppState>>,
) -> Result<(), String> {
    validate_text_input(&branch_name, "nom de branche", 256).map_err(|e| e.to_string())?;
    validate_path(&directory, crate::security::allowed_base()).map_err(|e| e.to_string())?;
    let dir_clone = directory.clone();
    let name_clone = branch_name.clone();
    tokio::task::spawn_blocking(move || git_delete_branch_impl(&dir_clone, &name_clone))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
    state.timeline.log(
        EventType::Commit,
        directory,
        format!("Branche supprimée : {}", branch_name),
    );
    Ok(())
}

#[cfg(not(test))]
#[tauri::command]
pub async fn git_discard(
    directory: String,
    file_path: String,
    state: State<'_, Arc<AppState>>,
) -> Result<String, String> {
    if file_path.is_empty() {
        return Err("file_path ne peut pas être vide".to_string());
    }
    validate_path(&directory, crate::security::allowed_base()).map_err(|e| e.to_string())?;
    // Valider que file_path reste dans le directory (protection path traversal)
    let abs_path = std::path::Path::new(&directory).join(&file_path);
    validate_path(abs_path.to_str().unwrap_or(""), std::path::Path::new(&directory))
        .map_err(|e| e.to_string())?;
    let dir_clone = directory.clone();
    let fp_clone = file_path.clone();
    let result = tokio::task::spawn_blocking(move || git_discard_impl(&dir_clone, &fp_clone))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
    state.timeline.log(
        EventType::Commit,
        directory,
        format!("Discard : {}", file_path),
    );
    Ok(result)
}

#[cfg(not(test))]
#[tauri::command]
pub async fn git_push(
    directory: String,
    state: State<'_, Arc<AppState>>,
) -> Result<String, String> {
    validate_path(&directory, crate::security::allowed_base()).map_err(|e| e.to_string())?;
    let dir_clone = directory.clone();
    let result = tokio::task::spawn_blocking(move || git_push_impl(&dir_clone))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
    state.timeline.log(
        EventType::Commit,
        directory,
        format!("Push : {}", result),
    );
    Ok(result)
}

// ---------------------------------------------------------------------------
// Tests unitaires (fonctions pures uniquement)
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_fichier_modifie_worktree() {
        let files = parse_git_status(" M src/main.rs\n");
        assert_eq!(files.len(), 1);
        assert_eq!(files[0].path, "src/main.rs");
        assert_eq!(files[0].status, "M");
        assert!(!files[0].staged);
    }

    #[test]
    fn parse_fichier_stage() {
        let files = parse_git_status("A  src/new.rs\n");
        assert_eq!(files[0].status, "A");
        assert!(files[0].staged);
    }

    #[test]
    fn parse_fichier_non_traque() {
        let files = parse_git_status("?? new_file.txt\n");
        assert_eq!(files[0].status, "?");
        assert!(!files[0].staged);
    }

    #[test]
    fn parse_staged_et_modifie() {
        let files = parse_git_status("MM src/lib.rs\n");
        assert_eq!(files[0].status, "MM");
        assert!(files[0].staged); // X='M' → staged
    }

    #[test]
    fn parse_multiple_fichiers() {
        let input = " M src/a.rs\nA  src/b.rs\n?? ignored.txt\n";
        let files = parse_git_status(input);
        assert_eq!(files.len(), 3);
    }

    #[test]
    fn parse_ligne_trop_courte_ignoree() {
        let files = parse_git_status("M \n");
        assert!(files.is_empty());
    }

    #[test]
    fn extract_hash_depuis_commit_output() {
        let output = "[main a1b2c3d] Premier commit\n 1 file changed";
        assert_eq!(extract_commit_hash(output), Some("a1b2c3d".to_string()));
    }

    #[test]
    fn extract_hash_output_vide() {
        assert_eq!(extract_commit_hash(""), None);
    }

    #[test]
    fn extract_hash_pas_de_token_hex() {
        assert_eq!(extract_commit_hash("[main branch] message sans hash"), None);
    }

    #[test]
    fn parse_fichier_supprime() {
        let files = parse_git_status("D  old_file.rs\n");
        assert_eq!(files.len(), 1);
        assert_eq!(files[0].status, "D");
        assert_eq!(files[0].path, "old_file.rs");
        assert!(files[0].staged); // D en index → staged
    }

    #[test]
    fn parse_fichier_renomme() {
        let files = parse_git_status("R  old.rs -> new.rs\n");
        assert_eq!(files.len(), 1);
        assert_eq!(files[0].status, "R");
        assert!(files[0].staged);
    }

    #[test]
    fn extract_hash_8_chars_non_extrait() {
        // Le hash doit être exactement 7 chars — 8 chars ne doit pas matcher
        assert_eq!(extract_commit_hash("[main a1b2c3d4] message"), None);
    }

    // -----------------------------------------------------------------------
    // Tests parse_branches
    // -----------------------------------------------------------------------

    #[test]
    fn parse_branches_courante_marquee() {
        let output = "  feat/a\n* main\n  fix/b\n";
        let branches = parse_branches(output);
        assert_eq!(branches.len(), 3);
        assert!(!branches[0].is_current);
        assert!(branches[1].is_current);
        assert_eq!(branches[1].name, "main");
    }

    #[test]
    fn parse_branches_remote() {
        let output = "  main\n  remotes/origin/main\n";
        let branches = parse_branches(output);
        assert_eq!(branches.len(), 2);
        assert!(!branches[0].is_remote);
        assert!(branches[1].is_remote);
    }

    #[test]
    fn parse_branches_ignore_head_detached() {
        let output = "* (HEAD detached at abc1234)\n  main\n";
        let branches = parse_branches(output);
        assert_eq!(branches.len(), 1);
        assert_eq!(branches[0].name, "main");
    }

    #[test]
    fn parse_branches_ignore_arrow() {
        let output = "  remotes/origin/HEAD -> origin/main\n  main\n";
        let branches = parse_branches(output);
        assert_eq!(branches.len(), 1);
    }

    #[test]
    fn parse_branches_vide() {
        let branches = parse_branches("");
        assert!(branches.is_empty());
    }

    // -----------------------------------------------------------------------
    // Tests parse_log
    // -----------------------------------------------------------------------

    #[test]
    fn parse_log_entrees() {
        let output = "a1b2c3d|Alice|2026-03-28 10:00:00 +0100|feat: add login\nf4e5d6c|Bob|2026-03-27 09:00:00 +0100|fix: typo\n";
        let entries = parse_log(output);
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0].hash, "a1b2c3d");
        assert_eq!(entries[0].author, "Alice");
        assert_eq!(entries[0].message, "feat: add login");
        assert_eq!(entries[1].author, "Bob");
    }

    #[test]
    fn parse_log_message_avec_pipe() {
        // Le message peut contenir des | — splitn(4) ne coupe que les 3 premiers
        let output = "a1b2c3d|Alice|2026-03-28|fix: a | b\n";
        let entries = parse_log(output);
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].message, "fix: a | b");
    }

    #[test]
    fn parse_log_vide() {
        let entries = parse_log("");
        assert!(entries.is_empty());
    }

    #[test]
    fn parse_log_ligne_mal_formee_ignoree() {
        let output = "pas assez de pipes\na1b2c3d|Alice|2026-03-28|ok\n";
        let entries = parse_log(output);
        assert_eq!(entries.len(), 1);
    }

    // -----------------------------------------------------------------------
    // Tests git_discard_impl — validation de construction de commande
    // -----------------------------------------------------------------------

    #[test]
    fn git_discard_impl_repertoire_inexistant_retourne_erreur() {
        // Given : un répertoire qui n'existe pas
        let dir = if cfg!(windows) {
            "C:\\nonexistent_dir_test_12345"
        } else {
            "/nonexistent_dir_test_12345"
        };
        // When
        let result = git_discard_impl(dir, "file.txt");
        // Then : doit échouer (pas un repo git)
        assert!(result.is_err(), "discard dans un répertoire inexistant doit échouer");
    }

    #[test]
    fn git_push_impl_repertoire_inexistant_retourne_erreur() {
        // Given : un répertoire qui n'existe pas
        let dir = if cfg!(windows) {
            "C:\\nonexistent_dir_test_12345"
        } else {
            "/nonexistent_dir_test_12345"
        };
        // When
        let result = git_push_impl(dir);
        // Then : doit échouer
        assert!(result.is_err(), "push dans un répertoire inexistant doit échouer");
    }

    // -----------------------------------------------------------------------
    // Tests de validation file_path (sécurité path traversal)
    // -----------------------------------------------------------------------

    #[test]
    fn validate_file_path_traversal_detecte() {
        // Simule la validation que le wrapper Tauri effectue
        use crate::security::validate_path;

        #[cfg(windows)]
        let directory = "C:\\Projects\\myrepo";
        #[cfg(not(windows))]
        let directory = "/home/user/projects/myrepo";

        let malicious_path = "../../etc/passwd";
        let abs = std::path::Path::new(directory).join(malicious_path);
        let result = validate_path(
            abs.to_str().unwrap_or(""),
            std::path::Path::new(directory),
        );
        assert!(result.is_err(), "path traversal via file_path doit être rejeté");
    }

    #[test]
    fn validate_file_path_normal_accepte() {
        use crate::security::validate_path;

        #[cfg(windows)]
        let directory = "C:\\Projects\\myrepo";
        #[cfg(not(windows))]
        let directory = "/home/user/projects/myrepo";

        let safe_path = "src/main.rs";
        let abs = std::path::Path::new(directory).join(safe_path);
        let result = validate_path(
            abs.to_str().unwrap_or(""),
            std::path::Path::new(directory),
        );
        assert!(result.is_ok(), "un sous-chemin normal doit être accepté: {:?}", result);
    }
}

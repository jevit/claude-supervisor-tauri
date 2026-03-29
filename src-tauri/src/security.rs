//! Validation de sécurité — chemins et commandes
//!
//! # ADR-001 : Stratégie de protection contre le path traversal
//!
//! ## Contexte
//! Les commandes Tauri `spawn_terminal` et `lock_file` acceptent des chemins fournis
//! par le frontend (potentiellement manipulables via XSS ou IPC forgé).
//!
//! ## Décision
//! `validate_path` utilise `allowed_base = C:\` (Windows) ou `/` (Unix), ce qui couvre
//! l'intégralité des chemins valides sur la machine locale. Cela offre une protection
//! contre les attaques de traversée (`../../../etc/passwd`) en résolvant les symboles
//! `..` avant la comparaison de préfixe.
//!
//! ## Conséquences et limites
//! - La base `C:\` n'isole **pas** les accès aux répertoires sensibles (System32, etc.).
//!   Une restriction plus stricte (ex: répertoire home ou workspace) est intentionnellement
//!   laissée à la configuration utilisateur (champ `directory` dans SettingsView).
//! - Sur Windows, `canonicalize` retourne des chemins UNC (`\\?\C:\...`), traités en
//!   canonicalisant aussi `allowed_base` avant la comparaison.
//! - Si `canonicalize` échoue (chemin inexistant), la normalisation manuelle via
//!   `normalize_path` est utilisée — cette variante est protectrice mais non hermétique
//!   vis-à-vis des symlinks non résolus.
//!
//! ## Alternatives écartées
//! - Whitelist de chemins explicites : trop restrictif pour un outil de développement.
//! - Pas de validation : inacceptable (risque d'exfiltration de fichiers système).
use anyhow::{bail, Result};
use std::path::{Path, PathBuf};

// ---------------------------------------------------------------------------
// Constantes de validation
// ---------------------------------------------------------------------------

/// Longueur maximale d'une clé de contexte ou d'un namespace
pub const MAX_KEY_LEN: usize = 512;

/// Longueur maximale d'un nom (terminal, squad, health check)
pub const MAX_NAME_LEN: usize = 256;

/// Longueur maximale d'un message de commit git
pub const MAX_COMMIT_MSG_LEN: usize = 8192;

/// Longueur maximale d'un payload write_terminal
pub const MAX_TERMINAL_WRITE_LEN: usize = 64 * 1024; // 64 Ko

// ---------------------------------------------------------------------------
// Base autorisée — racine du système de fichiers
// ---------------------------------------------------------------------------

/// Retourne le chemin de base autorisé pour la validation de chemins.
/// Sur Windows : `C:\`, sur Unix : `/`.
pub fn allowed_base() -> &'static std::path::Path {
    std::path::Path::new(if cfg!(windows) { "C:\\" } else { "/" })
}

// ---------------------------------------------------------------------------
// Validation de texte
// ---------------------------------------------------------------------------

/// Valide qu'une chaîne ne contient pas de caractères de contrôle dangereux
/// (null bytes, caractères de contrôle sauf \n \r \t).
/// Empêche le log injection et les attaques via caractères invisibles.
pub fn validate_text_input(input: &str, field_name: &str, max_len: usize) -> Result<()> {
    if input.len() > max_len {
        bail!("{} trop long : {} octets (max {})", field_name, input.len(), max_len);
    }
    if input.contains('\0') {
        bail!("{} contient un caractère null interdit", field_name);
    }
    // Rejeter les caractères de contrôle (sauf newline, carriage return, tab)
    if let Some(c) = input.chars().find(|c| c.is_control() && !matches!(c, '\n' | '\r' | '\t')) {
        bail!("{} contient un caractère de contrôle interdit: U+{:04X}", field_name, c as u32);
    }
    Ok(())
}

/// Valide qu'un chemin est bien sous un répertoire de base autorisé.
/// Utilise `canonicalize` pour résoudre les symlinks et segments `..`.
/// Sur Windows, `canonicalize` retourne des chemins UNC (`\\?\C:\...`),
/// donc on canonicalize aussi `allowed_base` avant la comparaison.
pub fn validate_path(path: &str, allowed_base: &Path) -> Result<PathBuf> {
    if path.is_empty() {
        bail!("Chemin vide non autorisé");
    }
    let canonical_base = std::fs::canonicalize(allowed_base)
        .unwrap_or_else(|_| allowed_base.to_path_buf());

    let candidate = Path::new(path);

    // canonicalize échoue si le chemin n'existe pas encore — dans ce cas on
    // vérifie le chemin absolu sans résolution de symlinks (comportement
    // dégradé mais toujours protecteur contre la traversée évidente).
    let canonical_path = match std::fs::canonicalize(candidate) {
        Ok(p) => p,
        Err(_) => {
            // Normalisation manuelle : résoudre les `.` et `..`
            let abs = if candidate.is_absolute() {
                candidate.to_path_buf()
            } else {
                canonical_base.join(candidate)
            };
            normalize_path(&abs)
        }
    };

    if !canonical_path.starts_with(&canonical_base) {
        bail!(
            "Chemin refusé : '{}' est hors du répertoire autorisé '{}'",
            path,
            canonical_base.display()
        );
    }
    Ok(canonical_path)
}

/// Normalise un chemin sans accès disque : résout les `.` et `..`.
fn normalize_path(path: &Path) -> PathBuf {
    let mut components = Vec::new();
    for comp in path.components() {
        match comp {
            std::path::Component::ParentDir => {
                components.pop();
            }
            std::path::Component::CurDir => {}
            other => components.push(other),
        }
    }
    components.iter().collect()
}

// ---------------------------------------------------------------------------
// Tests unitaires
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[cfg(windows)]
    fn base() -> PathBuf {
        PathBuf::from("C:\\Projects")
    }
    #[cfg(not(windows))]
    fn base() -> PathBuf {
        PathBuf::from("/home/user/projects")
    }

    #[test]
    fn chemin_valide_sous_base() {
        // Utilise normalize_path via le chemin non-existant (pas de canonicalize disque)
        #[cfg(windows)]
        let path = "C:\\Projects\\foo\\bar.rs";
        #[cfg(not(windows))]
        let path = "/home/user/projects/foo/bar.rs";
        // Le chemin n'existe probablement pas sur disque, la fonction utilise la normalisation
        let result = validate_path(path, &base());
        assert!(result.is_ok(), "chemin valide refusé: {:?}", result);
    }

    #[test]
    fn traversal_rejete() {
        #[cfg(windows)]
        let path = "C:\\Projects\\..\\Windows\\System32";
        #[cfg(not(windows))]
        let path = "/home/user/projects/../../etc/passwd";
        let result = validate_path(path, &base());
        assert!(result.is_err(), "traversal non détecté");
    }

    #[test]
    fn chemin_exact_egal_a_la_base() {
        // Le chemin exact égal à la base doit être accepté (starts_with inclut l'égalité)
        #[cfg(windows)]
        let path = "C:\\Projects";
        #[cfg(not(windows))]
        let path = "/home/user/projects";
        let result = validate_path(path, &base());
        assert!(result.is_ok(), "chemin égal à la base doit être accepté: {:?}", result);
    }

    #[test]
    fn chaine_vide_retourne_erreur() {
        // Un chemin vide est refusé explicitement pour éviter les comportements ambigus
        let result = validate_path("", &base());
        assert!(result.is_err(), "un chemin vide doit être refusé");
    }

    #[test]
    fn double_traversal_rejete() {
        #[cfg(windows)]
        let path = "C:\\Projects\\sub\\..\\..\\Windows";
        #[cfg(not(windows))]
        let path = "/home/user/projects/sub/../../etc";
        let result = validate_path(path, &base());
        assert!(result.is_err(), "double traversal doit être refusé");
    }

    #[test]
    fn normalize_path_resout_points() {
        #[cfg(windows)]
        let p = PathBuf::from("C:\\a\\b\\..\\c");
        #[cfg(not(windows))]
        let p = PathBuf::from("/a/b/../c");
        let normalized = normalize_path(&p);
        #[cfg(windows)]
        assert_eq!(normalized, PathBuf::from("C:\\a\\c"));
        #[cfg(not(windows))]
        assert_eq!(normalized, PathBuf::from("/a/c"));
    }

    // -----------------------------------------------------------------------
    // Tests validate_text_input
    // -----------------------------------------------------------------------

    #[test]
    fn validate_text_accepte_texte_normal() {
        assert!(validate_text_input("hello world", "test", 100).is_ok());
    }

    #[test]
    fn validate_text_accepte_newlines_et_tabs() {
        assert!(validate_text_input("ligne1\nligne2\ttab\r\n", "test", 100).is_ok());
    }

    #[test]
    fn validate_text_rejette_null_byte() {
        assert!(validate_text_input("hello\0world", "test", 100).is_err());
    }

    #[test]
    fn validate_text_rejette_caractere_controle_bell() {
        assert!(validate_text_input("hello\x07world", "test", 100).is_err());
    }

    #[test]
    fn validate_text_rejette_caractere_controle_escape() {
        // ANSI escape = \x1B — potentiel log injection
        assert!(validate_text_input("hello\x1B[31mREDworld", "test", 100).is_err());
    }

    #[test]
    fn validate_text_rejette_trop_long() {
        let long = "a".repeat(101);
        assert!(validate_text_input(&long, "test", 100).is_err());
    }

    #[test]
    fn validate_text_accepte_exactement_max_len() {
        let exact = "a".repeat(100);
        assert!(validate_text_input(&exact, "test", 100).is_ok());
    }

    #[test]
    fn validate_text_accepte_chaine_vide() {
        assert!(validate_text_input("", "test", 100).is_ok());
    }

    #[test]
    fn validate_text_accepte_unicode_normal() {
        assert!(validate_text_input("Bonjour le monde! Fichier resum\u{00E9}.txt", "test", 1000).is_ok());
    }

    // -----------------------------------------------------------------------
    // Tests path traversal avances
    // -----------------------------------------------------------------------

    #[test]
    fn traversal_avec_url_encoding_simule() {
        // Simule un chemin avec .. deja decode (l'URL decoding est fait par le framework)
        #[cfg(windows)]
        let path = "C:\\Projects\\..\\..\\Windows\\System32\\cmd.exe";
        #[cfg(not(windows))]
        let path = "/home/user/projects/../../etc/shadow";
        let result = validate_path(path, &base());
        assert!(result.is_err(), "traversal multi-niveaux doit etre rejete");
    }

    #[test]
    fn traversal_chemin_relatif_sans_base() {
        // Un chemin relatif avec .. est resolu contre la base
        let result = validate_path("../../etc/passwd", &base());
        // Ceci est valide ou invalide selon la resolution — le point important
        // est qu'il ne sort pas de la base
        if let Ok(resolved) = &result {
            assert!(
                resolved.starts_with(&base()),
                "chemin resolu doit rester dans la base: {:?}",
                resolved
            );
        }
    }

    // -----------------------------------------------------------------------
    // Tests constantes de securite
    // -----------------------------------------------------------------------

    #[test]
    fn constantes_securite_coherentes() {
        assert!(MAX_KEY_LEN > 0);
        assert!(MAX_NAME_LEN > 0);
        assert!(MAX_COMMIT_MSG_LEN > 0);
        assert!(MAX_TERMINAL_WRITE_LEN > 0);
        assert!(MAX_TERMINAL_WRITE_LEN <= 128 * 1024, "write payload ne doit pas depasser 128Ko");
    }
}

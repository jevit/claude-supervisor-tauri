# ADR-001: Strategie de protection contre le path traversal

## Statut

Acceptee

## Contexte

Les commandes Tauri `spawn_terminal` et `lock_file` acceptent des chemins fournis par le frontend. Ces chemins sont potentiellement manipulables via XSS ou IPC forge, ce qui expose le systeme a des attaques de type path traversal (`../../../etc/passwd`, `..\..\Windows\System32`).

Le projet etant un outil de developpement local, il doit autoriser l'acces a un large eventail de repertoires tout en empechant les traversees malveillantes.

## Decision

Le module `security.rs` implemente une fonction `validate_path` qui :

1. **Resout les chemins** via `std::fs::canonicalize` pour eliminer les segments `..` et les symlinks.
2. **Compare le prefixe** du chemin resolu contre une base autorisee (`C:\` sur Windows, `/` sur Unix) via la fonction centralisee `allowed_base()`.
3. **Gere le fallback** : si `canonicalize` echoue (chemin inexistant), une normalisation manuelle via `normalize_path` est utilisee — elle resout les `.` et `..` sans acces disque.
4. **Traite les chemins UNC** : sur Windows, `canonicalize` retourne des chemins `\\?\C:\...`, donc `allowed_base` est aussi canonicalise avant la comparaison.

De plus, `validate_text_input` valide les chaines de caracteres contre les null bytes et caracteres de controle, et est deploye sur tous les endpoints sensibles (noms, messages, cles de contexte, commits git).

La duplication de la base autorisee (initialement hardcodee 11 fois) a ete eliminee via la fonction `allowed_base()` dans `security.rs`.

## Consequences

### Positives

- Protection systematique contre les attaques de traversee de chemin sur tous les endpoints IPC.
- Centralisation dans un module dedie (`security.rs`) avec 18+ tests unitaires couvrant les cas limites (null bytes, URL encoding, double traversal, chemin vide).
- `validate_text_input` empeche le log injection et les attaques via caracteres invisibles.
- `allowed_base()` centralise elimine la duplication DRY.

### Negatives

- La base `C:\` sur Windows n'isole **pas** les acces aux repertoires sensibles (System32, etc.). Ce choix est intentionnel pour un outil de developpement, mais une restriction plus stricte pourrait etre ajoutee via la configuration utilisateur (champ `directory` dans SettingsView).
- La normalisation manuelle (fallback quand `canonicalize` echoue) n'est pas hermetique vis-a-vis des symlinks non resolus.

## Alternatives ecartees

- **Whitelist de chemins explicites** : trop restrictif pour un outil de developpement qui doit acceder a des projets dans des emplacements varies.
- **Pas de validation** : inacceptable — risque d'exfiltration de fichiers systeme via IPC forge.

## References

- Fichier source : `src-tauri/src/security.rs`
- OWASP Path Traversal : https://owasp.org/www-community/attacks/Path_Traversal

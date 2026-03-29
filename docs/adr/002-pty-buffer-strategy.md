# ADR-002: Buffer circulaire PTY (VecDeque, 200 chunks)

## Statut

Acceptee

## Contexte

Le backend Rust lit en continu la sortie des terminaux PTY (ConPTY sur Windows via `portable-pty`) et l'emet vers le frontend via des evenements Tauri (`terminal:output`). Deux problemes se posent :

1. **Accumulation memoire** : sans limite, les buffers de sortie grandissent indefiniment, surtout pour les processus verbeux (builds, logs, tests).
2. **Restauration d'etat** : quand l'utilisateur navigue entre les vues ou relance l'application, il doit pouvoir retrouver les dernieres sorties du terminal sans tout perdre.

L'ancienne architecture Express/WebSocket utilisait un buffer lineaire de 50 Ko. Cette approche posait des problemes de troncature arbitraire au milieu de sequences ANSI.

## Decision

Utiliser un **buffer circulaire** (`VecDeque<String>`) par terminal, limite a **200 chunks** (constante `MAX_BUFFER_CHUNKS` dans `state.rs`).

Chaque chunk correspond a une emission `terminal:output` (typiquement quelques centaines d'octets a quelques Ko). Quand le buffer depasse 200 chunks, les plus anciens sont automatiquement supprimes (`pop_front`).

Le nettoyage complet du buffer est effectue :
- A l'EOF du processus PTY (le terminal est termine, le buffer est consomme par le frontend).
- Au kill explicite d'un terminal.
- A la suppression d'un terminal de la liste.

Le buffer est stocke dans `AppState.terminal_buffers: RwLock<HashMap<Uuid, VecDeque<String>>>`.

## Consequences

### Positives

- **Memoire bornee** : chaque terminal consomme au maximum ~200 chunks (estimation : 200 * 4 Ko = ~800 Ko dans le pire cas, typiquement beaucoup moins).
- **Integrite des chunks** : pas de troncature au milieu d'une sequence ANSI, car chaque chunk est une emission complete.
- **Performance** : `VecDeque::pop_front` est O(1), pas de reallocation.
- **Restauration** : le frontend peut demander le buffer complet au montage d'un onglet terminal, recevant les 200 derniers chunks.
- **Persistance** : le buffer est serialisable via Serde pour la sauvegarde d'etat.

### Negatives

- La limite de 200 chunks est arbitraire et non configurable par l'utilisateur. Pour des processus tres verbeux, cela peut representer seulement quelques secondes de sortie.
- Les chunks n'ont pas de taille uniforme : un chunk peut etre 10 octets ou 10 Ko selon le processus. La borne en nombre de chunks ne garantit pas une borne en octets.

## References

- Constante : `src-tauri/src/state.rs` (`MAX_BUFFER_CHUNKS = 200`)
- Buffer : `AppState.terminal_buffers` dans `state.rs`
- Emission : `read_pty_output` dans `terminal.rs`

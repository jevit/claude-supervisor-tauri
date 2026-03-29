# ADR-003: Migration Vec vers HashMap pour les terminaux

## Statut

Acceptee

## Contexte

La structure initiale stockait les terminaux dans un `Vec<Terminal>` dans `AppState`. Chaque operation de recherche par `Uuid` (lecture, ecriture, suppression, rename, resize, kill) necessitait un parcours lineaire O(n) du vecteur avec `iter().find()` ou `iter().position()`.

Avec une limite configuree a 20 terminaux simultanees (`MAX_TERMINALS`), la complexite lineaire n'etait pas un goulot d'etranglement en pratique. Cependant, le code de recherche etait duplique dans chaque commande Tauri, rendant la maintenance penible et les erreurs probables.

L'audit d'architecture (item A-M3) a identifie ce probleme comme un frein a la scalabilite et a la lisibilite du code.

## Decision

Remplacer `Vec<Terminal>` par `HashMap<Uuid, Terminal>` dans `AppState` :

```rust
// Avant
pub terminals: RwLock<Vec<Terminal>>,

// Apres
pub terminals: RwLock<HashMap<Uuid, Terminal>>,
```

Les buffers PTY, les writers, et les activites de fichiers suivent la meme structure : `HashMap<Uuid, ...>`.

Tous les acces par ID deviennent des lookups O(1) via `terminals.get(&id)` / `terminals.get_mut(&id)`.

## Consequences

### Positives

- **Complexite O(1)** pour toutes les operations par ID (lecture, ecriture, suppression).
- **Code simplifie** : plus besoin de `iter().find()` / `iter().position()` suivi d'un index.
- **Coherence** : la meme structure (`HashMap<Uuid, T>`) est utilisee pour les terminaux, les buffers, les writers, et les activites.
- **Scalabilite** : si la limite de terminaux augmente au-dela de 20, le code reste performant.

### Negatives

- **Ordre d'insertion perdu** : un `HashMap` ne preserve pas l'ordre d'ajout. Si le frontend a besoin d'un ordre stable (par date de creation), il doit trier cote client par `created_at`. Ce compromis est acceptable car le frontend trie deja les terminaux pour l'affichage.
- **Overhead memoire** : un `HashMap` consomme plus de memoire qu'un `Vec` pour de petites collections (< 20 elements). L'impact est negligeable.

## References

- Structure : `src-tauri/src/state.rs` (`AppState.terminals`)
- Audit item : A-M3 dans `AUDIT-REPORT.md`

# Architecture Decision Records (ADR)

Index des decisions d'architecture du projet Claude Supervisor Tauri.

## Format

Chaque ADR suit le format :

```
# ADR-NNN: Titre
## Statut       — Acceptee / Remplacee / Deprecee
## Contexte     — Pourquoi cette decision a ete necessaire
## Decision     — Ce qui a ete decide
## Consequences — Impact positif et negatif
```

## Index

| ADR | Titre | Statut | Date |
|-----|-------|--------|------|
| [001](001-security-path-validation.md) | Strategie de protection contre le path traversal | Acceptee | 2026-03-29 |
| [002](002-pty-buffer-strategy.md) | Buffer circulaire PTY (VecDeque, 200 chunks) | Acceptee | 2026-03-29 |
| [003](003-vec-to-hashmap-terminals.md) | Migration Vec vers HashMap pour les terminaux | Acceptee | 2026-03-29 |

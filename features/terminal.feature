# language: fr
Fonctionnalité: Gestion des terminaux PTY
  En tant qu'utilisateur de Claude Supervisor
  Je veux gérer des terminaux dans l'application
  Afin de superviser plusieurs sessions Claude CLI simultanément

  Contexte:
    Étant donné que l'application est lancée
    Et que la grille est vide

  Scénario: Affichage initial de l'application
    Alors le titre "CLAUDE SUPERVISOR" est affiché
    Et le bouton "Spawn" est visible
    Et le message "Aucun terminal" est affiché

  Scénario: Spawner un terminal avec un nom personnalisé
    Quand je saisis "Mon-Terminal" dans le champ nom
    Et je saisis "C:\" dans le champ répertoire
    Et je clique sur "Spawn"
    Alors un panneau terminal nommé "Mon-Terminal" apparaît
    Et le statut du terminal est "running"

  Scénario: Nom automatique si le champ est vide
    Quand je laisse le champ nom vide
    Et je clique sur "Spawn"
    Alors un panneau terminal nommé "Terminal 1" apparaît

  Scénario: Kill d'un terminal
    Étant donné qu'un terminal "Terminal-Kill" est actif
    Quand je clique sur le bouton kill de "Terminal-Kill"
    Alors le panneau "Terminal-Kill" disparaît de la grille

  Scénario: Spawn de plusieurs terminaux simultanés
    Quand je spawne les terminaux suivants:
      | nom         | commande   |
      | Squad-Alpha | echo alpha |
      | Squad-Beta  | echo beta  |
      | Squad-Gamma | echo gamma |
    Alors 3 panneaux terminaux sont visibles
    Et 3 boutons kill sont présents

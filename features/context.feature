# language: fr
Fonctionnalité: Gestion du contexte partagé MCP
  En tant qu'agent Claude Supervisor
  Je veux partager des informations de contexte entre agents
  Afin de coordonner les décisions techniques de l'équipe

  Contexte:
    Étant donné que l'application est lancée
    Et que je navigue vers la vue "Contexte"

  Scénario: Affichage du contexte vide au démarrage
    Alors le message "Aucune entrée" est affiché dans le panneau contexte
    Et le formulaire d'ajout est visible

  Scénario: Ajouter une entrée de contexte
    Quand je saisis la clé "architecture" dans le champ clé
    Et je saisis la valeur "React + Tauri" dans le champ valeur
    Et je clique sur "Ajouter"
    Alors une entrée avec la clé "architecture" apparaît dans la liste
    Et la valeur "React + Tauri" est affichée pour cette clé

  Scénario: Supprimer une entrée de contexte
    Étant donné qu'une entrée de contexte "stack" = "Node.js" existe
    Quand je clique sur le bouton supprimer de l'entrée "stack"
    Alors l'entrée "stack" disparaît de la liste

  Scénario: Ajouter plusieurs entrées de contexte
    Quand j'ajoute les entrées de contexte suivantes:
      | clé        | valeur              |
      | projet     | Claude Supervisor   |
      | version    | 2.0                 |
      | équipe     | IA Engineering      |
    Alors 3 entrées sont visibles dans le panneau contexte

# language: fr
Fonctionnalité: Gestion des squads de tâches parallèles
  En tant qu'utilisateur de Claude Supervisor
  Je veux organiser des tâches en squads
  Afin d'exécuter des processus parallèles avec gestion des dépendances

  Contexte:
    Étant donné que l'application est lancée
    Et que je navigue vers la vue "Squads"

  Scénario: Créer un squad sans tâches
    Quand je saisis "Mon Squad" dans le champ nom du squad
    Et je clique sur "Creer Squad"
    Alors un message d'erreur ou le squad "Mon Squad" apparaît dans la liste
    Et le formulaire est réinitialisé

  Scénario: Créer un squad avec une tâche
    Quand je saisis "Squad Alpha" dans le champ nom du squad
    Et je saisis "Tache-A" dans le champ nom de la tâche 1
    Et je saisis "cmd /c echo A" dans le champ commande de la tâche 1
    Et je clique sur "Creer Squad"
    Alors le squad "Squad Alpha" apparaît dans la liste des squads existants
    Et le squad "Squad Alpha" contient une tâche "Tache-A"

  Scénario: Ajouter plusieurs tâches à un squad
    Quand je saisis "Squad Multi" dans le champ nom du squad
    Et je clique sur "+ Tache" pour ajouter une deuxième tâche
    Et je remplis les deux tâches avec des noms et commandes valides
    Et je clique sur "Creer Squad"
    Alors le squad "Squad Multi" est créé avec 2 tâches

  Scénario: Démarrer un squad existant
    Étant donné qu'un squad "Squad Beta" avec une tâche "Tache-B" existe
    Quand je clique sur le bouton "Start" du squad "Squad Beta"
    Alors le statut de "Tache-B" passe à "running" ou reste "pending"

  Scénario: Supprimer un squad
    Étant donné qu'un squad "Squad A Supprimer" existe
    Quand je clique sur le bouton "Suppr" du squad "Squad A Supprimer"
    Et je confirme la suppression
    Alors le squad "Squad A Supprimer" disparaît de la liste

  Scénario: Le sélecteur de dépendances apparaît avec plusieurs tâches
    Quand je saisis "Squad Deps" dans le champ nom du squad
    Et j'ajoute une tâche nommée "Premiere"
    Et je clique sur "+ Tache" pour ajouter une deuxième tâche
    Et je saisis "Deuxieme" dans le champ nom de la deuxième tâche
    Alors un sélecteur de dépendances est visible pour la deuxième tâche
    Et "Premiere" apparaît comme option de dépendance

# language: fr
Fonctionnalité: Gestion des health checks
  En tant qu'utilisateur de Claude Supervisor
  Je veux configurer et exécuter des vérifications de santé
  Afin de surveiller l'état des composants du système

  Contexte:
    Étant donné que l'application est lancée
    Et que je navigue vers la vue "Health"

  Scénario: Affichage initial sans health check
    Alors la liste des health checks est vide
    Et le formulaire d'ajout d'un health check est visible

  Scénario: Ajouter un health check
    Quand je saisis "Check Node" dans le champ nom du health check
    Et je saisis "node --version" dans le champ commande du health check
    Et je clique sur "Ajouter"
    Alors le health check "Check Node" apparaît dans la liste
    Et son statut est "non exécuté" ou "en attente"

  Scénario: Exécuter un health check manuellement
    Étant donné qu'un health check "Check Echo" avec la commande "cmd /c echo ok" existe
    Quand je clique sur le bouton "Run" de "Check Echo"
    Alors le résultat du health check "Check Echo" est affiché
    Et le statut indique "ok" ou "echec"

  Scénario: Résultat passant d'un health check
    Étant donné qu'un health check "Check Pass" avec la commande "cmd /c exit 0" existe
    Quand je clique sur le bouton "Run" de "Check Pass"
    Alors le statut de "Check Pass" indique un succès

  Scénario: Résultat échouant d'un health check
    Étant donné qu'un health check "Check Fail" avec la commande "cmd /c exit 1" existe
    Quand je clique sur le bouton "Run" de "Check Fail"
    Alors le statut de "Check Fail" indique un échec

  Scénario: Supprimer un health check
    Étant donné qu'un health check "Check A Supprimer" existe
    Quand je clique sur le bouton supprimer de "Check A Supprimer"
    Alors "Check A Supprimer" disparaît de la liste des health checks

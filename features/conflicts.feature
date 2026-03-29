# language: fr
Fonctionnalité: Gestion des conflits de fichiers
  En tant qu'utilisateur de Claude Supervisor
  Je veux être informé quand plusieurs agents tentent de modifier le même fichier
  Afin de prévenir les conflits de concurrence

  Contexte:
    Étant donné que l'application est lancée
    Et que deux terminaux sont actifs : "Agent-Alpha" et "Agent-Beta"

  Scénario: Détection de conflit lors de locks simultanés
    Quand "Agent-Alpha" acquiert un lock sur "src/main.rs"
    Et "Agent-Beta" acquiert un lock sur "src/main.rs"
    Alors un badge de conflit est visible dans la navigation
    Et la vue "Conflits" affiche "src/main.rs" dans la liste des conflits
    Et les deux agents sont listés comme holders du conflit

  Scénario: Badge de conflit visible dans la sidebar
    Quand un conflit existe sur "src/lib.rs"
    Alors le bouton de navigation "Conflits" affiche un badge rouge avec le nombre de conflits

  Scénario: Libération forcée d'un lock résout le conflit
    Étant donné qu'un conflit existe sur "src/config.rs" entre "Agent-Alpha" et "Agent-Beta"
    Quand l'utilisateur force la libération du lock de "Agent-Alpha" sur "src/config.rs"
    Alors le conflit sur "src/config.rs" n'est plus affiché

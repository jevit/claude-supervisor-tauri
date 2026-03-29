# Fonctionnalité : Timeline des événements système
Fonctionnalité: Timeline des événements système
  En tant qu'opérateur
  Je veux voir un journal chronologique des événements
  Afin de comprendre ce qui se passe dans le système

  Scénario: Affichage de la vue Timeline vide
    Etant donné que je navigue vers la vue "Timeline"
    Alors je vois le message "Aucun evenement"

  Scénario: Filtrage des événements par type
    Etant donné que je navigue vers la vue "Timeline"
    Et qu'au moins un événement de type "spawn" existe
    Quand je désactive le filtre "spawn"
    Alors les événements de type "spawn" ne sont plus affichés

  Scénario: Apparition d'un événement spawn dans la timeline
    Etant donné que je navigue vers la vue "Timeline"
    Quand je spawne un terminal nommé "TimelineTest"
    Et j'actualise la timeline
    Alors un événement de type "spawn" apparaît dans la liste

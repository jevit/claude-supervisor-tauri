# Fonctionnalité : Analytics — statistiques des terminaux
Fonctionnalité: Analytics des terminaux
  En tant qu'opérateur
  Je veux voir des statistiques sur les terminaux actifs
  Afin de surveiller l'état du système

  Scénario: Affichage des compteurs par statut avec aucun terminal
    Etant donné que je navigue vers la vue "Analytics"
    Alors je vois un compteur de terminaux égal à 0

  Scénario: Compteurs mis à jour après spawn d'un terminal
    Etant donné que je navigue vers la vue "Analytics"
    Quand je spawne un terminal nommé "AnalyticsTest"
    Et j'actualise les analytics
    Alors le compteur de terminaux actifs augmente de 1

  Scénario: Compteurs par statut affichent les bons totaux
    Etant donné que je navigue vers la vue "Analytics"
    Alors les compteurs "running", "exited" et "killed" sont tous affichés

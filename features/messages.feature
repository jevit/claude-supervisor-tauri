# Fonctionnalité : Messagerie inter-terminaux
Fonctionnalité: Messagerie inter-terminaux
  En tant qu'agent
  Je veux envoyer et recevoir des messages à d'autres agents
  Afin de coordonner les tâches

  Scénario: Envoi d'un message point-à-point
    Etant donné que deux terminaux "Emetteur" et "Recepteur" sont actifs
    Quand "Emetteur" envoie le message "Bonjour" à "Recepteur"
    Alors "Recepteur" voit le message "Bonjour" dans sa liste de messages

  Scénario: Envoi d'un message broadcast
    Etant donné que deux terminaux "AgentA" et "AgentB" sont actifs
    Quand "AgentA" diffuse le message "Alerte générale"
    Alors tous les terminaux voient le message "Alerte générale"

  Scénario: Marquer un message comme lu
    Etant donné que "Recepteur" a un message non lu de "Emetteur"
    Quand "Recepteur" clique sur le message non lu
    Alors le message est marqué comme lu
    Et l'indicateur de message non lu disparaît

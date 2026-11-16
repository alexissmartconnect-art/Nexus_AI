# Couverture de la feuille de route Nexus

Mise à jour : 16 novembre 2026. Cette matrice décrit ce que le dépôt exécute réellement, pas les objectifs marketing. `PARTIEL` signifie qu’un sous-ensemble existe mais ne garantit pas encore le parcours complet demandé.

## P0 — Fondations

| Fonction | État vérifié | Limite principale / prochaine étape |
|---|---|---|
| Navigateur interne (Chromium) | **LIVRÉ — opt-in serveur** | Un vrai Chromium headless (local ou `BROWSER_CDP_URL`) est piloté par CDP : navigation, recherche, clics, saisie, onglets, captures et missions autonomes bornées, avec isolation par compte et filtrage SSRF à chaque requête. Formulaires : description des champs, remplissage assisté avec brouillon multi-étapes et **confirmation explicite avant tout envoi** (les champs mot de passe/paiement/fichier ne sont jamais remplis). Limite : le binaire Chromium doit être installé sur la machine (ou pointé par `BROWSER_CDP_URL`) ; sans lui l'interface affiche explicitement « indisponible », sans capture simulée. |
| Agent codeur autonome | **PARTIEL** | Agent Smith planifie, génère des artefacts et affiche un aperçu. Il ne lit, n’écrit ni ne supprime encore les fichiers d’un dépôt de travail avec des permissions par projet. Construire d’abord un espace de travail isolé, des diffs et une approbation explicite. |
| Terminal sécurisé | **NON PRÊT** | Le terminal générique de l’interface est maintenant désactivé : aucun runtime isolé multi-langage n’est configuré. Le rendu vidéo utilise des préréglages serveur bornés ; l’exécution d’un script Python fourni par le client est refusée (HTTP 501). Ne pas assimiler validation d’interface, simulation ou `new Function` à un bac à sable. |
| Explorateur de projets | **PARTIEL** | Le Studio Web peut analyser des archives importées et des projets web. Il n’explore pas automatiquement un dépôt arbitraire ni son environnement local. |
| Orchestrateur multi-IA | **PARTIEL** | Le routeur par capacités/stratégie, les adaptateurs, la politique de confidentialité, les quotas et les mécanismes de repli existent. Des chemins d’orchestration historiques coexistent encore ; les consolider sur la route serveur `/api/ai/run` reste souhaitable. |
| Mémoire de projet | **PARTIEL — première tranche livrée** | Architecture, décisions, progression, erreurs et audits peuvent être saisis et exportés depuis la mémoire projet. Le stockage est local, non chiffré, isolé par compte et identifiant de projet ; il n’est ni synchronisé au cloud ni alimenté automatiquement par les fichiers/prompts. |
| Gestionnaire API | **PARTIEL** | Coffre API, tests de fournisseurs, catalogue et télémétrie de quotas existent. La couverture des capacités et les catalogues historiques ne sont pas uniformes entre tous les fournisseurs. Seuls les coûts calculables/estimés doivent être présentés comme tels. |
| Vérification automatique | **PARTIEL** | Le dépôt Nexus dispose de `npm run lint`, `npm test`, `npm run build` et d’analyses statiques dans certains studios. Il ne peut pas encore lancer automatiquement ces commandes sur le projet de l’utilisateur dans un environnement isolé. |

## P1 — Collaboration et livraison

| Fonction | État vérifié | Limite principale / prochaine étape |
|---|---|---|
| Agents spécialisés | **PARTIEL** | Presets d’équipe et rôles d’architecte/codeur/critique existent ; l’isolation des outils et des droits par agent reste à formaliser. |
| Travail parallèle | **PARTIEL** | Comparaison et appels multi-modèles parallèles existent. Cela ne signifie pas que plusieurs agents peuvent modifier des fichiers indépendants en parallèle. |
| Mode juge et débat | **PARTIEL** | Consensus et Seconde Opinion existent. Le score présenté est un recouvrement lexical de session, pas une probabilité d’exactitude. Une réponse d’arbitre est explicitement séparée de ses propres limites ; les outils MCP à effets de bord sont désactivés dans les appels parallèles. |
| GitHub avancé | **PARTIEL** | Connecteur MCP GitHub et export d’un dépôt avec workflow existent ; Nexus ne fournit pas encore un gestionnaire intégré de branches, commits, diffs, PR et restauration sur un espace de travail. |
| Constructeur de sites premium | **PARTIEL** | Web Factory, templates, génération de code, aperçu et export existent. La prise en charge complète de toutes les stacks React/Vue/Next/3D ne doit pas être promise sans tests dédiés. |
| Déploiement Hostinger | **PARTIEL** | Guides, packeur et scripts/CI existent ; cela ne constitue pas une validation ni un déploiement automatique de chaque projet depuis l’interface. |
| Prévisualisation live | **PARTIEL** | Aperçu isolé fourni par le Studio Web pour ses artefacts. Pas encore de proxy de ports pour une application serveur arbitraire de l’espace utilisateur. |
| Restauration | **PARTIEL / À préciser** | Historique de conversation et certains brouillons existent ; pas de points de restauration atomiques du système de fichiers d’un projet. |

## P2 — Extensions

| Fonction | État vérifié | Limite principale / prochaine étape |
|---|---|---|
| Bibliothèque de composants | **PARTIEL** | Templates et composants d’export existent ; pas de catalogue unifié de composants réutilisables avec validation de compatibilité. |
| Agents multimodaux | **PARTIEL** | Plusieurs outils d’image/audio/vidéo et analyse de documents existent. Chaque trajet doit continuer à respecter capacités modèle, limites de taille et politique de confidentialité. |
| Benchmark des modèles | **PARTIEL** | L’Arène affiche maintenant des latences observées, coûts estimés et votes de cette session seulement. Aucun ELO, taux global ou score de qualité n’est affirmé sans jeu de données et protocole reproductibles. |
| Mode maintenance | **PARTIEL** | Auditeurs web/projet et outils de diagnostic existent ; pas encore de boucle de réparation sur dépôt réel avec changements approuvés, tests et restauration. |

## Ordre d’implémentation conseillé

1. **Construire le workspace avant l’agent autonome** : espace par compte/projet, chemin canonique, refus des liens symboliques sortants, opérations fichiers explicitement autorisées, diffs préalables, confirmation avant suppression/écriture et journal d’audit sans contenu sensible.
2. **Ajouter un runner de commandes dédié, et non un shell sur le serveur web** : conteneur/VM éphémère non privilégié, quotas CPU/mémoire/processus/disque/durée, système de fichiers isolé, réseau sortant fermé par défaut, commandes explicites, sortie bornée et arrêt forcé. Toute commande et tout accès réseau doivent être soumis à la politique de l’espace de travail.
3. **Brancher l’explorateur, la mémoire et la vérification sur ce workspace** : dépendances/arborescence réelles, lint/build/tests réels, résultats attachés à un commit ou snapshot restaurable.
4. **Unifier les appels IA autour de la route serveur sécurisée** et afficher séparément coûts réels, estimés ou inconnus ainsi que l’état de persistance des quotas.
5. **Synchroniser la mémoire projet seulement après décision produit explicite** sur chiffrement, contrôle d’accès, suppression, rétention et export.

Un serveur Express hébergeant plusieurs comptes ne doit pas exécuter du code utilisateur avec des commandes shell ou des regex de blocage comme substitut à une isolation OS. Tant que l’infrastructure d’isolation n’existe pas, l’interface doit signaler clairement que l’exécution n’est pas disponible.

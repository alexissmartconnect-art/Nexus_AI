# Principes de Développement (Architecture & Sécurité)

**Règles strictes imposées suite à l'audit de sécurité. À appliquer systématiquement :**

1. **Aucun "Mensonge Média" ou Fausse Fonctionnalité (Mocking)**
   - Ne jamais renvoyer des données statiques (ex: images Unsplash, vidéos "Big Buck Bunny", données de test) pour simuler une réussite.
   - Si une génération (vidéo, image, texte) ou un appel API échoue, l'application DOIT renvoyer un code HTTP d'erreur clair (500, 400, etc.) avec le message de l'erreur réelle.
   - Ne jamais simuler de latences, de succès ou de faux statuts.

2. **Sécurité par Défaut (Zero Trust)**
   - **Authentification stricte** : Aucun endpoint API (`/api/*`) ne doit être public s'il consomme des quotas ou des ressources sensibles. Validation explicite des clés API obligatoire.
   - **Protection SSRF & Injections** : Toujours filtrer et valider les URLs et les payloads entrants. Les IPs locales/internes sont interdites pour les requêtes sortantes.
   - **Exécution isolée** : L'utilisation de `shell=True` ou d'exécutions de commandes directes sans sandboxing absolu est strictement interdite.
   - **Rate Limiting** : Protéger chaque route via l'IP réelle en utilisant `req.ip` de manière sécurisée (attention au spoofing `X-Forwarded-For`).

3. **Robustesse & Production (Full-Stack)**
   - Gérer TOUTES les exceptions et promesses rejetées. Le crash du serveur Node.js doit être empêché via des intercepteurs globaux et des blocs `try/catch` précis.
   - Gérer l'état de manière stateless ou via des fichiers locaux/Bases de données fiables (éviter la dépendance à la RAM pure si utilisation de PM2/Clusters).
   - Protéger les streams (SSE) avec les headers appropriés (ex: `X-Accel-Buffering: no`).

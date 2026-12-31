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

---

# Cycle Mise à Jour / Correction — Nexus-III (Hostinger)

## Identifiants de la prod
| Élément | Valeur |
|---|---|
| Site en ligne | `https://rosybrown-bee-361798.hostingersite.com` |
| Account Hostinger | `u553470204` (order 1008949706) |
| Source | GitHub `alexissmartconnect-art/Nexus-III`, branche `main` (auto-build Hostinger au push) |
| Runtime | Node.js 22+ (`engines.node >=22.14.0` — aligner le runtime Hostinger sur 22, idéalement 24 LTS), express 5, npm, build Vite + esbuild, entry `build/server.cjs` (relais `dist/server.cjs` côté Hostinger) |
| Outil agent | MCP `hostinger-hosting` (config opencode : `~/.config/opencode/opencode.jsonc`) |

## Procédure (à chaque correction)
1. **Diagnostiquer** via MCP `hostinger-hosting` (toujours `search` puis `execute`) :
   - `hosting_nodejs_runtime-logs` — params : `username: u553470204`, `domain: rosybrown-bee-361798.hostingersite.com`, `period: "1h"` (format validé).
   - Builds : chercher `list-builds`, `get-build`, `analyse-failed-build` et les exécuter avec les mêmes `username`/`domain`.
2. **Corriger le code** dans ce dépôt (en respectant les principes ci-dessus : zéro mock, zero trust, robustesse).
3. **Valider en local** : `npm run build` doit passer ; démarrer le serveur et vérifier une réponse HTTP correcte avant tout push.
4. **Déployer** : `git add -A && git commit -m "fix: <description>" && git push origin main` → Hostinger relance le build automatiquement.
   - Si l'auto-build ne part pas dans les 2 min : exécuter l'opération `start-build` (branche `main`) via MCP.
5. **Vérifier en prod** :
   - Suivre le build (`get-build`) jusqu'à `completed`.
   - `curl -s -o /dev/null -w "%{http_code}" https://rosybrown-bee-361798.hostingersite.com` → attendu : `200`.
   - Relire `runtime-logs` : le serveur doit démarrer proprement (port 3000, `/api/live` prêt). Les 2 avertissements connus sont bénins : clé `APP_API_KEY` absente (optionnelle) et `lsnode: no request in 300 seconds, exit` (idle timeout).
6. **Si la prod casse** : relire les logs de build + runtime, corriger, repousser (boucle 2→5). En dernier recours : opération `restart-application` via MCP.

## Règles
- **Jamais** le token Hostinger dans le dépôt, les scripts ou les commits — il ne vit que dans la config locale opencode.
- Les variables d'environnement de prod se gèrent via l'opération MCP `env` (settings), pas dans le code.
- Ne pas toucher l'autre site Node.js `sure-white-kudu-94` (app `nas-simple-media`) sans consigne explicite.
- En cas d'erreur, rapporter le code HTTP réel et l'extrait de log, jamais un statut fictif.
- Réponses de l'agent : concises, en français.

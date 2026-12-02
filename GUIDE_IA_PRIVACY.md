# Guide — Politique de confidentialité des requêtes IA

Ce document décrit la règle appliquée côté serveur à chaque requête IA.
Source de vérité unique : `server/ai/policy.ts`. Tests : `tests/aiPrivacyPolicy.test.ts`.

## 1. Principes

- Le prompt destiné à un fournisseur sérieux (payant, rétention zéro) n'est **jamais réécrit**.
- Ce qui part chez un **tiers gratuit** (Pollinations) ou **dans une URL** est masqué.
- Un contenu **secret** envoyé à un tiers gratuit ou à une URL est **refusé** (HTTP 422, code `PRIVACY_REFUSED`), jamais transmis.
- La rétention zéro (ZDR) est décidée **par le serveur**, pas par le `localStorage`.
- Aucun prompt n'est journalisé par le module de politique (aucun `console.*`).

## 2. Détection

| Catégorie | Traitement |
|---|---|
| Clés API (`sk-`, `sk-or-v1-`, `AIza…`, `gsk_…`, `AKIA…`, `ghp_…`, `xox…`) | secret, masqué |
| JWT (`eyJ….eyJ….…`) | secret, masqué |
| Mot de passe / secret assigné (`mot de passe :`, `password=`, `token:`…) | secret, valeur masquée (mot-clé conservé) |
| Blocs de clé privée PEM | secret, masqué |
| Phrase de récupération (seed phrase) | secret, **uniquement si ancrée sur un mot-clé** (« seed phrase », « phrase de récupération »…) |
| IBAN | secret, masqué **seulement si la somme de contrôle mod 97 est valide** |
| Carte bancaire | secret, masqué **seulement si Luhn est valide** (un numéro de dossier n'est pas masqué) |
| E-mail | donnée personnelle, masquée |
| Téléphone français | donnée personnelle, masquée |

Les substitutions sont des fonctions : un texte contenant `$1` ou `$&` n'est pas corrompu.

## 3. Niveaux et rétention

- `public` : aucune donnée sensible détectée.
- `personal` : e-mail ou téléphone détecté.
- `secret` : au moins une catégorie secrète.

**Rétention zéro** :
- un contenu `personal` ou `secret` impose ZDR, même si le curseur client est éteint ;
- `AI_ZDR_MODE=strict` (défaut) : ZDR toujours imposée ;
- `AI_ZDR_MODE=client` : le curseur client est honoré pour un contenu `public` uniquement ;
- l'absence d'avis du client compte comme **protégé**.

## 4. Classification des fournisseurs

| Fournisseur | Classe | Signification |
|---|---|---|
| OpenRouter | `zero` | Uniquement avec le filtre `provider: { data_collection: "deny", zdr: true }`, **sauf exception décidée par l'opérateur le 02/12/2026** : les modèles `:free` n'ont aucun endpoint ZDR (404 « data policy »), l'entraînement est accepté pour eux seuls, sur contenu `public` uniquement (mention « Gratuit · données possiblement utilisées pour l'entraînement » dans l'interface). Les modèles payants gardent le filtre. |
| Gemini | `paid-only` | La rétention zéro n'existe que sur l'offre payante. **Ce n'est pas « zéro rétention ».** |
| Pollinations | `collects` | Tiers gratuit : ne reçoit jamais de contenu `secret`, et les `personal` sont masqués. |
| Tout autre fournisseur absent de la table | `collects` | Classement conservateur par défaut. |

Pour un contenu `secret`, seuls les fournisseurs de classe `zero` sont autorisés.

## 5. OpenRouter : pas de second envoi non protégé

Si aucun endpoint OpenRouter ne respecte la politique, OpenRouter renvoie une erreur de politique.
Le serveur renvoie alors un message explicite (`interpretOpenRouterPolicyError`) et **ne relance jamais** la requête sans filtre.

## 6. Route unique et alias

- `POST /api/ai/run` : JSON, ou SSE si `Accept: text/event-stream`. Réponse : `text`, `model`,
  `provider`, `usage`, `costEur` (ou `null` si le tarif est inconnu), `privacy`
  (`level`, `zeroRetention`, `redacted`, `blocked`), `fallbacks`, `quota`.
- Les anciennes routes (`/api/stream/{gemini,openrouter,groq,mistral}`, `/api/chat`,
  `/api/gemini/chat`, `/api/openrouter/chat`, `/api/proxy/chat`) sont des alias `@deprecated`.
- Les adaptateurs (`server/ai/adapters/`) reçoivent la décision serveur. Ils ne lisent jamais la préférence du client.
- Les routes Anthropic, OpenAI, DeepSeek, Qwen et Agnes ne sont pas encore servies par la route unique : elles conservent leurs routes d'origine.

## 7. Quotas

- Collection Firestore `ai_quotas`, un document par sujet, fournisseur et jour (`{uid|ip}/{fournisseur}/{yyyy-mm-dd}`, encodé en un segment).
- Persistance réelle seulement si `FIRESTORE_PROJECT_ID` et `FIRESTORE_ACCESS_TOKEN` sont définis. Le jeton d'accès Google expire (environ une heure) : pour une production durable, il faut un mécanisme de renouvellement, à mettre en place par l'exploitant.
- Sans Firestore, ou en cas d'échec d'écriture : compteurs en mémoire, annoncés `quotaSource: "memory"`.
- `Retry-After` (429/402) bloque le fournisseur pendant la fenêtre indiquée (60 s par défaut).
- Budget en euros par jour et par utilisateur, compté uniquement pour les modèles dont le tarif figure au catalogue. Un tarif inconnu n'est jamais compté comme 0.

## 8. Images et vidéos

- **Image** (`POST /api/ai/image`) : Cloudflare FLUX en premier, puis Pollinations en secours. Le prompt est masqué avant envoi aux tiers gratuits et jamais placé en clair dans une URL. Un secret est refusé. L'image est vérifiée (signature et taille) avant d'être renvoyée.
- **Choix à valider** : pour les images, la rétention zéro n'exclut pas Cloudflare ni Pollinations (un prompt court est masqué plutôt qu'exclu). Sans cela, aucune image ne serait générable en mode strict.
- **Vidéo** (`POST /api/ai/video`) : soumission fal Kling asynchrone, puis `GET /api/ai/video/:taskId`. Aucune URL vidéo n'est inventée : sans `video.url` renvoyé par fal, la tâche est `failed`.

## 9. Diagnostic

`GET /api/health/privacy` : version de la politique, mode ZDR, fournisseurs payants déclarés, classification de rétention, magasin de quotas, présence (oui/non) de chaque clé. Aucune valeur de clé, aucun contenu, aucune donnée personnelle.

## 10. Limites connues de ce qui est vérifiable

- La conformité réelle des fournisseurs (politique de rétention de leurs API) n'est pas vérifiable depuis le code. La table ci-dessus est une déclaration du projet, à confirmer dans les conditions de chaque fournisseur.
- Les détecteurs sont des heuristiques : ils réduisent le risque mais ne garantissent pas la détection de toute donnée sensible.
- Les tests n'appellent aucun réseau fournisseur : ils utilisent un `fetch` simulé. La conformité réelle des API (OpenRouter, Gemini, Groq, Mistral, Cloudflare, fal) n'a pas été vérifiée en direct depuis cet environnement.
- Le streaming n'est pas token par token : la route renvoie le texte en un seul segment SSE, puis les métadonnées.
- Les pièces jointes (images, PDF) envoyées au chat Gemini ne sont pas encore transmises par la route unique.

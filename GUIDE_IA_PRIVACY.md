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
| OpenRouter | `zero` | Uniquement avec le filtre `provider: { data_collection: "deny", zdr: true }`, **sans exemption pour les modèles `:free`**. |
| Gemini | `paid-only` | La rétention zéro n'existe que sur l'offre payante. **Ce n'est pas « zéro rétention ».** |
| Pollinations | `collects` | Tiers gratuit : ne reçoit jamais de contenu `secret`, et les `personal` sont masqués. |
| Tout autre fournisseur absent de la table | `collects` | Classement conservateur par défaut. |

Pour un contenu `secret`, seuls les fournisseurs de classe `zero` sont autorisés.

## 5. OpenRouter : pas de second envoi non protégé

Si aucun endpoint OpenRouter ne respecte la politique, OpenRouter renvoie une erreur de politique.
Le serveur renvoie alors un message explicite (`interpretOpenRouterPolicyError`) et **ne relance jamais** la requête sans filtre.

## 6. Limites connues de ce qui est vérifiable

- La conformité réelle des fournisseurs (politique de rétention de leurs API) n'est pas vérifiable depuis le code. La table ci-dessus est une déclaration du projet, à confirmer dans les conditions de chaque fournisseur.
- Les détecteurs sont des heuristiques : ils réduisent le risque mais ne garantissent pas la détection de toute donnée sensible.
- Les tests n'appellent aucun réseau fournisseur.

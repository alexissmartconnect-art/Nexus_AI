# AI Atlas

La page fournie est intégrée dans **Tous les outils → AI Atlas** (recherche « Atlas », raccourci Alt+L).
Son CSS reste isolé dans une iframe locale ; les vues existantes ne sont pas remplacées.
Le bouton « Piloter depuis le chat » prépare l’aide dans Chat Studio.

## Commandes Chat Studio

- `/atlas ouvrir` (ou « Ouvre AI Atlas »)
- `/atlas aide`
- `/atlas rechercher vidéo`
- `/atlas catégories`, puis `/atlas catégorie <nom exact>`
- `/atlas fiche ChatGPT`
- `/atlas favori ChatGPT`, `/atlas favoris`, `/atlas retirer favori ChatGPT`
- `/atlas note titre : Mon projet`
- `/atlas note : Contenu de la note` (accepte plusieurs lignes)
- `/atlas lire note`
- `/atlas prompt : Contenu du prompt`, `/atlas lire prompt`
- `/atlas modèles`, puis `/atlas modèle <identifiant ou libellé exact>`

Ces commandes explicites sont traitées localement, sans clé API ni consommation de jetons.
Elles fonctionnent depuis Chat Studio même sans avoir ouvert Atlas au préalable.
Les autres messages suivent le fonctionnement habituel du chat. Ce pont n’est pas
une automatisation générique de sites externes et n’est pas intégré au chat vocal/support.

## Données et sécurité

Les commandes lisent les données réelles de l’annuaire fourni, sans vérification des tarifs
ou disponibilités en temps réel. Aucun site externe n’est ouvert par une commande.
Le pont expose une liste fermée d’actions : pas de code arbitraire ni de sélecteurs libres.
Les textes saisis sont affectés aux valeurs des champs, pas interprétés comme du HTML.

Les notes et favoris Atlas restent dans les clés `ai-atlas-*` du stockage local du navigateur,
indépendamment des notes Nexus et de leur synchronisation. Remplir une note remplace son
contenu. Le prompt édité reste en session ; utiliser « Sauver en note » pour le conserver.
Changer d’outil préserve l’iframe ; recharger l’application réinitialise le prompt comme dans
la page d’origine. Les polices Google de la page originale restent optionnelles (polices
système de repli si le réseau est indisponible).

## Vérification

`node node_modules/tsx/dist/cli.mjs --test tests/aiAtlas.test.ts`

Couvre le routage explicite, les textes multilignes, la recherche réelle, les actions
non autorisées, les favoris corrompus, les notes persistées et le remplissage sans injection HTML.

# Créateur de site : arbitrage des trois branches de génération

Tout le studio « Créer » passe par **un seul point d'entrée** : `generateSiteFromPrompt()`
(`src/components/webStudio/webStudioSimpleGenerator.ts`). L'utilisateur voit une seule action —
décrire le site, joindre des documents, cocher les options — et le moteur arbitre ensuite entre
trois branches internes. Il n'y a **pas** trois outils parallèles : c'est un seul moteur, avec une
chaîne de secours qui ne se déclenche que si la précédente échoue.

## L'ordre d'arbitrage

```
prompt contient « React » ?
├─ OUI  → BRANCHE 1 : cahier des charges React (le modèle code, on scaffold le projet)
└─ NON  → BRANCHE 2 : plan JSON typé (le chemin principal, fiable même sur modèles gratuits)
           ├─ plan exploitable → site multi-pages construit par le design system
           └─ échec (aucun modèle ne rend de plan)
              └─ BRANCHE 3 : génération directe des fichiers (dernier recours)
                 ├─ fichiers exploitables → site livré
                 ├─ le modèle a renvoyé un plan JSON quand même → on le construit
                 └─ rien d'exploitable → erreur française claire, rien n'est écrit
```

## Ce que chaque branche produit

| Branche | Déclencheur | Sortie | Quand elle est utilisée |
|---|---|---|---|
| **1 · React** | le prompt contient `react` / `react.js` | projet React complet (composants, fichiers) | le client demande explicitement un cahier des charges React — on code, on ne résume pas en vitrine |
| **2 · Plan JSON typé** | tous les autres cas (default) | site multi-pages : accueil complet, galerie, 3 pages légales, formulaire, schema.org, thème clair/sombre ; `/en/` si option multilingue ; scène Canvas 3D si le prompt le demande | **chemin principal** — le JSON typé est robuste sur les modèles gratuits, puis auto-corrigé (une seule passe de complément si des sections manquent) et audité avant livraison |
| **3 · Directe** | échec de la branche 2 | les fichiers HTML/CSS/JS demandés au modèle, ou le plan JSON renvoyé malgré tout | **dernier recours** : si aucun modèle de la cascade ne produit de plan exploitable, le modèle rédige directement le site |

## Garanties communes aux trois branches

- **Cascade de modèles** (`runWithModelChain` + `webModelChain`) : le modèle sélectionné d'abord,
  puis les suivants de la chaîne — un modèle qui échoue ou répond mal ne bloque pas la création.
- **Documents joints** : le texte extrait (nom, services, prix, coordonnées, ton) est injecté en
  tête de consigne avec l'injonction « à utiliser en priorité, ne rien inventer qui les contredise ».
- **Photos de l'utilisateur** : optimisées côté serveur, injectées dans le plan et l'aperçu,
  exportées avec le projet (`images/…`).
- **Annulation** : un `AbortSignal` traverse les trois branches ; l'utilisateur peut interrompre à
  tout moment.
- **Aucun état écrit à l'échec** : si aucune branche ne produit de fichiers exploitables, l'erreur
  est levée en français et le projet n'est pas créé avec du contenu partiel.

## Pourquoi ces branches existent (et pourquoi elles sont conservées)

1. **Réactivité** : une demande React est un besoin de code, pas un besoin de vitrine — la condenser
   en plan de site la trahirait.
2. **Fiabilité gratuit** : les modèles gratuits produisent mal du HTML long ; le plan JSON typé +
   auto-réparation + construction locale est le chemin le plus fiable, et c'est pour ça qu'il est
   le chemin **principal**, pas un fallback.
3. **Continuité de service** : la branche 3 existe pour qu'aucune panne de format ne laisse
   l'utilisateur sans site — c'est la « planche de sauvetage » de dernière ligne, pas un mode
   alternatif concurrent.

Le bug historique « anomalies entre le chat et la création » n'était **pas** dû à cette
multiplicité de branches, mais à la corruption de la source de l'aperçu par l'instrumentation
(`src/lib/previewSourceInstrumenter.ts`), corrigée et couverte par
`tests/previewSourceInstrumenterCorruption.test.ts` (6 tests de régression, dont 3 qui échouaient
sur l'ancien code). Les trois branches ci-dessus partagent le même point d'entrée et la même
garantie « rien n'est écrit à l'échec » ; les supprimer casserait la couverture de tests qui les
assure (`tests/webStudioGenerator*.test.ts`, `tests/chatOrbNewStudio.test.ts`).

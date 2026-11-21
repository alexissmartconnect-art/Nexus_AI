# Créateur d'applis (« Créer une appli »)

Point d'entrée : **Usine Web → onglet « Créer une appli »** (distinct de « Nouveau site »).
Même studio que les sites (`WebFactoryStudioView` / `WebLiveSandboxChat`, aperçu `GoogleStudioLivePreview`,
mini-bundler `webStudioPreviewBuilder.ts`, export, historique). Aucun troisième système.

## Parcours
1. Description en français → **plan** JSON (nom, fonctions, fichiers, bibliothèques).
2. **Code** React + TypeScript multi-fichiers. Fichiers de base déterministes et protégés :
   `index.html`, `src/main.tsx`, `package.json` (dépendances = imports réels), `vite.config.ts`, `tsconfig.json`.
3. **Vérification** statique : syntaxe TSX, imports/exports, dépendances autorisées, secrets, `import.meta`/`process.env`.
4. **Aperçu réel** : succès uniquement sur le message `ready` du cycle de vie de l'iframe (premier rendu).
5. Erreur (validation ou console) → renvoyée au modèle → **3 corrections maximum**, puis échec honnête
   (code conservé, restauration possible).
6. Itération par chat, export ZIP, sauvegarde IndexedDB par compte (`app:user:<uid>`, séparée des sites), historique.

Progression : étapes réelles + temps écoulé, bouton Annuler, jamais de pourcentage.

## Registre unique — `src/lib/appBuilder/registry.ts`
- `LANGUAGES` : TS/React, Tailwind, HTML/CSS/JS (aperçu) ; Node et Python **exportés seulement** (`server/`, `scripts/`).
- `LIBRARIES` : bibliothèques résolues par l'aperçu. `allowedInApps` = rendu réel vérifié par
  `tests/appBuilderLibraries.test.ts` avec les fichiers UMD identiques (même version) installés en devDependencies.
  - recharts 2.15.4 (UMD), date-fns 3.6.0 (+ locales fr, en-US, en-GB, es, de, it, pt, nl), react-router-dom 6.30.1 (UMD ;
    `BrowserRouter`/`HashRouter` en mémoire dans l'aperçu), zustand (implémentation native, API v5), lucide-react, React.
  - motion / framer-motion et canvas-confetti : imitation statique → **refusés pour les applis**.
  - Toute autre dépendance : refusée explicitement (validation + message au modèle).
- `SKILLS` : fiches injectées selon le besoin détecté (socle : UI/UX + accessibilité, sécurité, export ; selon la demande :
  formulaires, état/stockage local, API via proxy, graphiques/tableaux, PWA).
- `AGENT_TOOLS` : listFiles, readFile, writeFiles, validate, runPreview, readConsoleErrors (implémentés par `createAppToolbox`).

Ajouter une bibliothèque = une entrée dans `LIBRARIES` + le paquet identique en devDependency + un test de rendu.

## Modèles — `src/lib/appBuilder/engine.ts`
Le pipeline n'appelle que `AppBuilderEngine.complete({ purpose, system, user, signal })`.
- `createMonoAgentEngine` : cascade existante (`webModelChain` : routeur gratuit, puis OpenRouter gratuit),
  clés de l'utilisateur du Coffre API via `makeWebChat`. Modèle payant seulement s'il est choisi explicitement.

### Brancher le mode Équipe plus tard
Implémenter un second moteur, sans toucher au pipeline :

```ts
export function createTeamEngine(runTeam: RunTeam): AppBuilderEngine {
  return {
    kind: 'team',
    async complete({ purpose, system, user, signal }) {
      const out = await runTeam({ tasks: [{ id: purpose, system, user }], roles: ['coordinateur', 'codeur', 'relecteur'], onProgress: () => {}, signal });
      return { text: out.text, provider: out.provider, model: out.model };
    },
  };
}
```
puis remplacer `createMonoAgentEngine(...)` dans `WebLiveSandboxChat` (`handleCreateApp` / `handleIterateApp`).

## Limites
- Aperçu dans un `srcdoc` : pas de vraie barre d'adresse, pas de serveur ; `server/` et Python ne sont jamais exécutés.
- « Premier rendu reçu » ≠ validation fonctionnelle complète : l'utilisateur doit tester ses boutons.
- Les scripts de l'aperçu viennent d'unpkg (connexion requise).

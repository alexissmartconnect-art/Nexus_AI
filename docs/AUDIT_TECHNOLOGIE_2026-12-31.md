# Audit technologie & modernisation — 31 décembre 2026

> Périmètre : stack du site (Nexus), dépendances, et **outils de création de sites premium**
> (Studio Web, créateur d'applis, cloneur, templates exportés, effets CDN des sites « Service local pro »).
> Baseline avant travaux : `tsc` propre, **2547 tests verts**, `npm audit` = **24 vulnérabilités (2 critiques, 10 hautes)**.
> Après travaux : `tsc` propre, **2547 tests verts** (même comptage), build Vite 7 + serveur OK, smoke test réel du serveur OK, **11 vulnérabilités résiduelles** — toutes en outillage de build optionnel ou alias de test (détail §4).

---

## 1. Stack principale mise à jour

| Composant | Avant | Après | Notes |
|---|---|---|---|
| Vite | 6.2 (critique GHSA-p4f5-76q4-ffq7) | **^7.3.8** | plugin-react aligné (voir ci-dessous) |
| @vitejs/plugin-react | ^5.0.4 | **^5.2.0** | compatible Vite 7 |
| vite-plugin-pwa | ^1.3.0 | **^2.0.0** | SW généré à l'identique (83 entrées précache) |
| Express | ^4.21 | **^5.3.0** | fallback SPA `*` → `/*splat` (path-to-regexp v8) ; types `@types/express` ^5.0.6 |
| TypeScript | ~5.8.2 | **~5.9.3** | 5 sites `Uint8Array<ArrayBufferLike>` durcis par les nouveaux lib types, corrigés proprement |
| React / ReactDOM | ^19.0.1 | **^19.3.1** | |
| Tailwind CSS (build) | ^4.1.14 | **^4.3.5** | inchangé sur le principe (déjà v4 CSS-first) |
| Firebase | ^12.18 | **^13.5.1** | ⚠️ ses paquets Node annoncent `node >=24.12` (warning EBADENGINE sous Node 22) : le bundle navigateur fonctionne, mais Node 24 LTS est le prochain palier à planifier (§4) |
| lucide-react | ^0.546 | **^1.98.0** | Lucide 1.x retire les icônes de marques : `Github` → `GitBranch`, `Chrome` → `Compass` (3 fichiers) |
| Recharts | 2.15.4 (devDep égarée !) | **^3.11.3** en `dependencies` | `npm install` avertissait : « 1.x and 2.x branches are no longer active » |
| Three.js | ^0.186 | **^0.188** | |
| motion | ^12.23 | **^15.0.4** | |
| nodemailer | ^10.2 (+ `@types/nodemailer`) | **^11.4.1** | v11 fournit ses types : `@types/nodemailer` supprimé |
| dotenv | ^17.2 | **^18.0.10** | |
| ws | ^8.22 | **^8.23.4** | hors plage vulnérable |
| Tailwind browser/site | Play CDN v3 | **@tailwindcss/browser@4.3.5** | voir §2 |
| Node | `.node-version` = 22.14.0 | **22.22.3** | `.nvmrc` reste `22` (LTS jusqu'en avril 2027), Docker/CI déjà alignés sur 22 |

### Hygiène `package.json`
- **Reclassement des dépendances** : Vite, plugin-react, vite-plugin-pwa, Tailwind (build), TypeScript, esbuild, tsx, @babel/* et tous les `@types/*` passent de `dependencies` à **`devDependencies`** (ils ne servent qu'au build/test). Conséquence : une installation de production (`--omit=dev`, comme le déploiement Hostinger existant) n'installe plus le serveur de développement Vite — la vulnérabilité critique Vite disparaît de la surface de production.
- **Suppressions** : `autoprefixer` (inutilisé dans ce dépôt depuis le passage à Tailwind v4 ; il ne vivait que dans les templates générés, eux aussi mis à jour), `@types/nodemailer` (types intégrés à nodemailer 11), `prop-types` (requis uniquement par l'ancien UMD Recharts 2).
- `react-router-dom` (dev, ^7.18.8) : le `package.json` du dépôt reste cohérent ; l'appli elle-même ne l'importe pas (routing maison), il sert aux exports générés et aux tests.

### Correctifs de code imposés par les montées de version
- **Express 5** : `app.get('*')` (fallback SPA) et les `app.all('*')` des tests → `/*splat`. Même correction dans **les templates de serveurs générés** (`webStudioExportEngine`, `webCloneGenerator`) : les sites Node exportés déclarent désormais Express ^5, leur ancien fallback les aurait fait planter au démarrage.
- **Types Express 5** : `req.params.id` peut valoir `string | string[]` → `String(...)` explicite dans `server/account/skills.ts`.
- **TS 5.9** : copies explicites `new Uint8Array(x)` dans `crypto.ts`, `deck/download.ts`, `voiceAudioRecorder.ts`, `tests/imageProxy.test.ts` (les octets sont identiques, le type est maintenant précis).

---

## 2. Outils de création de sites premium — obsolescence trouvée et corrigée

### 🔴 Le Play CDN Tailwind v3 est déprécié — remplacé partout (23 occurrences)
`https://cdn.tailwindcss.com` (Tailwind Play CDN v3, déprécié par l'éditeur, lent, avertissement console, taillé pour le prototypage) était injecté dans : la coque d'aperçu du Studio Web, les exports (React, WordPress/PHP, 404, PWA), l'analyseur ZIP, les templates, le cloneur, le moteur Markdown, `server.ts`. Tout est remplacé par **`@tailwindcss/browser@4.3.5`** (version navigateur officielle de Tailwind v4, même numéro que le build du dépôt), avec :
- reconnaissance du nouveau CDN dans les détecteurs anti-double-injection (`webArtifactExtractor`, `MarkdownRenderer`) — les documents utilisateur contenant encore l'ancien Play CDN restent détectés ;
- conversion de la seule configuration JS inline restante (cloneur web) en `@theme` CSS v4 (`--color-brand-*`, `--font-sans`, `@custom-variant dark`).

Limite à connaître : le build navigateur Tailwind v4 est un JIT **runtime** — parfait pour aperçu/démo, mais pour un site de production généré, préférer l'export React/Vite compilé ci-dessous.

### 🔴 Les sites React générés/exportés partaient sur une stack d'une génération en retard
- **`reactSiteScaffold`** (créateur de sites IA) : Vite 6 + plugin-react 4 + **Tailwind 3.4 + PostCSS + autoprefixer + `tailwind.config.mjs`** → **Vite ^7.3.8 + plugin-react ^5.2.0 + Tailwind ^4.3.5 via `@tailwindcss/vite`**, CSS `@import "tailwindcss";`, fichiers `tailwind.config`/`postcss.config` supprimés, React ^19.3.1, lucide-react ^1.98.0, TS ~5.9.3. Le prompt système impose désormais la forme v4 au modèle.
- **`appBuilder/pipeline`** (package.json des applis créées) : mêmes alignements (Vite ^7.3.8, Tailwind ^4.3.5).
- **`generateReactViteBundle`** (export React/Vite) : même traitement + suppression du `tailwind.config.js` généré ; son `src/index.css` passe en `@import "tailwindcss";`.
- **Cloneur web** : stack React exportée modernisée, **ajout du `vite.config.ts` manquant** (sans lui, Tailwind v4 ne traiterait pas le CSS — l'export était structurellement incomplet), stack Node fullstack : Express ^4.21 → **^5.3**, dotenv ^16 → **^18**, esbuild ^0.25 → ^0.28, TS ^5.7 → ~5.9.
- **Template Next.js/PHP** : React ^19.3.1, motion ^15, lenis ^1.3.32, lucide ^1.98, Tailwind ^4.3.5, TS ~5.9.
- **Template TinyTrails** : directives `@tailwind base/components/utilities` → `@import "tailwindcss";`.

### Bibliothèques de l'aperçu « applis créées » (`registry.ts`) — versions réelles alignées
| Bibliothèque | Aperçu (avant) | Aperçu (après) | Export npm (après) |
|---|---|---|---|
| Recharts | 2.15.4 UMD (+ prop-types) | **3.11.3 UMD** (+ `react-is@18.3.1` UMD, external du bundle v3 ; dernier react-is en UMD, compatible par `Symbol.for`) | ^3.11.3 |
| date-fns | 3.6.0 (`cdn.min.js`) | **4.4.0** (`cdn.js`, nouveau chemin v4 ; global `dateFns` inchangé) | ^4.4.0 |
| React Router | 6.30.6 UMD | 6.30.6 UMD **conservé** : React Router 7 ne publie plus de build UMD (vérifié sur le tarball) | **^7.18.8** (avant ^6.30.6) |
| React / ReactDOM | 18.3.1 UMD | 18.3.1 UMD **conservé** : React 19 a supprimé ses builds UMD (vérifié sur react@19.3.1) — le code généré utilise des hooks compatibles 18/19 ; expliqué en commentaire dans la coque | ^19.3.1 |
| Lucide (icônes aperçu) | 0.460.0 | **1.98.0** (l'UMD `dist/umd/lucide.js` existe toujours) | ^1.98.0 |
| Babel standalone (aperçu) | 7.26.4 | **7.29.21** (dernier 7.x ; `babel.min.js` toujours présent) | — |

Le harnais de test (`appPreviewHarness`) a reçu l'alias `preview-react-is` (même patron que les alias React Router 6 déjà en place) et reconnaît le nouveau script Tailwind navigateur.

### Effets premium des sites « Service local pro » (Lot C) — CDN épinglés mis à jour, SRI recalculés
Empreintes SHA-384 **recalculées le 31/12/2026 depuis les fichiers officiels npm** (jsDelivr sert ces fichiers tels quels, donc les SRI correspondent aux octets réellement servis) :

| Effet | Avant | Après |
|---|---|---|
| GSAP + ScrollTrigger | 3.13.0 | **3.15.1** |
| Lenis | 1.1.13 | **1.3.32** |
| Lottie | 5.12.2 | **5.13.0** |
| Three.js | **0.149.0 (2022)** `three.min.js` UMD | **0.188.0** `three.module.js` **ESM** (`module: true` ; le code généré récupère le namespace via `import()` dynamique après le chargement SRI ; Three ne publie plus de build UMD/min depuis r160+) |
| Rive | 2.21.6 | **2.61.0** |
| model-viewer | 3.5.0 | **4.4.0** |
| Pannellum (+CSS) | 2.5.6 | **2.5.7** |

---

## 3. Ce qui a été vérifié (pas seulement édité)
- `npm run lint` (tsc + TS 5.9) : propre.
- `npm run build` : Vite 7 + PWA 2 + bundle serveur esbuild OK.
- **Suite complète : 2547 tests verts, 0 échec** (identique au baseline) — dont les tests qui rendent réellement Recharts 3 (SVG), date-fns 4 (dates en français), React Router 6 en aperçu, le démarrage serveur Express 5 (`hostingerEntry`), et les exports migrés (TinyTrails, appBuilder bout-en-bout).
- Smoke test serveur de production : démarrage OK, `GET /` → 200, fallback SPA `/*splat` → 200.
- `npm audit` : 24 vulnérabilités → **11**, zéro critique.

---

## 4. Résiduel — obsolète, à surveiller ou volontairement non migré

### Vulnérabilités restantes (11) : toutes hors runtime du site
- **Chaîne electron-builder** (`app-builder-lib`, `dmg-builder`, `tar`, `glob`, `semver`…) : outillage **optionnel** de packaging desktop Windows (`npm run electron:build`), jamais installé en production web ni exécuté par le serveur. Les correctifs exigent des `overrides` forcés sur des API non testables ici (packaging Windows) : refusé plutôt que fragile. À traiter lors d'une session dédiée Electron.
- **Alias de test React Router 6.30.6** (`preview-react-router*`, `preview-react-is`) : fichiers UMD servant uniquement au harnais jsdom, jamais servis en production.

### Majeures disponibles mais non migrées (testées = non) — à planifier
- **`@google/genai` 2.32 → 3.12** : SDK IA central (génération + Live). Migration à instruire avec la documentation du SDK et les tests `liveApiClient`/`geminiStream` ; risque réel de renommages d'API.
- **`vite` 7.3 → 8.4 + `@vitejs/plugin-react` 6** : plugin-react 6 exige le compilateur React (`babel-plugin-react-compiler`) en peer — changement de paradigme de compilation pour une app de cette taille ; Vite 7 est la ligne stable éprouvée.
- **`typescript` 5.9 → 7.1** : nouvelle ligne native, écosystème `@types` pas encore aligné partout ; 5.9 est la dernière 5.x sûre.
- **`pdfjs-dist` 4.10 → 6.5** : API worker/parser évolutive, à migrer avec ses 3 consommateurs et leurs tests PDF.
- **`electron` 42 → 45** : même session que la chaîne electron-builder ci-dessus.
- **Node 22 → 24 LTS** : recommandé (Firebase 13 annonce déjà `node >=24.12` pour ses paquets Node ; Node 22 LTS se termine en avril 2027). Migration : `.nvmrc`, `engines`, Dockerfile (`node:24-alpine`), CI, runtime Hostinger — à valider en recette complète.
- **`date-fns` v4** affiche en console « CDN files have moved to @date-fns/cdn » : l'aperçu fonctionne (global `dateFns` inchangé, testé), mais basculer l'aperçu sur le paquet `@date-fns/cdn` lors d'un prochain passage.

### Points d'attention préexistants relevés (non modifiés)
- **`html2canvas` 1.4.1** : dernière version publiée en 2022, non maintenu. Il reste utilisé avec replis existants (SVG foreignObject, impression système). Candidat à remplacement (`html-to-image`) dans une session dédiée captures d'écran.
- **Incohérence documentaire prod** : `AGENTS.md` annonce un runtime Hostinger « Node.js 18 » alors que `engines.node >=22.14` — aligner le runtime Hostinger sur Node 22 (idéalement 24) au panneau d'hébergement ; c'est l'écart le plus risqué relevé, car indépendant du code.
- **Vercel** : le dépôt n'a pas de `vercel.json` et ce n'est pas un oubli — l'application est un **serveur Node monolithique longue durée** (Express + WebSockets + Python/FFmpeg + Chromium headless), incompatible avec le modèle serverless de Vercel sans réécriture majeure. Les cibles cohérentes restent Hostinger/VPS/Docker (déjà documentées).
- **Actions GitHub** en v4 (`checkout`, `setup-node`, `upload-artifact`…) : toujours fonctionnelles ; les passer en v5 se fera quand les runners les imposeront, avec la CI comme garde-fou.
- **Aperçu React 18 vs export React 19** (§2) : divergence assumée et documentée dans le code — la vraie suppression de cette divergence passerait par un aperçu en modules ESM (importmap) plutôt qu'en UMD+Babel, chantier d'architecture à part entière.
- **Tailwind navigateur pour les sites statiques générés** : les exports HTML autonomes utilisent le JIT navigateur (pratique, zéro build) ; pour un site premium de production, l'export React/Vite compilé (Tailwind v4 compilé) reste la voie recommandée — les deux voies coexistent déjà dans le studio.

---

## 5. Fichiers touchés (résumé)
- `package.json` + `package-lock.json` : montées de versions, reclassements, suppressions, alias `preview-react-is`.
- `server.ts`, `server/account/skills.ts` : Express 5 (`/*splat`, `req.params`).
- `src/lib/{crypto,deck/download,voiceAudioRecorder}.ts`, icônes Lucide 1.x (`ConnectorsView`, `GithubProjectsPanel`, `ManusBrowserOperatorView`).
- Créateur de sites : `reactSiteScaffold`, `tinyTrailsTemplate`, `webStudioExportEngine`, `webCloneGenerator`, `appBuilder/{registry,pipeline}`, `hostingerNextPhpGenerator`, `webStudioPreviewBuilder`, `localProLotC`, `webArtifactExtractor`, `MarkdownRenderer`, `AutonomousAgentView`, `webStudioSimpleGenerator`, `webTemplatesData`, `zipProjectAnalyzer`, `server.ts` (CDN Tailwind).
- Tests alignés : `appBuilderLibraries`, `appBuilderEndToEnd`, `tinyTrailsReact`, `errorHandling`, `apiAuthGate*`, `imageProxy`, harnais `appPreviewHarness`.
- `.node-version` (22.22.3), badges README, ce document.

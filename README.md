# 🌌 NEXUS / KAI OS — Multimodal Creative AI Operating System

[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-blue.svg?logo=typescript)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19.0-61dafb.svg?logo=react)](https://react.dev/)
[![Tailwind CSS](https://img.shields.io/badge/TailwindCSS-v4.1-38b2ac.svg?logo=tailwind-css)](https://tailwindcss.com/)
[![Node.js](https://img.shields.io/badge/Node.js-20+-green.svg?logo=node.js)](https://nodejs.org/)
[![Vite](https://img.shields.io/badge/Vite-6.2-646CFF.svg?logo=vite)](https://vitejs.dev/)
[![Python](https://img.shields.io/badge/Python-3.11%20%7C%20FFmpeg-yellow.svg?logo=python)](https://python.org/)
[![License](https://img.shields.io/badge/License-MIT-purple.svg)](LICENSE)

> **Status (24 Nov 2026)** : Lint clean, 2219 tests verts, build Vite + esbuild OK, `pack-hostinger.cjs` fonctionnel. CI en cours sur GitHub Actions.

> **NEXUS** est un système d'exploitation créatif propulsé par l'IA. 
> **L'Orb est l'interface. KAI est l'orchestrateur. Les modèles sont des moteurs d'intelligence interchangeables.**
>
> La couverture réelle des priorités P0/P1/P2 et les limites connues sont documentées dans [`docs/ROADMAP_CAPABILITIES.md`](docs/ROADMAP_CAPABILITIES.md).

---

## 📑 Sommaire

1. [Architecture & Principes Directeurs](#-architecture--principes-directeurs)
2. [Fonctionnalités Clés](#-fonctionnalités-clés)
3. [Raccourcis Clavier & Disposition des Outils](#-raccourcis-clavier--disposition-des-outils)
4. [Matrice de Fiabilité & Statuts Réels](#-matrice-de-fiabilité--statuts-réels)
5. [Structure du Dépôt](#-structure-du-dépôt)
6. [Installation & Démarrage](#-installation--démarrage)
7. [Variables d'Environnement](#-variables-denvironnement)
8. [Moteur Vidéo & Animation Python](#-moteur-vidéo--animation-python)
9. [Déploiement (Hostinger, Windows, Docker)](#-déploiement)
10. [CI/CD & Workflows GitHub](#-cicd--workflows-github)
11. [Sécurité & Zero Trust](#-sécurité--zero-trust)

---

## 🏛 Architecture & Principes Directeurs

```
┌────────────────────────────────────────────────────────┐
│                   THE ORB (Interface)                  │
│       3D WebGL (Three.js) + Web Audio VU-Meter         │
└───────────────────────────┬────────────────────────────┘
                            │
┌───────────────────────────▼────────────────────────────┐
│                  KAI ORCHESTRATOR                      │
│       Intelligence Router, Cost Controller, Memory     │
└─────┬─────────────────────┬──────────────────────┬─────┘
      │                     │                      │
┌─────▼──────────┐   ┌──────▼─────────┐   ┌────────▼──────────┐
│  MULTI-MODELS  │   │ PYTHON MOTION  │   │ COCKPIT AUTOMATION│
│ Gemini, Claude,│   │ NumPy, Pillow, │   │ Omnicanal Email,  │
│ GPT-4o, DeepSeek│  │ FFmpeg H.264   │   │ WhatsApp, CRM     │
└────────────────┘   └────────────────┘   └───────────────────┘
```

- **The Orb is the interface** : Point d'interaction central, réactif en audio temps réel et tactile.
- **KAI is the orchestrator** : Analyse le prompt utilisateur, planifie, alloue le modèle optimal selon le budget/latence, et orchestre les outils.
- **Zero-Mock Policy** : Pas de fausses vidéos statiques ni de latences simulées. Si une tâche échoue, elle renvoie une erreur réelle traçable.
- **Provider-Independent** : Basculement transparent entre Google Gemini, Anthropic Claude, OpenAI, DeepSeek, Mistral, Groq, OpenRouter ou Qwen.

---

## ✨ Fonctionnalités Clés

### 1. 🎙️ The Voice Orb & Audio Pipeline
- Synthèse et analyse audio temps réel via l'API Web Audio native.
- Détection des niveaux sonores et calcul VU-meter à 60 FPS sans latence.
- Watchdog de silence avec reprise automatique.

### 2. 🧠 Multi-Provider Intelligence Hub
- Passerelle unifiée vers 9 fournisseurs d'intelligence : Gemini (2.5M context), Claude 3.7, GPT-4o, DeepSeek V3/R1, Mistral, Groq LPU, OpenRouter, Qwen, Agnes AI.
- Stratégie d'allocation dynamique : **FREE → ECO → BALANCED → PREMIUM**.
- Gestion stricte des quotas et protection du budget.

### 3. 🎬 Nova Motion Video Engine (Python 3 & FFmpeg)
- Moteur de rendu procédural vectoriel haute précision via NumPy et Pillow.
- Pipeline d'encodage H.264 / MP4 réel orchestré par FFmpeg.
- Extraction automatique des vignettes clés (keyframes strip) et métadonnées techniques (ffprobe).
- Streaming HTTP chunké avec support du range-seeking (`206 Partial Content`).

### 4. 💻 Studio Web & Inspecteur Visuel
- Éditeur de code intégré avec coloration syntaxique PrismJS.
- Prévisualisation live dans un bac à sable `<iframe>` isolé.
- Inspecteur d'éléments visuels avec sélection ciblée et rétro-propagation dans le code source.

### 5. 📬 Cockpit Agent Omnicanal
- Automatisation autonome de réponses sur Email (SMTP/IMAP) et messageries.
- Traitement de demandes clients avec approbation ou mode automatique.
- Suivi d'état persistant et journalisation sécurisée.

### 6. 📄 Export Professionnel Multi-Formats
- Export de notes, chats et synthèses au format **PDF** haute fidélité (jsPDF).
- Export en archive **ZIP** complète de code source.
- Scripts de déploiement et d'exécution autonomes (Windows `.bat`/`.ps1`, Hostinger, Docker).

---

## 🕹️ Navigateur interne (Chromium réel)

L'onglet **Navigateur Chromium** (raccourci `Alt + M`) ouvre un vrai Chrome/Chromium headless piloté par le serveur
via le protocole DevTools (CDP, sans dépendance npm supplémentaire). Ce n'est **pas** un lecteur HTTP déguisé :

- **Barre d'adresse intelligente** : `exemple.fr` navigue, « prix du café à Lyon » lance une **vraie recherche** dans Chromium.
- **Page vivante** : capture d'écran réelle, clic direct sur la capture (coordonnées converties), **repères numérotés
  cliquables** dessinés sur l'image, retour/avance/rechargement, onglets.
- **Observation structurée** : le serveur numérote les éléments interactifs (liens, boutons, champs, listes) et extrait le texte visible.
- **Extraction exploitable** : liens absolus, tableaux, formulaires (sans jamais lire les valeurs saisies), titres et texte,
  exportables en Markdown vers les notes et en **CSV** (un tableau ou tous). `Ctrl/Cmd + L` cible la barre d'adresse, la capture est téléchargeable.
- **Formulaires assistés** : la page est décrite champ par champ (libellé, type, requis, options) ; les valeurs
  saisies dans le panneau remplissent réellement les champs et restent dans un **brouillon** pour les étapes
  suivantes. Remplir n'envoie **jamais** : tout bouton d'envoi (ou Entrée dans un formulaire) devient une
  **demande de confirmation** affichée avec le récapitulatif — l'envoi n'a lieu qu'après approbation explicite.
  Les champs mot de passe, paiement et fichier ne sont jamais remplis. Chaque décision est tracée dans un
  **journal d'envoi** (confirmé / annulé / expiré, sans aucune valeur saisie) et le brouillon s'efface après
  une action engageante.
- **Missions Agent Smith** : « cherche X, compare deux boutiques, remplis ce formulaire » → boucle bornée
  observation → action → observation, en streaming SSE, avec arrêt manuel et détection de boucle
  (une action répétée sans changement de page est signalée puis arrêtée). L'agent voit les vrais résultats.
- **Reprise** : après un rechargement, la session active du compte est retrouvée automatiquement.
- **Outils du mini-agent** : `browser_open`, `browser_search`, `browser_observe`, `browser_click`, `browser_type`,
  `browser_press`, `browser_scroll`, `browser_screenshot`, `browser_extract`, `browser_fill_form` — proposés au
  modèle **uniquement** si un moteur est branché.

**Isolation et sécurité** : un profil Chromium temporaire **par compte** (jamais les cookies de l'utilisateur),
aucun mot de passe saisi, aucun paiement, téléchargements refusés, dialogues `confirm` refusés, et surtout un
contrôle réseau à chaque requête (SSRF) : adresses internes, IP privées, métadonnées cloud, `file:`/`ftp:`
et domaines résolvant vers une adresse non publique sont bloqués.

**Mise en service** (facultative : sans moteur, l'interface l'indique honnêtement et le Lecteur de page reste disponible) :

```bash
# Debian / Ubuntu
sudo apt-get install -y chromium
# Alpine (image Docker : build avec --build-arg INSTALL_CHROMIUM=1)
apk add --no-cache chromium
# ou un Chromium déjà lancé (poste Windows, conteneur dédié, Browserless)
BROWSER_CDP_URL=http://127.0.0.1:9222
```

Guide complet (variables, API, dépannage, Docker, CDP distant) : [`docs/NAVIGATEUR_CHROMIUM.md`](docs/NAVIGATEUR_CHROMIUM.md).

## ⌨️ Raccourcis Clavier & Disposition des Outils

Toute l'ergonomie de lancement repose sur **une source de vérité unique** : `src/lib/toolsCatalog.ts`.
Le Hub (`Alt + O`), la palette (`Ctrl + K`), la roue radiale (`Alt + R`) et le sélecteur de la barre
supérieure affichent exactement les mêmes outils, les mêmes badges et les mêmes raccourcis.

| Raccourci | Outil | Univers | Fonction |
| --- | --- | --- | --- |
| `Ctrl + K` | **Palette de commandes** | Navigation globale | Recherche universelle : outils, modèles IA et prompts. |
| `Alt + O` | **Hub des Outils & Studios** | Navigation globale | Ouvre le hub 360° regroupant les 16 outils par thème et fonction. |
| `Alt + R` | **Roue radiale des studios** | Navigation globale | Grille de lancement rapide filtrable, orientée mobile. |
| `Alt + T` | **Basculer le thème clair / sombre** | Navigation globale | Bascule instantanée du thème visuel Laptek. |
| `Alt + W` | Usine Web 360 & Bac à Sable Live | Web & Code | Générer & Créer |
| `Alt + M` | Navigateur Chromium (Agent Smith) | Web & Code | Exécuter & Automatiser |
| `Alt + A` | Auditeur Technique, SecOps & Santé | Web & Code | Analyser & Auditer |
| `Alt + V` | Studio Visuel & Asset Factory | Média & Audio | Générer & Créer |
| `Alt + S` | Studio Audio Suno & Découpe LTX | Média & Audio | Générer & Créer |
| `Alt + Y` | Analyseur Vidéo Viral & Reels/TikTok | Média & Audio | Analyser & Auditer |
| `Alt + J` | **Dossier Renseignement** — fiche biométrique & profil analytique | Média & Audio | Analyser & Auditer |
| `Alt + H` | Hologramme Vocal 3D & Live API | Média & Audio | Exécuter & Automatiser |
| `Alt + N` | Transcripteur Vocal Gemini 3.5 | Média & Audio | Générer & Créer |
| `Alt + C` | Chat Multi-IA & Orchestrateur KAI | Agents IA | Exécuter & Automatiser |
| `Alt + I` | Agent Smith Autonome | Agents IA | Exécuter & Automatiser |
| `Alt + D` | Arène de Débat & Consensus Multi-IA | Agents IA | Exécuter & Automatiser |
| `Alt + F` | Prompt Structuré Few-Shot (Google Studio) | Prompts & Savoirs | Structurer & Apprendre |
| `Alt + B` | Bibliothèque de Prompts & Bloc-Notes | Prompts & Savoirs | Structurer & Apprendre |
| `Alt + E` | Académie des Compétences IA | Prompts & Savoirs | Structurer & Apprendre |
| `Alt + K` | Coffre-Fort de Clés API | Sécurité & Coûts | Protéger & Contrôler |
| `Alt + P` | Contrôleur de Coûts & Devis Factures | Sécurité & Coûts | Protéger & Contrôler |

**Disposition & personnalisation du Hub (`Alt + O`)**

- **Par thème** (5 univers) ou **par fonction** (Générer, Exécuter, Analyser, Structurer, Protéger) :
  le regroupement est mémorisé entre les sessions.
- **Tri** : ordre catalogue, alphabétique ou par touche de raccourci.
- **Densité** : confortable (3 colonnes détaillées) ou compacte (4 colonnes, plus d'outils visibles).
- **Favoris ★** épinglés en tête du Hub, de la roue radiale, du dropdown et de la palette.
- **Récents** : les 6 derniers outils lancés, historisés localement (aucune donnée envoyée).
- **Antisèche raccourcis** : panneau dépliable listant les raccourcis globaux et les 17 lancements directs.
- **Thème clair / sombre** : toutes ces surfaces suivent le thème Laptek actif (`Alt + T`).
- **Navigation clavier complète** : `↑` `↓` pour parcourir, `Entrée` pour ouvrir, `Échap` pour fermer,
  une lettre seule (Hub ouvert) ou `Alt + lettre` (hors saisie) pour lancer l'outil.

---

## 🛠️ Fiabilité du lancement des outils

Les raccourcis globaux, le Hub, la palette, la roue et le sélecteur de la barre supérieure
utilisent le même lanceur : `src/lib/toolLauncher.ts` et `src/hooks/useToolLauncher.ts`.

- **Aucun faux succès** : une destination inconnue, un gestionnaire absent, un refus ou
  une exception affiche une erreur française avec sa cause, sans fermer le menu ni
  ajouter l'outil aux récents. Aucun repli silencieux vers l'accueil.
- **Asynchronisme réel** : la navigation est attendue avant l'historisation et la fermeture.
  Les doubles clics pendant une ouverture sont ignorés sur la surface concernée.
- **Portée du résultat** : ouvrir un studio signifie que son gestionnaire a accepté la
  navigation, **pas** qu'une génération média ou une API distante a réussi.
- **Historique indisponible** : si l'ouverture est acceptée mais le stockage échoue,
  un avertissement distinct reste visible et le menu est conservé. Pas de récent fictif.
- **Plein écran** : un refus de l'API navigateur conserve l'état réel et affiche sa cause ;
  il ne déclenche pas artificiellement le mode immersif.

### Contrat pour intégrer un outil

```ts
const result = await launchTool('arena', {
  onNavigate: async (target) => {
    // Effectuer la vraie navigation. Retourner false pour refuser,
    // ou lever une erreur avec sa cause. Ne jamais simuler une ouverture.
    await ouvrirDestination(target);
  },
});

if (result.ok === false) afficherErreur(result.error);
else if (result.warning) afficherAvertissement(result.warning);
```

Les gestionnaires acceptent `void` ou `true` (navigation acceptée), `false` (refus),
ainsi que leurs promesses. Toute autre valeur est rejetée. Les identifiants et destinations
sont résolus dans le catalogue canonique, jamais à partir d'une cible externe.

### Garde-fous clavier

`src/lib/toolKeyboard.ts` ignore les événements déjà consommés, les répétitions, la
composition IME (dont le code 229), AltGraph et les combinaisons de modificateurs non prévues.
Les raccourcis globaux respectent les champs de saisie, les sélecteurs, les éditeurs
`contenteditable` et les champs ARIA, y compris dans un Shadow DOM ouvert. La touche
logique du clavier est utilisée, sans repli sur la position physique `KeyX`.

Dans le Hub et la palette, les flèches et Entrée naviguent depuis leur propre recherche.
Les boutons, favoris, liens et autres champs conservent leur comportement natif.
Les cartes du Hub sont accessibles par Tab puis Entrée/Espace. Échap ferme le menu
sans interférer avec la composition. Les frappes clavier ne sont plus journalisées.

### Préférences locales validées

Les clés restent compatibles : `nexus_tools_favorites_v1`, `nexus_tools_recents_v1`,
`nexus_tools_layout_v1`. Les lectures filtrent les types invalides, les identifiants inconnus
et les doublons ; les récents sont bornés à six **à la lecture comme à l'écriture**.
Les modes de regroupement, tri, densité et le booléen de l'antisèche sont validés.
Un JSON corrompu ou un stockage illisible revient aux valeurs par défaut sans planter.
Une écriture refusée affiche une erreur, sans afficher un favori prétendument enregistré.
Les composants se synchronisent après persistance et via les événements `storage`.
Le tri « catalogue » restaure l'ordre canonique, même après un filtrage alphabétique.

### Vérification locale

```bash
npm install --no-audit --no-fund
./node_modules/.bin/tsc --noEmit
# Dans un autre terminal : npm run dev (serveur :3000 pour pythonVideoAgent)
npm test
npm run build
```

Les tests couvrent les 16 destinations dans les quatre menus DOM, leur résolution clavier,
les gestionnaires absents/refusés, les erreurs synchrones et asynchrones, les doubles clics,
la composition, les préférences corrompues et les erreurs de stockage. Le harnais jsdom
dispatche les touches sur l'élément focalisé et sépare les interactions avec `act`.
Les tests vidéo peuvent être explicitement ignorés si NumPy/Pillow ou FFmpeg sont absents ;
`STRICT_VIDEO_DEPS=1` exige ces dépendances. Ces skips ne prouvent pas un rendu vidéo réussi.
`tests/serverAuth.test.ts` verrouille le Zero Trust (signature exigée, forgérie refusée) et
l'exposition du code serveur (racine statique, `.map`, packeur, `.htaccess`).

---

## 📊 Matrice de Fiabilité & Statuts Réels

Conformément à la charte de transparence du projet :

| Module / Capacité | Statut | Détails Techniques |
|---|---|---|
| **Audio Web & VU-Meter** | `REAL` | Web Audio API standard, calcul FFT réel, watchdog matériel |
| **KAI Orchestration Router** | `REAL` | Routage contextuel, calcul de coût réel, proxy serveur sécurisé |
| **Python Video Engine** | `REAL` | Exécution Python 3.11, Pillow, NumPy, encodage réel FFmpeg MP4 |
| **Export PDF & ZIP** | `REAL` | Moteurs jsPDF & JSZip natifs côté client sans dépendance tierce |
| **Visual Inspector** | `REAL` | Instrumentation d'attributs `data-nexus-source-id`, manifestes réels |
| **CI/CD Hostinger & Workflows** | `REAL` | Pipeline GitHub Actions automatisé (build, test, rsync SSH / PM2) |
| **Canaux Cockpit Externes** | `PARTIAL` | IMAP/SMTP réels ; passerelles WhatsApp/Meta soumises aux webhooks API |

---

## 📁 Structure du Dépôt

```
.
├── .github/
│   └── workflows/
│       ├── deploy-hostinger.yml   # Workflow CI/CD automatique vers Hostinger (SSH/PM2)
│       └── npm-publish.yml        # Workflow de publication de package
├── server.ts                      # Serveur backend Express & Proxy IA sécurisé
├── server/
│   └── middleware/
│       └── auth.ts                  # Zero Trust : signature Firebase vérifiée, liste blanche, bouclier statique
├── scripts/
│   └── prune-server-artifacts.cjs   # Garantit qu'aucun artefact serveur ne traîne dans la racine servie
├── src/
│   ├── components/                # Composants UI React 19 (Orb, Chat, Studio, Video)
│   │   └── tools/                 # Atomes visuels partagés (keycaps, badges, accents par thème)
│   ├── lib/                       # Modules d'orchestration KAI, audio, catalogue d'outils
│   │   ├── toolsCatalog.ts        # Source de vérité : outils, thèmes, fonctions, raccourcis, recherche
│   │   └── toolPreferences.ts     # Favoris, récents et préférences de disposition (localStorage)
│   ├── types/                     # Définitions TypeScript strictes
│   └── main.tsx                   # Point d'entrée de l'application
├── build/                         # Bundle Node de production (`server.cjs`), HORS racine statique
├── tests/                         # Suite de tests automatisés (node:test + tsx)
├── public/                        # Actifs statiques, manifest PWA, robots, htaccess
├── Dockerfile                     # Conteneurisation de production
├── docker-compose.yml             # Orchestration multi-conteneurs
├── ecosystem.config.cjs           # Configuration PM2 pour hébergement Node.js
├── pack-hostinger.cjs             # Script d'empaquetage automatisé pour déploiement cPanel
├── .env.example                   # Modèle de variables d'environnement (sans secrets)
└── package.json                   # Dépendances et scripts de build
```

---

## 🚀 Installation & Démarrage

### Prérequis
- **Node.js** >= 20.0.0
- **npm** >= 10.0.0
- **Python** 3.10+ avec `ffmpeg` (pour le module vidéo/motion)

### 1. Cloner le projet
```bash
git clone https://github.com/votre-compte/nexus-kai-os.git
cd nexus-kai-os
```

### 2. Installer les dépendances
```bash
npm install
```

### 3. Configuration (Zéro variable `.env` requise)
Aucun fichier `.env` n'est nécessaire pour utiliser NEXUS. Une fois connecté à votre compte personnel dans l'application, ouvrez **Paramètres** ou le **Coffre d'API** pour renseigner vos propres clés API (Gemini, OpenRouter, Claude, OpenAI, DeepSeek, Mistral, Groq, Qwen, Agnes) et vos préférences (Zéro Rétention, DLP, Budget, Clés Média Cloudflare / fal.ai). Tout est automatiquement mémorisé avec votre compte (LocalStorage + Coffre Serveur chiffré AES-256-GCM + Cloud Firestore).

### 4. Lancer le serveur de développement
```bash
npm run dev
```
L'application est disponible sur : **`http://localhost:3000`**

### 5. Lancer la suite de tests
```bash
npm test
```

### 6. Compiler pour la production
```bash
npm run build      # client Vite -> dist/ ; serveur Node -> build/server.cjs
npm start          # production (le secret du coffre s'auto-répare s'il manque, voir « Configuration »)
```

> **Mode d'exécution.** Le serveur est en **production par défaut** : sans `NODE_ENV=development` ou `test`,
> aucun raccourci de développement n'est actif (pas de middleware Vite, pas d'identité non vérifiée ; le secret de coffre est, lui, auto-réparé partout s'il manque).
> `npm run dev` (via `scripts/dev.mjs`) et `lancer-windows.bat` positionnent `NODE_ENV=development` pour vous.

> `dist/` est la **seule** racine servie au navigateur. Le bundle serveur reste dans
> `build/` : ni `server.cjs` ni sa source map ne sont donc téléchargeables. Un build
> qui écrirait dans `dist/` est bloqué par `scripts/prune-server-artifacts.cjs`.

### 7. Poids du client (code-splitting)

Les 15 vues de studio sont importées par `React.lazy` et le `vite.config.ts` découpe
les bibliothèques lourdes (`three`, `firebase`, `@google/genai`, `jspdf`, `motion`,
`lucide-react`, `prismjs`, markdown) en chunks nommés. Le chunk d'entrée passe de
**5 593 kB (1 494 kB gzip) à 729 kB (196 kB gzip)** ; chaque studio ne se télécharge
qu'à son ouverture. Aucun `chunkSizeWarningLimit` n'est posé : le seuil d'alerte de
500 kB reste visible pour que la régression reste mesurable.

---

## 🔐 Configuration par Compte & Variables d'Environnement (Optionnelles)

**Toutes les clés API et tous les paramètres IA (Routeur, Zéro Rétention, DLP, Budget, Médias) se configurent directement dans l'interface une fois connecté à votre compte personnel.** Chaque compte dispose de son propre coffre chiffré (LocalStorage + Coffre Serveur AES-256-GCM `/api/account/state` + Cloud Firestore).

### Modèle multi-utilisateurs « apportez vos clés » (BYOK)

- Chacun se connecte avec **son propre compte Google (Firebase)** et enregistre **ses propres clés**. Le serveur vérifie cryptographiquement le jeton (`x-id-token`, signature RS256) : tout compte vérifié accède aux routes IA/média avec **uniquement ses clés** (coffre chiffré ou clés envoyées par son navigateur).
- Les clés serveur du `.env` ne servent **jamais** à un compte ordinaire : seuls les administrateurs (`ADMIN_EMAILS`, e-mail vérifié) ou `x-app-key` peuvent les utiliser. Votre crédit n'est donc jamais consommé par un autre utilisateur.
- Un en-tête ou une clé « de forme plausible » ne suffit plus à passer la barrière `/api/*` : il faut un compte vérifié.
- Routes réservées à l'administrateur (état ou ressources partagés du serveur) : `/api/python/*`, `/api/proton/*`, `/api/agent/cockpit/*`, `/api/health/system`, `/api/health/providers`, `/api/export/*`, `/api/download/hostinger-zip`.
- Limite de débit **par compte** (`USER_RATE_LIMIT_MAX`) en plus de la limite par IP : un compte ne peut pas épuiser le quota d'un autre, même derrière la même IP.

| Variable | Description | Obligatoire |
|---|---|---|
| `PORT` | Port HTTP du serveur (défaut : `3000`) | Optionnel |
| `ACCOUNT_VAULT_SECRET` | Secret du coffre chiffré par compte (AES-256-GCM, clé dérivée HKDF par compte, nom de fichier HMAC). **Recommandé en production**, ≥ 24 caractères, aléatoire (`openssl rand -base64 48`). Sans lui (ou s'il est trop court), le serveur **auto-génère** un secret long et le persiste à côté du coffre (`.vault-secret`) : plus d'erreur 503 « secret manquant ». **Ne le changez jamais** : les coffres existants deviendraient illisibles (le serveur répond alors 503 explicite sans rien écraser ; remettre l'ancien secret restaure tout). Jamais déduit de `APP_API_KEY`. Le dossier du coffre doit être persistant (hors webroot, non servi) ; sur un hébergement « versions + current » il est ancré hors des versions automatiquement. | **Prod : recommandé (auto-généré sinon)** |
| `ADMIN_EMAILS` | E-mails administrateurs supplémentaires (séparés par des virgules ; e-mail Google vérifié exigé). Les règles `firestore.rules` ont leurs propres adresses : à tenir à jour séparément | Optionnel |
| `APP_API_KEY` | Clé d'application pour **scripts / CI uniquement** (`x-app-key`). Les utilisateurs de l'application n'en ont pas besoin. Sans elle, `/api/*` reste fermé aux anonymes (401) | Optionnel |
| `USER_RATE_LIMIT_MAX` | Requêtes `/api` par minute et par compte vérifié | Optionnel |
| `RATE_LIMIT_MAX` | Requêtes `/api` par minute et par IP (×5 toléré pour un compte vérifié, réseaux partagés) | Optionnel |
| `ALLOWED_ORIGINS` | Origines autorisées à appeler l'API depuis un autre site (CORS fermé par défaut ; WebSocket `/api/live` soumis à la même règle) | Optionnel |
| `ALLOWED_FRAME_ANCESTORS` | Origines autorisées à intégrer l'app en iframe (défaut : `'self'`) | Optionnel |
| `WEBHOOK_SECRET` | Secret du webhook du cockpit ; en production, sans lui le webhook répond 503 | Optionnel |
| `ALLOW_SERVER_KEY_FALLBACK` | Autorise le recours aux clés serveur **pour l'administrateur** (désactivé par défaut en production) | Optionnel |
| `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `DEEPSEEK_API_KEY`, `MISTRAL_API_KEY`, `GROQ_API_KEY`, `QWEN_API_KEY`, `AGNES_API_KEY` | Clés de secours **réservées à l'administrateur** | Optionnel |

---|---|---|
| `PORT` | Port HTTP du serveur (défaut : `3000`) | Optionnel |
| `ACCOUNT_VAULT_SECRET` | Clé de chiffrement AES-256-GCM du coffre serveur par compte. **Recommandée en production** (≥ 24 caractères, aléatoire) ; sans elle, le serveur auto-génère un secret long persisté dans `.data/accounts/.vault-secret` (ou hors des versions sur hébergement versionné). **Ne la changez jamais** après le premier enregistrement (503 sans rien écraser ; remettre l'ancienne restaure tout) | Prod : recommandée (auto-générée sinon) |
| `GEMINI_API_KEY` | Clé Google AI Studio de secours (réservée admin) | Optionnel |
| `OPENROUTER_API_KEY` | Clé OpenRouter de secours (réservée admin) | Optionnel |
| `ANTHROPIC_API_KEY` | Clé Anthropic Claude de secours | Optionnel |
| `OPENAI_API_KEY` | Clé OpenAI de secours | Optionnel |
| `DEEPSEEK_API_KEY` | Clé DeepSeek de secours | Optionnel |
| `MISTRAL_API_KEY` | Clé Mistral AI de secours | Optionnel |
| `GROQ_API_KEY` | Clé Groq LPU de secours | Optionnel |
| `QWEN_API_KEY` | Clé Qwen / DashScope de secours | Optionnel |
| `AGNES_API_KEY` | Clé Agnes AI de secours | Optionnel |
| `ALLOW_SERVER_KEY_FALLBACK` | Autorise explicitement le recours aux clés serveur (admin vérifié ou `x-app-key` uniquement ; désactivé par défaut en production) | Optionnel |
| `APP_API_KEY` | Clé d'application Zero Trust pour scripts CI / fonctions admin. Sans elle, `/api/*` reste fermé en production (401) ; seuls un admin Firebase vérifié ou une clé personnelle de forme valide sur les routes BYOK passent | Recommandé |

---

## 🧭 Politique de confidentialité des requêtes IA

Toutes les requêtes IA passent par **une seule route publique**, `POST /api/ai/run`
(réponse JSON, ou flux SSE si l'en-tête `Accept: text/event-stream` est présent).
Les anciennes routes `/api/stream/*`, `/api/chat`, `/api/gemini/chat`,
`/api/openrouter/chat` et `/api/proxy/chat` restent disponibles comme **alias
dépréciés** qui empruntent le même chemin serveur.

- **Décision serveur** (`server/ai/policy.ts`) : le niveau (public, personnel, secret),
  la rétention zéro et les fournisseurs autorisés sont calculés côté serveur. Le client
  ne peut pas désactiver la protection pour un contenu sensible.
- **Fournisseurs** : OpenRouter (filtre `data_collection: deny` + `zdr: true`, sauf exception
  opérateur du 02/12/2026 : modèles `:free` sans filtre, contenu public seulement, entraînement accepté pour eux seuls), Gemini (rétention « payant seulement », utilisable en mode ZDR
  uniquement si `AI_PAID_PROVIDERS` le déclare), Groq, Mistral, Cloudflare (déclarés
  « collecte » tant que leur rétention n'est pas vérifiée : exclus en mode ZDR).
- **Refus** : un secret envoyé à un tiers gratuit ou dans une URL est refusé (HTTP 422, code
  `PRIVACY_REFUSED`), jamais transmis.
- **Quotas** : compteurs par utilisateur (uid vérifié) ou par IP, par fournisseur et par jour
  (fuseau Europe/Paris), alimentés par l'usage **réel** renvoyé par le fournisseur. Les en-têtes
  `Retry-After` et `x-ratelimit-remaining` sont respectés. Budget en euros par jour, uniquement
  sur les modèles au tarif connu. Sans Firestore, les compteurs sont en mémoire et l'API
  l'annonce (`quota.quotaSource: "memory"`).
- **Images** : `POST /api/ai/image` (Cloudflare FLUX, puis Pollinations en secours avec prompt
  masqué ; image vérifiée avant renvoi). **Vidéo** : `POST /api/ai/video` puis
  `GET /api/ai/video/:taskId` (fal Kling, asynchrone).
- **Diagnostic** : `GET /api/health/privacy` renvoie la configuration (booléens et noms, jamais
  de valeur de clé ni de contenu).

Détails, variables et limites connues : [`GUIDE_IA_PRIVACY.md`](GUIDE_IA_PRIVACY.md).

## 🐍 Moteur Vidéo & Animation Python

Le module Nova Motion permet la génération programmatique d'animations vidéo exportables en MP4 :

```bash
# Vérifier la présence des prérequis système
python3 --version
ffmpeg -version

# Installer les librairies graphiques requises
python3 -m pip install numpy pillow imageio imageio-ffmpeg
```

Endpoints dédiés :
- `GET /api/python/status` : Vérifie l'état d'intégrité de Python 3, FFmpeg, NumPy et Pillow.
- `POST /api/python/render-video` : Exécute le script d'animation et génère la vidéo MP4 + métadonnées ffprobe.
- `GET /api/python/video/:id` : Streaming de la vidéo avec support du Range-Seeking.
- `GET /api/python/video/:id/download` : Téléchargement direct du fichier MP4.

---

## 🌐 Déploiement

### Option 1 : Déploiement Hostinger (Automatisé ou Manuel)
1. **Automatisé via GitHub Actions** :
   - Renseignez les secrets dans les paramètres GitHub de votre dépôt (`HOSTINGER_SSH_HOST`, `HOSTINGER_SSH_USER`, `HOSTINGER_SSH_KEY`, etc.).
   - Chaque push sur la branche `main` déclenche le build et le déploiement rsync + PM2 reload.
2. **Manuel via script d'empaquetage** :
   ```bash
   node pack-hostinger.cjs
   ```
   Consultez le guide détaillé : [`GUIDE_HOSTINGER.md`](./GUIDE_HOSTINGER.md).

### Option 2 : Exécution sous Windows
- Double-cliquez sur `lancer-windows.bat` ou exécutez `lancer-windows.ps1`.
- Consultez le guide complet : [`GUIDE_WINDOWS.md`](./GUIDE_WINDOWS.md).

### Option 3 : Docker
```bash
docker compose up -d --build
```

---

## 🛡️ Sécurité & Zero Trust

### Vérification des droits administrateur (`server/middleware/auth.ts`)

La décision d'accès vit dans **un seul module**, utilisé par `server.ts` (il n'en
reporte plus de copie). Trois points d'entrée, par ordre de confiance :

| Chemin | Preuve exigée | Disponible |
|---|---|---|
| Clé d'application | `x-app-key` (ou `Authorization: Bearer`) comparé à `APP_API_KEY`, **temps constant** | Partout |
| Firebase ID Token (admin) | **Signature RS256 vérifiée** contre les certificats Google + `iss`/`aud`/`exp` + e-mail vérifié dans la liste blanche | Partout |
| Compte Google vérifié (BYOK) | Même vérification RS256, sans liste blanche : accès aux routes IA/média avec **ses seules clés** ; 403 `ADMIN_ONLY` sur les routes d'administration | Partout |
| Développement local | `NODE_ENV=development` ou `test` (sans `APP_API_KEY`) | Dev seulement |

Anti‑règressions verrouillées par 16 tests (`npm test` → `tests/serverAuth.test.ts`) :

- un JWT `{ alg: "none" }` maison avec un email d'admin **ne donne plus rien** ;
- la confusion d'algorithme (HS256 signé avec la clé publique) est refusée ;
- `kid` inconnu, token expiré, mauvaise audience, compte **anonyme** → refusés ;
- un token validement signé mais dont l'email est hors liste blanche → refusé ;
- un **échec réseau** sur le chargement des certificats est un refus, jamais un succès.

Côté client, `src/lib/serverIdentity.ts` (installé dans `main.tsx`) ajoute
automatiquement `x-id-token` — le Firebase ID Token courant, rafraîchi et mis en
cache 4 min — à **toutes** les requêtes `/api/*` de same-origin. Cet en-tête est
distinct de `Authorization`, que le cockpit réserve déjà au transport de la clé
API du fournisseur. Une requête hors session part sans en-tête : les routes
publiques (`/api/health`, webhooks, proxy d'images) restent inchangées.

### Le serveur ne peut plus exposer son propre code

Le bundle Node et sa source map sont construits dans **`build/`** et non plus dans
`dist/` (la racine statique servie au navigateur). Une source map `.map` contient
`sourcesContent`, c'est-à-dire **le code source intégral** : servie, elle relançait
la chaîne « lire le serveur → forger un jeton admin ». Trois garde-fous cumulés :

1. `npm run build:server` écrit `build/server.cjs` avec `--sourcemap=external` ;
2. `scripts/prune-server-artifacts.cjs` échoue si un artefact serveur traîne dans `dist/` ;
3. `createStaticShieldMiddleware()` répond **404** (et non 200) à `/server.cjs*`, à tout
   `*.map`, aux fichiers dot, à `package.json`, etc. — testé sur le build réel.

Le `.htaccess` applique la même liste de refus côté Apache, et `pack-hostinger.cjs`
n'embarque plus jamais de `.map`.

1. **Aucun secret exposé** : Les clés API transitent exclusivement via des routes proxy serveur sécurisées (`/api/*`).
2. **Fichiers sensibles exclus** : Le fichier `.gitignore` protège systématiquement les fichiers `.env*`, `cookies.txt`, sessions, bases de données et binaires locaux.
3. **Protection contre le spoofing & injections** : validation Zod des requêtes, en-têtes de sécurité (`server/security/headers.ts` : nosniff, anti-clickjacking, HSTS, `Cache-Control: no-store` sur `/api`), CORS fermé, limitation de débit par IP **et par compte**.
4. **Comptes hermétiques** : identité (`uid`) lue uniquement dans le jeton vérifié (jamais dans le body, la query ou un en-tête libre) ; coffre chiffré par compte ; clés jamais journalisées (`server/security/redact.ts`), jamais renvoyées dans les erreurs ; en production, aucune stack ni chemin serveur dans les réponses. Tests : `tests/hermeticAccounts.test.ts`, `tests/accountVaultIsolation.test.ts`, `tests/securityHardening.test.ts`.

---

## 📄 Licence

Ce projet est sous licence MIT. Consultez le fichier [LICENSE](LICENSE) pour plus d'informations.

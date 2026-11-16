# Navigateur interne (Chromium réel)

L'onglet **Navigateur Chromium** (`Alt + M`) et les outils `browser_*` de l'agent pilotent un
**vrai Chromium headless** exécuté par le serveur, via le protocole DevTools (CDP) sur `ws`.
Aucune dépendance npm supplémentaire n'est nécessaire : le client CDP est dans `server/browser/cdp.ts`
et utilise `ws`, déjà présent dans le projet.

## Ce que ça fait réellement

| Fonction | Détail |
|---|---|
| Navigation | `https://exemple.fr`, `exemple.fr`, `www.exemple.fr/page` ; le texte libre devient une recherche web. |
| Recherche | Page de résultats réelle (DuckDuckGo par défaut, configurable) dans Chromium. |
| Observation | Titre, adresse, texte visible (8 000 car.), éléments interactifs numérotés (`ref`) avec leur **boîte** (position/taille), position de défilement. La case « repères » dessine ces numéros **sur la capture** : un clic sur un numéro clique réellement dans la page. |
| Interactions | Clic (par `ref` ou par coordonnées sur la capture), saisie de texte, touche Entrée, listes `<select>`, défilement. |
| Onglets | Ouverture, sélection, fermeture (6 maximum). |
| Capture | Image réelle au format JPEG/PNG, téléchargeable, à la demande ou après chaque action. |
| Extraction | Liens (absolus, dédoublonnés), tableaux (en-têtes + lignes), formulaires (champs, sans jamais lire les valeurs), titres, texte. Export Markdown vers les notes et **CSV par tableau** (RFC 4180 + BOM UTF-8). |
| Formulaires | Description des champs (libellé, type, requis, déjà rempli, options), **brouillon multi-étapes** et remplissage assisté par nom ou libellé. Aucun champ mot de passe / paiement / fichier n'est jamais rempli. |
| Audit des envois | Journal borné (20 entrées) exposé dans l'état : libellé, décision (`confirmé`, `annulé`, `expiré`), résultat et action du formulaire — **aucune valeur saisie**. Le brouillon est effacé après une action engageante, et peut l'être à la demande (`DELETE …/draft`). |
| Envoi confirmé | Un clic sur un contrôle d'envoi, ou Entrée dans un formulaire, n'est **pas** exécuté : le serveur renvoie `409 SUBMIT_CONFIRMATION_REQUIRED` avec le récapitulatif ; l'utilisateur approuve ou annule (expiration 2 min, action rejouée une seule fois). |
| Missions | Boucle bornée `observation → décision → action → observation` (8 étapes par défaut, 15 max, 150 s), en SSE, avec **détection de boucle** (même action sans progrès → avertissement puis arrêt). |
| Reprise | Après un rechargement de page, la session active du compte est retrouvée automatiquement. |
| Confort | `Ctrl/Cmd + L` cible la barre d’adresse, clic direct sur la capture, onglets fermables, modèles de mission (résumer / comparer / support). |
| Outils agent | `browser_open`, `browser_search`, `browser_observe`, `browser_click`, `browser_type`, `browser_press`, `browser_scroll`, `browser_screenshot`, `browser_extract`, `browser_fill_form`. |

Sans moteur disponible, **rien n'est simulé** : `/api/browser/status` répond `available: false`
avec la cause, l'interface affiche la procédure d'installation, et le **Lecteur de page** (HTTP simple,
sans JavaScript) reste utilisable.

## Mise en service

### 1. Développement local (le plus simple)

Chrome ou Chromium est en général déjà installé : rien à faire, le serveur le détecte.

```bash
npm run dev
# puis http://localhost:3000 → Alt + M → « Démarrer le navigateur »
```

### 2. Serveur Linux (Hostinger, VPS)

```bash
sudo apt-get update && sudo apt-get install -y chromium
# Debian : le paquet peut s'appeler chromium ; Alpine : apk add chromium
```

Le serveur cherche, dans l'ordre :

1. `BROWSER_CHROMIUM_PATH`, `CHROMIUM_PATH`, `CHROME_PATH`, `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`, `PUPPETEER_EXECUTABLE_PATH` ;
2. les binaires connus du `PATH` (`chromium`, `google-chrome`, `microsoft-edge`, `brave-browser`…) ;
3. les emplacements standards (`/usr/bin`, `/snap/bin`, `/opt/google/chrome`, macOS, Windows).

### 3. Docker

L'image reste légère par défaut. Pour embarquer Chromium :

```bash
docker build --build-arg INSTALL_CHROMIUM=1 -t nexus .
docker run -p 3000:3000 nexus
```

### 4. Chromium distant (`BROWSER_CDP_URL`)

Utile si le serveur n'a pas de Chromium mais que tu en as un ailleurs (ton PC, un side-car, Browserless) :

```bash
# Sur le poste qui héberge Chrome (Windows)
"C:\Program Files\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222 --user-data-dir=C:\chrome-profile-nexus
```

```bash
# Côté serveur Nexus
BROWSER_CDP_URL=http://192.168.1.20:9222
```

Le point de pilotage est résolu via `/json/version` puis la connexion passe en WebSocket.
Un navigateur distant n'est **jamais** arrêté par le serveur.

## Variables d'environnement

| Variable | Défaut | Rôle |
|---|---|---|
| `BROWSER_CHROMIUM_PATH` | détection auto | Chemin exact du binaire. |
| `BROWSER_CDP_URL` | — | Navigateur distant (`http(s)://` ou `ws(s)://`). |
| `BROWSER_MAX_SESSIONS` | `3` | Sessions simultanées sur le serveur. |
| `BROWSER_MAX_SESSIONS_PER_USER` | `1` | Sessions par compte (1 profil isolé par compte). |
| `BROWSER_IDLE_TIMEOUT_MS` | `300000` | Fermeture automatique après inactivité (min. 30 s). |
| `BROWSER_SEARCH_ENGINE` | `duckduckgo` | `duckduckgo`, `bing`, `google` ou `startpage`. |

## API

Toutes les routes sont derrière la barrière `/api/*` existante (jeton Firebase vérifié ; en développement,
accès local ouvert). L'identité vient uniquement du jeton, jamais du corps de la requête.

| Méthode | Route | Description |
|---|---|---|
| `GET` | `/api/browser/status` | Disponibilité, moteur, plafonds, moteur de recherche. |
| `POST` | `/api/browser/sessions` | Démarre (ou réutilise) la session du compte. |
| `GET` | `/api/browser/sessions` | Sessions actives du compte (reprise après rechargement). |
| `GET` | `/api/browser/sessions/:id` | État : instantané + capture + onglets (`?shot=0` pour l'omettre). |
| `POST` | `/api/browser/sessions/:id/navigate` | `{ address }` → site ou recherche. |
| `POST` | `/api/browser/sessions/:id/act` | `{ action }` : `click`, `type`, `press`, `select`, `scroll`, `wait`, `back`, `forward`, `reload`, `tab_new`, `tab_select`, `tab_close`. |
| `POST` | `/api/browser/sessions/:id/extract` | `{ kind: text\|links\|tables\|forms\|headings, limit? }` → extraction JSON. |
| `GET` | `/api/browser/sessions/:id/forms` | Formulaires de la page : champs, options, contrôles d'envoi, brouillon, confirmation en attente. |
| `POST` | `/api/browser/sessions/:id/fill` | `{ values: { "champ": "valeur" }, formIndex?, dryRun? }` → plan appliqué. **N'envoie jamais** le formulaire. |
| `DELETE` | `/api/browser/sessions/:id/draft` | Efface le brouillon de formulaire conservé en mémoire. |
| `GET` | `/api/browser/sessions/:id/submit-confirmation` | Envoi en attente de confirmation (`pending` ou `null`). |
| `POST` | `/api/browser/sessions/:id/submit-confirmation` | `{ decision: approve\|cancel, id }` → exécute l'action (une seule fois) ou l'abandonne. |
| `POST` | `/api/browser/sessions/:id/task` | `{ goal, maxSteps? }` → flux SSE `started`, `step`, `observation`, `final`. |
| `DELETE` | `/api/browser/sessions/:id` | Ferme la session. |

Codes d'erreur notables : `401` (non connecté), `403` (adresse interne), `409 SUBMIT_CONFIRMATION_REQUIRED`
(envoi à confirmer), `409 TASK_ACTIVE`, `400 BAD_ACTION`/`BAD_VALUES`/`BAD_DECISION`/`BAD_CONFIRMATION`,
`429 TOO_MANY_ACTIONS`/`TASK_QUOTA`, `503 BROWSER_UNAVAILABLE` (aucun moteur), `404 NOT_FOUND` (session d'un autre compte).

## Sécurité — ce qui est appliqué

- **Profil jetable par compte** : `--user-data-dir` temporaire, supprimé à la fermeture. Aucun cookie,
  mot de passe ou session du navigateur personnel de l'utilisateur n'est lu.
- **SSRF à chaque requête** : interception CDP (`Fetch.requestPaused`). Adresses internes, IP privées,
  métadonnées cloud (`169.254.169.254`, `metadata.google.internal`…), `file:`, `ftp:`, `chrome:` refusés.
  Un nom de domaine est résolu (cache 5 min) et bloqué s'il pointe vers une adresse non publique.
- **Envoi sous contrôle humain** : remplir un champ n'envoie rien. Toute action qui soumettrait un formulaire
  (bouton d'envoi, Entrée, bouton « Suivant ») est interceptée côté serveur : elle devient une demande de
  confirmation (`PendingSubmit`, expiration 120 s, action rejouée une seule fois). Les missions autonomes et
  les outils `browser_*` de l'agent, eux, agissent selon le plan demandé par l'utilisateur et sont tracés.
  Les champs mot de passe, paiement (`cc-*`, CVV, IBAN, OTP) et fichier ne sont **jamais** remplis : la
  structure seule est décrite (libellé, type, `filled`, longueur), jamais la valeur.
- **Pas d'identifiants** : la mission autonome reçoit l'interdiction explicite de saisir un identifiant,
  un mot de passe, un numéro de carte ou un code de sécurité, et de valider un paiement ou une installation.
- **Téléchargements refusés**, dialogues `confirm`/`prompt` refusés, `alert` accepté pour ne pas bloquer la page.
- **Aucun secret dans l'observation** : la valeur d'un champ protégé (mot de passe, fichier, `cc-*`, CVV, IBAN, OTP)
  n'apparaît ni comme valeur ni comme libellé de repli dans l'instantané ; une saisie ordinaire reste observable
  pour que l'agent comprenne où il en est.
- **Isolation mémoire/CPU** : sessions plafonnées, fermeture après inactivité, 60 actions/minute/session,
  12 missions/heure/compte, capture et observation bornées, extraction bornée (liens/tables/champs) et
  **aucune valeur de champ** (mot de passe, carte, saisie) n'est jamais extraite.
- **Outils agent conditionnels** : les outils `browser_*` n'entrent dans le registre du modèle que si un
  moteur est branché. Sans moteur, le modèle ne peut pas les appeler.

## Dépannage

| Symptôme | Cause probable / solution |
|---|---|
| « Moteur absent » | Aucun binaire détecté : installer Chromium ou renseigner `BROWSER_CHROMIUM_PATH` / `BROWSER_CDP_URL`. |
| `503` avec « s’est arrêté au démarrage » | Souvent un conteneur sans espace partagé ou sans sandbox. Vérifier `/dev/shm` (`--disable-dev-shm-usage` est déjà passé) ; ajouter `--no-sandbox` via `BROWSER_CHROMIUM_NO_SANDBOX=1`. |
| Capture noire / vide | Chromium headless exige parfois des polices : `apk add ttf-freefont` (Alpine) ou `apt-get install fonts-liberation` (Debian). |
| Page qui tourne sans fin | Certains captchas détectent l'automatisation. La mission le signale dans sa conclusion. |
| « Page rechargée pendant l’action » | La page a navigué au milieu d'un clic : le serveur attend le chargement et rejoue **une seule fois** l'action (erreur transitoire uniquement, jamais une erreur réelle). |
| `429 TOO_MANY_ACTIONS` | Plus de 60 actions en une minute sur la session : patienter. |
| Session perdue | Fermée après inactivité (`BROWSER_IDLE_TIMEOUT_MS`) : cliquer « Démarrer le navigateur ». |

## Limites assumées

- Pas d'upload de fichier ni de téléchargement (les champs fichier sont signalés mais jamais touchés).
- Pas de saisie de mot de passe, de coordonnées bancaires ni de code à usage unique, même avec confirmation.
- Pas d'accès aux pages exigeant une connexion (aucun compte n'est utilisé).
- Les captchas anti-robots ne sont pas contournés.
- Une seule page « active » par session pour l'observation (les autres onglets restent accessibles).
- Le rendu de la capture reflète le viewport 1280×900, pas un écran complet de très grande taille.

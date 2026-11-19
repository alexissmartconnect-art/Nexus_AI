# 🗄️ Dossier Renseignement — Unité de renseignement du Studio

Onglet **Dossier Renseignement** (`dossier_renseignement`, `Alt + J`) : génère instantanément
la fiche d'investigation **biométrique**, **analytique** et le **script voix-off holographique**
d'une personnalité historique ou contemporaine.

## Les 6 cartes

| # | Carte | Contenu |
|---|-------|---------|
| 1 & 2 | **Supérieure** | Biométrie vérifiée (taille, poids officiel/estimé, posture, corpulence, signes distinctifs, contexte de mensuration) + profil psychologique/philosophique dominant avec **traduction concrète dans les actes** |
| 3 | **Latérale gauche** | **4 compétences clés /100** — jauges avec impact concret |
| 4 | **Latérale droite** | **3 forces** max · **3 failles** max · accomplissements à **impact mesurable** (métrique + année) |
| 5 | **Inférieure** | Cloisonnement juridique strict : `[PROUVÉ / CONDAMNÉ]` · `[EN COURS]` · `[NON PROUVÉ / FORTE SUSPICION]` (**au conditionnel**) |
| 6 | **Script voix off 50 s** | **115–130 mots** (compteur intégré, cible affichée), calé sur la rotation `FACE → PROFIL → ARRIÈRE → DESSUS` (0 / 12,5 / 25 / 37,5 / 50 s), lecteur audio + **copie en 1 clic** |

## Portrait biométrique IA

Généré automatiquement après le dossier via le slot **image** (défaut : chaîne gratuite du
serveur ; option « 🍌 Nano Banana / Gemini image », Agnes Image, Krea, MiniMax). Le portrait est
présenté dans un cadre HUD (grille de scan holographique + ligne de balayage animée) avec un
**simulateur de rotation 3D** (`FACE · PROFIL · ARRIÈRE · DESSUS`, rotation auto possible).
Le prompt demande un **hologramme biométrique plein pied** (cyan translucide, scanlines, règle de
mensuration sans chiffres) entouré de **cartes HUD flottantes STRICTEMENT VIERGES** (zéro texte /
zéro chiffre / zéro symbole — les textes sont incrustés au montage ou dans la planche d'export).
> ⚠️ Reconstruction artistique IA — jamais une photographie d'identité réelle.

## Exports professionnels

| Export | Détail |
|--------|--------|
| **PNG 1200×1600** | Planche infographique haute définition (html2canvas). Chaîne de robustesse : clone hors écran (jamais le DOM visible), sonde CORS des images distantes (remplacées par des initiales si non lisibles — le toast l'indique), fond aplati en repli si le `radial-gradient` échoue, erreur réelle remontée sinon |
| **PDF** | Boîte de dialogue système → « Enregistrer au format PDF » (mise en page A4 dédiée `@media print`) |
| **Markdown (.md)** | Fiche complète structurée (6 cartes + script + déroulé) |
| **JSON** | Objet structuré complet (intégrable) |
| **Copier la fiche** | Texte brut complet (sans Markdown) collable dans un post, un brief ou un chat |
| **Prompts Flow (.txt)** | Prompts externes prêts à coller : Google Flow T2V / I2V, cartes HUD vierges, table d'incrustation par angle, « Extend » clip par clip, Midjourney / Flux / Ideogram / Kling / Runway / MiniMax |

Le champ **prompt vidéo** est pré-rempli avec la spec « hologramme + cartes vierges »
(`buildVideoScenePrompt`) — cartes volontairement vides, zéro texte généré par le modèle vidéo,
les textes de la fiche sont posés au montage (CapCut / After Effects), exactement comme dans la
spec d'origine du format TikTok 50 s.

## Vidéo sociale (TikTok / Reels / FB)

Onglet dédié : **9:16** vertical (TikTok, Reels, Shorts) ou **16:9** paysage (Facebook,
LinkedIn, YouTube), **4–6 s**, **720P**.

### Image de référence personnalisée (image-to-vidéo)

Optionnel, dans l'onglet vidéo : déposez **votre visuel** (PNG / JPEG / WebP, 8 Mo max —
redimensionné côté navigateur à **1024 px**, JPEG q=0.85) et utilisez-le comme frame de base
plutôt que le portrait IA. Un sélecteur « Portrait IA / Mon image » apparaît quand les deux
existent ; aucun repli silencieux (une préférence impossible est signalée, jamais ignorée).

- Envoyée **uniquement au moment de la génération** (`POST /api/media/reference-image`).
- Conservée **en mémoire serveur 15 minutes max**, servie par un jeton aléatoire à forte entropie
  (modèle de capacité identique au proxy d'images signé) : rien sur disque, jamais persistée
  dans la bibliothèque ni le localStorage.
- Utilisée uniquement par **Agnes Video** (mode `reference`). MiniMax et OpenRouter ne supportent
  pas l'image de référence — l'UI l'indique et génère en mode texte.
- **Vous êtes responsable des droits** sur l'image déposée (photo de la personnalité, visuel
  propriétaire…). Le portrait généré par Nexus, lui, reste une synthèse artistique IA.

### Durée automatique selon la densité (4–6 s, opt-in)

Option cochable dans l'onglet vidéo (« **Durée auto** ») : ajuste automatiquement la durée du clip
entre **4 s et 6 s** selon la densité réelle de la fiche (aucun faux calcul opaque) :

- **Base : 4 s** (5 s si aucune fiche n'est encore chargée) ;
- **+1 s** si la fiche compte **5 accomplissements ou plus** ;
- **+1 s** si le **script voix off dépasse 124 mots** ;
- **+1 s** si le **cloisonnement juridique totalise 3 entrées ou plus** ;
- résultat plafonné dans **[4 s, 6 s]** et affiché en direct (`→ Xs`) avant le lancement (pris en
  compte dans le devis de confirmation des moteurs payants). Désactivée par défaut : les boutons
  manuels 4 / 5 / 6 s gardent la main tant que l'option n'est pas cochée.

### Mode Télémétrie HUD (anti-filtre de contenu, opt-in)

Certains moteurs vidéo refusent un prompt associant une personne réelle à des termes sensibles ou
juridiques (`condamné`, `procès`, `fraude`…). Le **Mode Télémétrie HUD**
(`src/lib/dossier/sanitize.ts`) remplace le prompt nominatif par une **silhouette filaire
biométrique abstraite** (aucun nom, aucun trait reconnaissable, aucune allégation, cartes HUD
vierges, rotation 360° continue) :

- **Toujours signalé** dans l'interface (encadré ambre, aperçu en lecture seule du prompt exact
  envoyé au fournisseur).
- **Nouvel essai automatique unique — gratuit Flash uniquement** : si le modèle gratuit
  `agnes-video-2.5-flash` renvoie un refus explicite de politique de contenu (détecteur
  conservateur : jamais déclenché sur un quota, un timeout, une erreur réseau ou d'authentification),
  un **unique** nouvel essai est lancé automatiquement en Télémétrie HUD avec notification toast.
- **Zéro surcoût ou rétrogradation silencieuse sur les moteurs payants** (`agnes-video-2.5`,
  MiniMax, OpenRouter) : en cas de refus de modération, l'erreur réelle est affichée accompagnée
  d'un conseil invitant à activer manuellement le Mode Télémétrie HUD.


### Modèles vidéo compatibles (catalogue serveur, rafraîchi depuis `/api/cost/models?kind=video`)

| Modèle | Fournisseur | Coût | Appel réel |
|--------|-------------|------|------------|
| `agnes-video-2.5-flash` (défaut) | Agnes | **Gratuit** | `POST /api/media/generate-video` → polling `/api/media/agnes-video/status` |
| `agnes-video-2.5` | Agnes | Payant (≈ 0,025 $/s 720P) | idem + jeton de confirmation + plafond |
| `video-01` | MiniMax (Hailuo) | Payant (≈ 0,5 $ / 6 s) | `POST /api/media/generate-video` (engine `minimax-video`) |
| Grok Imagine Video 1.5 Lite · HeyGen Video… | OpenRouter | Payant (selon catalogue, ≈ centimes/s) | `POST /api/media/openrouter-video` → polling `/api/media/openrouter-video/status` → contenu via le proxy `/api/media/openrouter-video/content` (votre clé, jamais d'URL brute) |

La clé est détectée automatiquement : session locale (hydratée depuis le Coffre à la connexion)
**puis coffre du compte côté serveur** (fallback ajouté sur `/api/media/generate-video`,
`/api/media/agnes-video/status`, `/api/videos/create-task`, `/api/videos/status` et
`/api/minimax/video/*`, `/api/minimax/generate|status`, `/api/krea/*`, `/api/stream/*`) —
aucune copie manuelle de clé requise.
Le prompt est pré-rempli depuis la fiche ; l'option « Animer le portrait » passe le portrait en
**image de référence** du hologramme (Agnes / MiniMax ; OpenRouter : texte → vidéo uniquement).
Lecteur intégré + bouton **Télécharger MP4** (pour OpenRouter : blob récupéré via `fetch`,
jamais via `<video src>` direct — la requête média n'emporterait pas le jeton d'identité).
**Aucun modèle payant n'est lancé sans devis + confirmation explicite** (`askCostConfirmation` →
alerte Annuler / Continuer, jeton à usage unique, plafonds journée/génération).
> ℹ️ Le serveur plafonne la durée à **4 s minimum** (un clip 3 s est impossible côté API).
> Le modèle `agnes-video-2.5-flash` (gratuit) est le défaut. « Omni 1.2 Flash » n'existe pas dans
> les catalogues connectés ; le slot vidéo Agnes accepte un identifiant personnalisé si votre
> compte en expose un.

## Personnages réels, fictifs et personas d'exemple

- Le dossier porte un champ **`entityType`** (`real` | `fictional`), demandé au modèle,
  normalisé par le serveur de génération. Un personnage de fiction (ex : Sherlock Holmes) a
  un cloisonnement juridique **vidé d'office**, des biométries marquées « estimé », et un badge
  violet **PERSONNAGE DE FICTION** (vue + planche PNG + exports Markdown/texte).
- La bibliothèque est **semée une seule fois** avec trois fiches d'exemple pré-validées,
  badgées **EXEMPLE** : **Alan Turing**, **Marie Curie** (réels) et **Sherlock Holmes** (fictif).
  Supprimables ; elles ne reviennent pas. Aucune biométrie officielle n'est inventée (valeurs
  inconnues = « — » / « estimé »).

## Bibliothèque de personnages

Sauvegarde **automatique et locale** (localStorage, 60 entrées max) de chaque dossier généré :
portrait, titre, date d'analyse et **nombre de clips vidéo générés**. Reconsultation en 1 clic,
suppression unitaire ou totale. Rien n'est envoyé au serveur.

## Onglet « Duel » (comparaison côte à côte, sans vainqueur)

Met en parallèle **deux personnalités** (réelles ou fictives) pour produire une comparaison
documentaire structurée (`src/lib/dossier/duel.ts`) :

- **Sélection rapide ou génération parallèle** : autocomplétion depuis la bibliothèque locale ou
  génération simultanée des deux fiches via `Promise.allSettled`, sauvegardées automatiquement dans
  la bibliothèque ;
- **Cartes comparatives côte à côte** : identité, profil dominant et courant philosophique,
  compétences `/100` et moyenne, forces/failles, décompte du cloisonnement juridique et
  accomplissements datés ;
- **Script voix off alterné ≈ 50 s** (**115–130 mots**, compteur affiché) généré par le slot texte,
  avec lecteur voix off intégré (TTS serveur ou synthèse vocale navigateur) ;
- **Clause éthique stricte** : **aucun gagnant désigné**, aucun classement final — l'outil expose
  les faits et applique le conditionnel au non-prouvé des deux côtés ;
- **Exports dédiés** : Markdown (`.md`), JSON complet (`.json`) et texte brut prêt à coller.

## Onglet « Lancement » (playbook éditorial 100 % local)

Tableau de bord éditorial multi-plateformes (`TikTok`, `Reels`, `Shorts`, `Facebook` —
`src/lib/dossier/launchPlan.ts`) persisté dans `localStorage` (`nexus.dossier.launch.v1`) :

- **100 % local — aucune donnée envoyée aux plateformes** : aucun compte social n'est connecté ni
  interrogé ; tout reste sur votre navigateur ;
- **Calendrier éditorial automatique** : **1 vidéo par jour** à l'heure choisie à partir de la date
  de départ, jusqu'à **25 sujets** (pré-rempli avec 10 sujets d'amorçage modifiables), cycle de
  statuts en 1 clic (`À générer` → `Fiche prête` → `Vidéo prête` → `Programmée` → `Publiée`) et
  bouton direct pour lancer la fiche correspondante ;
- **Suggestions de hashtags** par plateforme et thématique détectée (copiables en 1 clic) ;
- **Suivi manuel des performances** sur les vidéos marquées `Publiée` (vues, % de rétention
  moyenne, commentaires) → calcul des moyennes et **diagnostic éditorial de rétention** (`< 40 %`,
  `40–59 %`, `≥ 60 %`) accompagné des 10 règles de batching et diffusion du playbook ;
- **Exports** : copie du calendrier dans le presse-papiers et export Markdown complet (`.md`).

## Emplacements API (onglet Configuration)

Chaque besoin passe par un **slot explicite** — provider + modèle, persistant en local :

| Slot | Capacité | Endpoint | Défaut |
|------|----------|----------|--------|
| A | Texte / analyse | orchestrateur (`executeOrchestratedChat`) | Auto → `agnes/agnes-3.0-flash` |
| B | Image / portrait | `POST /api/media/generate-image` | Auto (chaîne gratuite) |
| C | Vidéo sociale | `POST /api/media/generate-video` (+ polling) · `POST /api/media/openrouter-video` (+ polling) | `agnes-video-2.5-flash` · 720P |
| D | Voix off TTS | `POST /api/gemini/tts` (PCM 24 kHz) → repli `speechSynthesis` | `Zephyr` · `fr-FR` |
| E | Exports PNG / PDF / MD / JSON | locaux (aucun modèle) | — |

### Modèles image compatibles (par moteur)

| Moteur | Modèles proposés | Coût |
|--------|------------------|------|
| **Auto** (défaut) | Chaîne serveur : Agnes 2.0 → Agnes 2.1 → Cloudflare FLUX.1 schnell → Gemini image ; OpenRouter en payant en dernier si vos plafonds l'autorisent | **Gratuit** d'abord |
| **🍌 Nano Banana** | `gemini-3.1-flash-lite-image` | Quota Gemini |
| **Agnes** | `agnes-image-2.0-flash` (défaut) · `agnes-image-2.1-flash` (HD) | Gratuit |
| **Krea** | `krea-1` · `flux-schnell` · `flux-dev` | Payant (clé Krea) |
| **MiniMax** | `image-01` (seul modèle MiniMax) | Payant (clé MiniMax) |

À changer de moteur, le slot bascule automatiquement sur le premier modèle compatible du moteur.
Saisie libre possible (option « personnalisé ») pour un identifiant que votre compte exposerait.

Chaque slot de modèle dispose d'un bouton de **test réel** (micro-appel texte, 1 image de test,
1 lecture voix) ou d'une **vérification de clé** sans facturation (vidéo). Les statuts affichés
(`Clé dans le Coffre` / `Chaîne gratuite` / `Clé absente`) sont calculés depuis le
**Coffre de clés**, jamais d'une clé en dur. La recherche web (fact-check temps réel) est un
option du slot texte.

## Protocole d'objectivité absolue

Appliqué par la consigne système (`src/lib/dossier/constants.ts`) :

- **Cloisonnement juridique strict** — seules les décisions définitives / aveux publics / faits
  matériels vont dans `[PROUVÉ]` ; les affaires pendantes dans `[EN COURS]` ; tout le reste, au
  conditionnel, dans `[NON PROUVÉ]` ;
- biométrie **marquée « estimé »** quand elle n'est pas officielle ;
- profil psychologique **ancré dans des actes datés**, jamais des étiquettes vides ;
- 4 compétences, 3 forces, 3 failles : **exactement**, parsing clampé côté client
  (`src/lib/dossier/generate.ts`) — l'UI ne casse jamais sur une réponse malformée ;
- **présomption d'innocence** rappelée pour toute personne vivante poursuivie.

## Limites connues

- Dossier et portrait nécessitent une IA accessible (Coffre ou chaîne gratuite du serveur) ;
  hors ligne, l'outil affiche l'erreur réelle — jamais de dossier fictif.
- Le compteur `clips` est conservé par personnage dans la bibliothèque locale.
- Les URLs de portraits signées peuvent expirer : la bibliothèque tolère leur absence (avatar initiales).
- `Alt + J` lance l'outil ; `Alt + O` ouvre le hub complet (17 outils).

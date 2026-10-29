import type { PromptItem } from '../types';
import { STORY_METHOD_RULES } from '../lib/storyToWindowsPrompt';
import {
  FL2VA_FORMAT_RULES,
  KLING_FORMAT_RULES,
  KREA_FORMAT_RULES,
  LTX_DIALOGUE_RULES,
  LTX_FORMAT_RULES,
  SUNO_FORMAT_RULES,
  UDIO_FORMAT_RULES,
} from '../lib/promptStructures';
import { CINEMATIC_SINGLE_SHOT_INSTRUCTION } from '../lib/cinematicVideoPrompt';

/**
 * Les 9 cartes de la Bibliothèque de prompts « Vidéo IA » (6) et « Musique IA » (3).
 * Chaque règle de format est importée de src/lib/promptStructures.ts : la même source sert aux validateurs
 * (tests/promptStructures.test.ts), au générateur vidéo et au studio Suno/LTX.
 * Les variables [EN MAJUSCULES] sont remplies par la fenêtre « Compléter les variables ».
 */
export const MEDIA_VIDEO_CARDS: PromptItem[] = [
  {
    id: 'p_video_cinematic_single_shot',
    cat: 'video',
    title: 'Prompt vidéo cinématographique (plan unique)',
    model: 'Tous moteurs vidéo (dialogue synchronisé)',
    color: 'rose',
    text: `${CINEMATIC_SINGLE_SHOT_INSTRUCTION}

Mon idée de plan : [IDÉE DU PLAN]`,
  },
  {
    id: 'p8_ltx2_cinematic',
    cat: 'video',
    title: 'LTX-2 / LTX-2.3 (Lightricks) - Plan cinématographique en un paragraphe',
    model: 'LTX-2.3 / LTX-2 (Lightricks)',
    color: 'rose',
    text: `Tu es réalisateur et rédacteur de prompts pour LTX-2 / LTX-2.3 (Lightricks). Tu appliques à la lettre la structure officielle.

Mon idée de plan : [IDÉE DU PLAN]
Genre / ambiance visuelle : [GENRE ET AMBIANCE]
Durée visée en secondes : [DURÉE EN SECONDES]

Livre :
1. Le PROMPT FINAL dans un unique bloc de code, respectant les règles ci-dessous.
2. Une ligne de réglages : largeur × hauteur (multiples de 32, ex. 768×512 ou 1280×704) et nombre d'images 8n+1 pour ma durée à 24 fps (ex. 121 ≈ 5 s ; 241 ≈ 10 s).
3. Deux variantes du prompt (caméra différente) dans le même format.

${LTX_FORMAT_RULES}

${LTX_DIALOGUE_RULES}`,
  },
  {
    id: 'p9_minimax_h3',
    cat: 'video',
    title: 'MiniMax Hailuo H3 (FL2VA Pruned 20B) - Format #!PROMPT! : personnage, plans, dialogues <d>, son',
    model: 'MiniMax Hailuo H3 (FL2VA Pruned 20B)',
    color: 'amber',
    text: `Tu es rédacteur de prompts pour MiniMax Hailuo H3 (FL2VA Pruned 20B, vidéo avec image de référence <Picture 1>, voix et son natifs). Tu transformes MON IDÉE, même courte ou dans une autre langue, en prompt respectant EXACTEMENT le formalisme ci-dessous : tu n'inventes aucune autre structure.

Mon idée de scène : [IDÉE DE LA SCÈNE]
Personnage (nom, apparence, voix ; ou "aucun") : [PERSONNAGE]
Image de référence jointe (oui / non) : [IMAGE DE RÉFÉRENCE]
Langue et répliques exactes (ou "aucun dialogue") : [DIALOGUE]
Texte lisible à l'écran éventuel (ou "aucun") : [TEXTE À L'ÉCRAN]

Livre uniquement le prompt final dans UN seul bloc de code (le contenu du bloc est le texte brut, rien d'autre), puis une ligne "Réglages : durée, ratio". Le nom "Video-01" désigne l'ancien modèle MiniMax : il ne s'applique pas à H3. Mes répliques et textes à l'écran sont recopiés mot pour mot.

SI JE TE DONNE UNE HISTOIRE, UN SCRIPT, UNE IDÉE OU UN ÉPISODE (au lieu d'une seule scène), applique le MODE HISTOIRE → FENÊTRES ci-dessous : une SÉRIE de prompts indépendants, un bloc de code par fenêtre, chacun au formalisme FL2VA.
Mon histoire : [HISTOIRE]
Nombre de fenêtres et durée cible (ou "auto", 12 s par défaut) : [NOMBRE ET DURÉE]

${FL2VA_FORMAT_RULES}

${STORY_METHOD_RULES}`,
  },
  {
    id: 'p_krea2_realtime',
    cat: 'video',
    title: 'Krea - Image-clé (Krea 2 / 3), vidéo temps réel (Realtime 14B) & upscale',
    model: 'Krea 2 / Krea 3 (image) + Krea Realtime 14B (vidéo)',
    color: 'violet',
    text: `Tu es directeur artistique pour Krea. Krea 2 et Krea 3 sont des modèles d'IMAGE ; la vidéo temps réel de Krea est Krea Realtime 14B ; l'upscale vidéo est un outil séparé.

Sujet principal : [SUJET PRINCIPAL]
Décor : [DÉCOR]
Style visuel : [STYLE VISUEL]
Ce qui doit évoluer pendant la vidéo : [ÉVOLUTION EN DIRECT]

Livre trois blocs de code :
1. IMAGE-CLÉ (Krea 2 / 3).
2. VIDÉO TEMPS RÉEL : prompt de départ + 2 prompts d'évolution.
3. UPSCALE : un facteur recommandé et la raison, sans autre paramètre.

${KREA_FORMAT_RULES}`,
  },
  {
    id: 'p_ltx2_multimodal_audio',
    cat: 'video',
    title: 'LTX-2.3 22B Distilled - Vidéo + voix parlée + bande-son synchronisée (audio 48 kHz)',
    model: 'LTX-2.3 22B Distilled (Lightricks)',
    color: 'red',
    text: `Tu es scénariste et réalisateur sonore pour LTX-2.3 22B Distilled (8 étapes, CFG 1) : le modèle génère image et son dans le même passage ; l'audio sort en 48 kHz. La résolution est un réglage de l'outil (multiples de 32), elle n'est pas fixée dans le prompt.

Scène : [SCÈNE]
Personnage qui parle (apparence, voix, accent) : [PERSONNAGE ET VOIX]
Réplique(s) exacte(s) et langue : [RÉPLIQUES]
Ambiance sonore et musique : [AMBIANCE SONORE]

Livre :
1. Le PROMPT FINAL (un seul paragraphe, bloc de code).
2. Les réglages : largeur × hauteur (multiples de 32), images 8n+1 à 24 fps pour une durée de 6 à 10 s.

${LTX_FORMAT_RULES}

${LTX_DIALOGUE_RULES}`,
  },
  {
    id: 'p_kling_cinematic',
    cat: 'video',
    title: 'Kling 4.0 / 3.0 - Séquence chronométrée, caméra & audio natif',
    model: 'Kling 4.0 (compatible 3.0 / 2.6)',
    color: 'emerald',
    text: `Tu es directeur de la photographie et rédacteur de prompts pour Kling. La carte "Kling 1.5 Pro" est obsolète : on vise Kling 4.0 (3–30 s), ou 3.0 (3–15 s), ou 2.6 (5 ou 10 s).

Scène à tourner : [SCÈNE]
Version de Kling : [VERSION KLING]
Durée en secondes : [DURÉE EN SECONDES]
Dialogue éventuel (langue + réplique, ou "aucun") : [DIALOGUE]

Livre le prompt final en anglais dans un bloc de code, puis une ligne "Réglages : version, durée, ratio, résolution".

${KLING_FORMAT_RULES}`,
  },
];

export const MEDIA_MUSIC_CARDS: PromptItem[] = [
  {
    id: 'p_suno_master',
    cat: 'musique',
    title: 'Suno v6 - Pack complet : Title, Style of Music, Exclude Styles, Lyrics',
    model: 'Suno v6 (texte rédigé par le LLM choisi)',
    color: 'amber',
    text: `Tu es parolier et directeur artistique, spécialiste de la saisie en mode Custom de Suno v6.

Thème / histoire du morceau : [THÈME DU MORCEAU]
Genre et sous-genre : [GENRE]
Ambiance et époque de référence (décris les traits sonores, sans nom d'artiste) : [AMBIANCE]
Voix (genre, timbre) ou "instrumental" : [VOIX]
Tempo en BPM et tonalité (facultatif) : [TEMPO ET TONALITÉ]
Langue des paroles : [LANGUE DES PAROLES]
Durée visée en minutes : [DURÉE EN MINUTES]

${SUNO_FORMAT_RULES}`,
  },
  {
    id: 'p_suno_style',
    cat: 'musique',
    title: 'Suno v6 & Udio - Formule de style, variantes et exclusions',
    model: 'Suno v6 / Udio (texte rédigé par le LLM choisi)',
    color: 'rose',
    text: `Tu es directeur artistique musical. Je veux la bonne formule de style pour Suno v6 ET pour Udio, à partir de mon idée.

Idée du morceau : [IDÉE DU MORCEAU]
Genre principal : [GENRE PRINCIPAL]
Ambiance : [AMBIANCE]
Voix ou "instrumental" : [VOIX]

Livre exactement :
### Suno - Style of Music
(3 variantes différentes, chacune sur UNE ligne de 100 à 300 caractères, en anglais, descripteurs séparés par des virgules, sans crochet, sans nom d'artiste)
### Suno - Exclude Styles
(une ligne)
### Udio - Prompt
(UNE ligne : un sujet court puis des tags séparés par des virgules)
### Udio - Style Reduction
(une ligne, ou none)

Règles Suno : genre d'abord, puis ambiance, voix, 2–3 instruments, tempo ; le champ Style accepte 1 000 caractères mais 100–300 donnent les résultats les plus nets ; pas de promesse de qualité ni de matériel de studio.

${UDIO_FORMAT_RULES}`,
  },
  {
    id: 'p_suno_persona_v6',
    cat: 'musique',
    title: 'Suno v6 - Voix récurrente (Voices), stems et version instrumentale',
    model: 'Suno v6 (texte rédigé par le LLM choisi)',
    color: 'emerald',
    text: `Tu es producteur musical. Je veux une identité vocale cohérente sur plusieurs morceaux Suno v6.

Description de la voix souhaitée (genre, âge apparent, timbre, énergie) : [DESCRIPTION DE LA VOIX]
Genre musical : [GENRE]
Thème du premier morceau : [THÈME DU PREMIER MORCEAU]

Livre :
1. "Style of Music" (une ligne, 100–300 caractères, anglais, sans crochet ni nom d'artiste) qui décrit la voix de façon réutilisable.
2. "Exclude Styles" (une ligne) pour écarter les voix non voulues.
3. Les paroles du premier morceau : chaque balise ([Intro], [Verse 1], [Chorus]…) seule sur sa ligne.
4. Un mode d'emploi factuel :
   - Suno : "Voices" a remplacé "Personas" dans le menu Create ; les Style Personas restent dans Voices. Depuis un morceau de ta Library : More Actions → Create → Voice ; puis activer cette voix en mode Custom pour les nouveaux morceaux.
   - Stems : More Actions → Get Stems (comptes Pro et Premier ; Advanced Split réservé à Premier).
   - Version instrumentale : "instrumental" dans Style, "vocals" dans Exclude Styles, paroles réduites aux balises.

${SUNO_FORMAT_RULES}`,
  },
];

export const MEDIA_PROMPT_CARDS: PromptItem[] = [...MEDIA_VIDEO_CARDS, ...MEDIA_MUSIC_CARDS];

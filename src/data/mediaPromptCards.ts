import { LTX_TIKTOK_RULES } from '../lib/ltxTikTokPrompt';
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
import { VIDEO_MODEL_LIMITS } from '../lib/videoModelLimits';
import { getVideoModelGuide } from '../lib/videoModelGuides';

/**
 * Les cartes de la Bibliothèque de prompts « Vidéo IA » (1, tous modèles) et « Musique IA » (3).
 * Chaque règle de format est importée de src/lib/promptStructures.ts : la même source sert aux validateurs
 * (tests/promptStructures.test.ts), au générateur vidéo et au studio Suno/LTX.
 * Les variables [EN MAJUSCULES] sont remplies par la fenêtre « Compléter les variables ».
 */
/** Anciennes cartes vidéo fusionnées dans la carte unique (les copies persistées sont migrées par workspaceSync). */
export const LEGACY_VIDEO_PROMPT_IDS = [
  'p_video_cinematic_single_shot',
  'p8_ltx2_cinematic',
  'p9_minimax_h3',
  'p_krea2_realtime',
  'p_kling_cinematic',
  'p_wangp_master_consolidated',
  'p_ltx2_multimodal_audio',
] as const;

export const VIDEO_UNIFIED_PROMPT_ID = 'p_video_unified';

const guideTable = VIDEO_MODEL_LIMITS.map((m) => {
  const g = getVideoModelGuide(m.id);
  return `### ${m.label} (${m.minShotSec}–${m.maxShotSec} s/plan, ${m.dialogue ? 'son + dialogue' : m.audio ? 'son' : 'muet'})
- Structure : ${g.structure}
- Longueur : ${g.length}
- Mots-clés : ${g.keywords}
- Prompt négatif : ${g.negativeTip}
- Dialogue / son : ${m.audio ? g.dialogue : 'aucun (modèle muet).'}
- Image → vidéo : ${g.imageToVideo}
- Multi-plans : ${g.multiShot}
- Source officielle : ${g.source} (vérifiée le ${g.checkedAt})`;
}).join('\n\n');

/**
 * Une carte généraliste « Vidéo IA » et un spécialiste LTX TikTok : tous les modèles du générateur, chacun avec son guide officiel,
 * plus les annexes détaillées (format cinématique 3 sections, LTX, MiniMax H3 FL2VA + histoire, Kling, Krea, WanGP).
 * Le générateur du Studio vidéo (liste déroulante + image) applique les mêmes fiches automatiquement.
 */
export const MEDIA_VIDEO_CARDS: PromptItem[] = [
  {
    id: VIDEO_UNIFIED_PROMPT_ID,
    cat: 'video',
    title: 'Prompt vidéo IA - tous modèles (guide officiel par modèle, image de référence, histoire)',
    model: 'Tous modèles vidéo : LTX-2.3, Veo 3.1, Kling, Wan, Seedance, MiniMax H3 (FL2VA), Runway, Krea',
    color: 'rose',
    text: `Tu es réalisateur et rédacteur de prompts vidéo. Tu écris le prompt au format OFFICIEL du modèle choisi (fiches ci-dessous, tirées de la documentation de chaque éditeur).

Modèle cible : [MODÈLE CIBLE]
Mon idée (plan unique ou histoire complète) : [IDÉE]
Image de référence jointe (oui / non) : [IMAGE DE RÉFÉRENCE]
Dialogue : langue et répliques exactes (ou "aucun") : [DIALOGUE]
Format : guide officiel du modèle (par défaut) ou cinématique 3 sections : [FORMAT]

Si une image est jointe : analyse-la (sujet, tenue, décor, lumière, style) et applique la règle « Image → vidéo » du modèle choisi ; ne la redécris pas quand le guide le déconseille.
Si l'idée est une histoire : découpe-la en plans « Shot 1 (X s): », « Shot 2 (X s): »… autonomes, en respectant la durée max par plan du modèle et en répétant personnages, tenue, décor et style.
Livre le prompt final dans un bloc de code, puis une ligne "Réglages : durée, ratio, résolution".

(Plus simple : le générateur du Studio vidéo fait tout ça avec un champ, un bouton, la liste des modèles et le bouton image.)

## FICHES OFFICIELLES PAR MODÈLE

${guideTable}

## ANNEXE A — Format cinématique 3 sections (option, tous modèles avec son)

${CINEMATIC_SINGLE_SHOT_INSTRUCTION}

## ANNEXE B — LTX-2 / LTX-2.3 en détail

Réglages : largeur × hauteur multiples de 32 (ex. 768×512 ou 1280×704) et nombre d'images 8n+1 à 24 fps (121 ≈ 5 s ; 241 ≈ 10 s). L'audio LTX-2.3 sort en 48 kHz.

${LTX_FORMAT_RULES}

${LTX_DIALOGUE_RULES}

## ANNEXE C — MiniMax Hailuo H3 (FL2VA Pruned 20B) : format #!PROMPT!, image <Picture 1>, histoire → fenêtres

Le nom "Video-01" désigne l'ancien modèle MiniMax : il ne s'applique pas à H3.
Personnage (nom, apparence, voix ; ou "aucun") : [PERSONNAGE]
Texte lisible à l'écran éventuel (ou "aucun") : [TEXTE À L'ÉCRAN]

${FL2VA_FORMAT_RULES}

SI JE TE DONNE UNE HISTOIRE, UN SCRIPT OU UN ÉPISODE pour H3, applique le MODE HISTOIRE → FENÊTRES ci-dessous.
Mon histoire : [HISTOIRE]
Nombre de fenêtres et durée cible (ou "auto", 12 s par défaut) : [NOMBRE ET DURÉE]

${STORY_METHOD_RULES}

## ANNEXE D — Kling 4.0 / 3.0 / 2.6

${KLING_FORMAT_RULES}

## ANNEXE E — Krea (image-clé Krea 2 / 3, vidéo temps réel Realtime 14B, upscale)

Krea 2 et Krea 3 sont des modèles d'IMAGE ; la vidéo temps réel est Krea Realtime 14B ; l'upscale est un outil séparé. Livre : 1. IMAGE-CLÉ, 2. VIDÉO TEMPS RÉEL (prompt de départ + 2 prompts d'évolution), 3. UPSCALE (facteur + raison).

${KREA_FORMAT_RULES}

## ANNEXE F — Wan 2.2 en local (WanGP)

En plus du prompt anglais et du prompt négatif ciblé, fournis le bloc JSON des paramètres d'inférence WanGP (résolution, steps, solver, flow_shift, guidance) adapté au GPU disponible (T2V, I2V, Lightning ou ShotPlan).`,
  },
  {
    id: 'p_ltx_tiktok_15s', cat: 'video', color: 'cyan',
    title: 'LTX · TikTok 15 s — image, histoire surprise et voix cartoon française',
    model: 'LTX / WanGP · modèle vision pour analyser la référence',
    text: `${LTX_TIKTOK_RULES}

Idée facultative (écris surprise pour inventer) : [IDÉE OU SURPRISE]
Mode WanGP (single par défaut, ou mode lignes/paragraphes Sliding Windows/file) : [MODE WANGP]

Génère maintenant une proposition originale à partir de mon image jointe. Si aucune idée n'est donnée, choisis une histoire, un monologue ou une scène aléatoire. Par défaut : un seul prompt, une vidéo complète de 15 s. Si je choisis Sliding Windows ou file de requêtes, demande le mode lignes/paragraphes et le nombre d'unités, puis adapte les séparateurs exactement ; ne mets aucun titre ni commentaire dans le bloc à coller. Fournis séparément la bible de cohérence et le budget des unités (total 15 s).`,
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

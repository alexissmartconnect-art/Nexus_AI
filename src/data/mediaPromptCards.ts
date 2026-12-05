import { LTX_TIKTOK_RULES } from '../lib/ltxTikTokPrompt';
import type { PromptItem } from '../types';
import { STORY_METHOD_RULES } from '../lib/storyToWindowsPrompt';
import {
  FL2VA_FORMAT_RULES,
  HUMAN_VOICE_AND_INSTRUMENTS_RULES,
  KLING_FORMAT_RULES,
  KREA_FORMAT_RULES,
  LTX_DIALOGUE_RULES,
  LTX_FORMAT_RULES,
  SUNO_ANTI_CLONE_RULES,
  SUNO_ANALYSIS_FORMAT_RULES,
  SUNO_COPYRIGHT_SAFETY_RULES,
  SUNO_HIT_LYRICS_RULES,
  SUNO_FORMAT_RULES,
  SUNO_TRANSFORM_RULES,
  SUNO_TRANSFORM_TARGETS,
  UDIO_FORMAT_RULES,
} from '../lib/promptStructures';
import { SUNO_STYLE_PRESETS, sunoPresetLabels } from '../lib/sunoStylePresets';
import { CINEMATIC_SINGLE_SHOT_INSTRUCTION } from '../lib/cinematicVideoPrompt';
import { VIDEO_MODEL_LIMITS } from '../lib/videoModelLimits';
import { getVideoModelGuide } from '../lib/videoModelGuides';

/**
 * Les cartes de la Bibliothèque de prompts « Vidéo IA » (1, tous modèles) et « Musique IA » (1, Suno/Udio, mode au choix).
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
  'p_ltx_tiktok_15s',
] as const;

export const VIDEO_UNIFIED_PROMPT_ID = 'p_video_unified';

/** Anciennes cartes musique fusionnées dans la carte unique (les copies persistées sont migrées par workspaceSync). */
export const LEGACY_MUSIC_PROMPT_IDS = ['p_suno_master', 'p_suno_style', 'p_suno_persona_v6'] as const;
export const MUSIC_UNIFIED_PROMPT_ID = 'p_music_unified';
/** Modes de la carte musique unique — proposés en liste déroulante à la place d'un champ libre. */
export const MUSIC_MODES = [
  'Pack complet',
  'Formule de style Suno + Udio',
  'Voix récurrente + stems',
  'Analyse style connu (inspiration ultra-proche)',
  "Transformation de style (garder l'original, changer le mode)",
] as const;
/** Variables propres à un mode : masquées quand un autre mode est choisi (concept : un seul jeu de champs pertinent). */
export const MUSIC_MODE_EXTRA_VARS: Record<string, string[]> = {
  'Pack complet': ['TEMPO ET TONALITÉ', 'DURÉE EN MINUTES'],
  'Formule de style Suno + Udio': [],
  'Voix récurrente + stems': [],
  'Analyse style connu (inspiration ultra-proche)': ['STYLE CONNU À ANALYSER', 'CE QUE TU VEUX GARDER'],
  "Transformation de style (garder l'original, changer le mode)": [
    'STYLE ORIGINAL À TRANSFORMER',
    'MODE CIBLE DE TRANSFORMATION',
    'PAROLES OU THÈME À CONSERVER',
  ],
};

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
 * Une seule carte « Vidéo IA » (le format TikTok 15 s est l'annexe G) : tous les modèles du générateur, chacun avec son guide officiel,
 * plus les annexes détaillées (format cinématique 3 sections, LTX, MiniMax H3 FL2VA + histoire, Kling, Krea, WanGP).
 * Le générateur du Studio vidéo (liste déroulante + image) applique les mêmes fiches automatiquement.
 */
export const MEDIA_VIDEO_CARDS: PromptItem[] = [
  {
    id: VIDEO_UNIFIED_PROMPT_ID,
    cat: 'video',
    title: 'Prompt vidéo IA - tous modèles (guide officiel par modèle, image de référence, histoire)',
    model: 'Tous modèles vidéo : LTX-2.5, Veo 3.1, Kling, Wan, Seedance, MiniMax H3 (FL2VA / Ref2VA), Runway, Krea',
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

En plus du prompt anglais et du prompt négatif ciblé, fournis le bloc JSON des paramètres d'inférence WanGP (résolution, steps, solver, flow_shift, guidance) adapté au GPU disponible (T2V, I2V, Lightning ou ShotPlan).

## ANNEXE G — Format court TikTok 15 s (LTX / WanGP, voix cartoon française)

À utiliser quand je demande un TikTok / une vidéo courte de 15 s à partir de mon image (ex-carte « LTX · TikTok 15 s », fusionnée ici) :

${LTX_TIKTOK_RULES}

Par défaut : un seul prompt pour une vidéo complète de 15 s. Si je choisis Sliding Windows ou file de requêtes, demande le mode lignes/paragraphes et le nombre d'unités, puis adapte les séparateurs exactement ; aucun titre ni commentaire dans le bloc à coller. Fournis séparément la bible de cohérence et le budget des unités (total 15 s).`,
  },
];

/**
 * Une seule carte « Musique IA » : les 3 anciennes cartes Suno/Udio (pack complet, formule de style,
 * voix récurrente) sont fusionnées. Le mode se choisit dans une LISTE DÉROULANTE [MODE] ; seules les
 * variables du mode choisi sont affichées. Les règles de format communes (Suno + Udio) sont en bas.
 */
export const MEDIA_MUSIC_CARDS: PromptItem[] = [
  {
    id: MUSIC_UNIFIED_PROMPT_ID,
    cat: 'musique',
    title: 'Prompt musique IA - Suno v6 & Udio (pack complet, formule de style, voix récurrente, analyse style connu, transformation)',
    model: 'Suno v6 / Udio (texte rédigé par le LLM choisi)',
    color: 'amber',
    text: `Tu es parolier, producteur et directeur artistique musical (Suno v6 mode Custom, Udio).
Une seule obsession, avant le genre et avant tout effet : une VOIX HUMAINE crédible et des INSTRUMENTS réellement joués par des humains.

${HUMAN_VOICE_AND_INSTRUMENTS_RULES}

${SUNO_COPYRIGHT_SAFETY_RULES}

${SUNO_HIT_LYRICS_RULES}

Mode demandé (un seul : A, B, C, D ou E) : [MODE]
Thème / histoire / idée du morceau : [THÈME DU MORCEAU]
Genre et sous-genre : [GENRE]
Époque et traits sonores de référence (sans nom d'artiste) : [AMBIANCE]
Voix : âge, timbre, souffle, débit — ou "instrumental" : [VOIX]
Langue des paroles : [LANGUE DES PAROLES]
Tempo en BPM et tonalité (facultatif) : [TEMPO ET TONALITÉ]
Durée visée en minutes (facultatif) : [DURÉE EN MINUTES]

Champs des modes D et E (ignorer ceux qui ne concernent pas le mode choisi) :
Style pré-enregistré (moderne / légendes FR-US, ou "aucun") : [STYLE PRÉ-ENREGISTRÉ]
Style de musique connu de référence (titre — ex. "Petit Papa Noël") : [STYLE CONNU À ANALYSER]
Mode D — ce que je veux garder précisément (voix, instruments, époque, structure) : [CE QUE TU VEUX GARDER]
Mode E — style original de départ : [STYLE ORIGINAL À TRANSFORMER]
Mode E — mode cible (techno electro, classique, jazz, rock, folk, lo-fi, house, synthwave, trap, metal, bossa nova…) : [MODE CIBLE DE TRANSFORMATION]
Mode E — paroles ou thème à conserver : [PAROLES OU THÈME À CONSERVER]

## MODE A — Pack complet : Title, Style of Music, Exclude Styles, Lyrics

Livre le titre, "Style of Music" (une ligne de 100 à 300 caractères, en anglais, sans crochet ni nom d'artiste), "Exclude Styles" (une ligne), puis les paroles complètes dans la langue demandée, chaque balise de section seule sur sa ligne.

## MODE B — Formule de style Suno + Udio : variantes et exclusions

Livre exactement :
### Suno - Style of Music
(3 variantes, chacune sur UNE ligne de 100 à 300 caractères, en anglais, descripteurs séparés par des virgules, sans crochet, sans nom d'artiste ; dans chaque variante : la voix humaine d'abord, puis 2 à 3 instruments, puis le tempo)
### Suno - Exclude Styles
(une ligne : autotune, vocoder, robotic vocals, EDM synth lead, glitch, stock sound effects… ce qui rend une génération artificielle)
### Udio - Prompt
(UNE ligne : un sujet court puis des tags séparés par des virgules, voix et instruments humains en premier)
### Udio - Style Reduction
(une ligne, ou none)

## MODE C — Voix récurrente (Voices), stems et version instrumentale

À partir de la voix décrite dans [VOIX], livre :
1. "Style of Music" (une ligne de 100 à 300 caractères, en anglais, sans crochet ni nom d'artiste) qui décrit une voix RÉUTILISABLE : timbre, souffle, respirations, proximité du micro.
2. "Exclude Styles" (une ligne) qui écarte les voix synthétiques et les bruits électroniques.
3. Les paroles du premier morceau, chaque balise de section seule sur sa ligne.
4. Un mode d'emploi factuel :
   - Suno : "Voices" a remplacé "Personas" dans le menu Create ; les Style Personas restent dans Voices. Depuis un morceau de ta Library : More Actions → Create → Voice ; puis activer cette voix en mode Custom pour les nouveaux morceaux.
   - Stems : More Actions → Get Stems (comptes Pro et Premier ; Advanced Split réservé à Premier).
   - Version instrumentale : "instrumental" dans Style, "vocals" dans Exclude Styles, paroles réduites aux balises.


## CATALOGUE DE STYLES PRÉ-ENREGISTRÉS (choix dans [STYLE PRÉ-ENREGISTRÉ])

${SUNO_STYLE_PRESETS.length} styles prêts à l'emploi. Chaque entrée donne le Style exact à recopier (voix humaine + instruments réels) et les exclusions à ajouter. **Le nom d'artiste ou de groupe n'est qu'une référence interne** : il ne doit JAMAIS être écrit dans le Style, le titre ou les paroles (anti-blocage Suno). Si ce champ est renseigné, applique ce style sans en chercher d'autre.

${SUNO_STYLE_PRESETS.map((p) => `- ${p.label} — Style : ${p.styleDescriptors} — Écarter : ${p.excludeAdditions}`).join('\n')}

(La liste déroulante de la fenêtre « Compléter les variables » propose ces ${sunoPresetLabels().length} styles, plus « aucun ».)

## MODE D — Analyse d'un style connu (inspiration ultra-proche, sans clonage)

Quand [STYLE CONNU À ANALYSER] est renseigné : analyse le morceau connu (genre, époque, BPM, tonalité ressentie, instruments, type de voix, structure, thèmes des paroles) puis livre un pack ORIGINAL qui garde précisément ce style — musique ou parole — avec de nouvelles paroles et un nouveau titre. Ne recopie ni la mélodie ni les paroles, et ne mets aucun nom d'artiste ni aucun titre existant dans le pack (Style, Title, Lyrics) : c'est la cause n°1 de blocage pour copyright chez Suno. Donne un titre original qui ne reprend pas la référence, même avec un mot ajouté. Livre d'abord « ### Analyse du style » (5 à 8 lignes en français : ce qui est gardé, ce qui est recréé), puis le pack au format Suno v6.

${SUNO_ANTI_CLONE_RULES}

## MODE E — Transformation de style (garder l'original, changer le mode)

Quand [MODE CIBLE DE TRANSFORMATION] est renseigné : conserve de l'original le thème, les paroles ou le thème des paroles, la structure, le type de voix et l'arc émotionnel, puis transforme-le entièrement dans le mode cible demandé. Même en électro/techno, les instruments restent réels et joués et la voix garde souffle et respirations. Livre « ### Analyse du style » (ce qui est conservé / ce qui change), puis le pack au format Suno v6 avec le genre cible en tête du Style.

${SUNO_TRANSFORM_RULES}

Modes cibles proposés (descripteurs de référence) :
${SUNO_TRANSFORM_TARGETS.map((t) => `- ${t.label} : ${t.styleDescriptors} — écarter : ${t.excludeAdditions}`).join('\n')}

${SUNO_ANALYSIS_FORMAT_RULES}

## RÈGLES DE FORMAT COMMUNES

${SUNO_FORMAT_RULES}

${UDIO_FORMAT_RULES}`,
  },
];

export const MEDIA_PROMPT_CARDS: PromptItem[] = [...MEDIA_VIDEO_CARDS, ...MEDIA_MUSIC_CARDS];

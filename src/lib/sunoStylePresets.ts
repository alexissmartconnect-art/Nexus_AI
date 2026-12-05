/**
 * STYLES PRÉ-ENREGISTRÉS Suno — modernes et « légendes » françaises / américaines.
 *
 * Objectif produit : l'utilisateur n'a plus à écrire un Style à la main. Il choisit
 * un preset (« pop urbaine FR moderne », « soul Motown 60s », « chanson réaliste
 * 50s »…), et le Style sorti est prêt, cohérent, avec voix humaine et instruments
 * réels.
 *
 * RÈGLE D'OR (voir SUNO_COPYRIGHT_SAFETY_RULES) : le nom de l'artiste ou du groupe
 * sert UNIQUEMENT de référence interne (`reference`) pour retrouver le preset dans
 * l'interface et guider l'analyse. Il n'est JAMAIS écrit dans le Style, le titre ou
 * les paroles : `styleDescriptors` ne contient que l'époque, le genre, la voix et
 * les instruments. C'est ce qui évite un refus Suno pour imitation d'artiste.
 *
 * Module pur : données + helpers, aucun réseau.
 */

import { stripDerivativeMarkers } from './promptStructures';

export type SunoPresetFamily = 'moderne-fr' | 'moderne-us' | 'legende-fr' | 'legende-us';

export interface SunoStylePreset {
  id: string;
  family: SunoPresetFamily;
  /** Libellé affiché, avec la référence reconnaissable (usage interne à l'app). */
  label: string;
  /**
   * Référence interne (artiste, groupe ou courant). Sert à l'analyse et à la
   * recherche du preset. Ne doit jamais apparaître dans le pack Suno.
   */
  reference: string;
  /** Style prêt à coller : anglais, une ligne, voix humaine + instruments réels. */
  styleDescriptors: string;
  /** Ce que ce preset écarte en plus des artefacts IA communs. */
  excludeAdditions: string;
  /** Note de production affichée à l'utilisateur (français). */
  productionNote: string;
  /** Tempo typique du style (indicatif). */
  bpm: number;
}

export const SUNO_PRESET_FAMILIES: Array<{ id: SunoPresetFamily; label: string; hint: string }> = [
  { id: 'moderne-fr', label: 'Moderne — France', hint: 'Les sons qui passent aujourd’hui en radio et sur les plateformes.' },
  { id: 'moderne-us', label: 'Moderne — États-Unis', hint: 'Pop, hip-hop, R&B, country et rock actuels.' },
  { id: 'legende-fr', label: 'Légendes — France', hint: 'Chanson, variété et électro qui ont marqué l’histoire (référence interne).' },
  { id: 'legende-us', label: 'Légendes — États-Unis', hint: 'Crooner, soul, folk, pop 80s, grunge et metal (référence interne).' },
];

export const SUNO_STYLE_PRESETS: SunoStylePreset[] = [
  /* ─────────────── Moderne — France ─────────────── */
  {
    id: 'moderne-pop-urbaine-fr',
    family: 'moderne-fr',
    label: 'Pop urbaine FR moderne (référence : Aya Nakamura, Dadju)',
    reference: 'Aya Nakamura, Dadju',
    styleDescriptors:
      'modern French pop urbaine, warm female vocals with audible breath, close-miked, real bass guitar, live drums and analog synth, 100 BPM',
    excludeAdditions: 'plastic drums, quantized drums, robotic vocals, riser',
    productionNote: 'Pop urbaine actuelle : basse réelle, batterie live, voix proche et soufflée — pas de drums plastiques.',
    bpm: 100,
  },
  {
    id: 'moderne-rap-melodique-fr',
    family: 'moderne-fr',
    label: 'Rap FR mélodique actuel (référence : Ninho, Nekfeu)',
    reference: 'Ninho, Nekfeu',
    styleDescriptors:
      'modern French melodic rap, male vocals with audible breath and slight rasp, real 808 bass guitar, live hi-hats, 92 BPM',
    excludeAdditions: 'robotic vocals, autotune wall, plastic drums, glitch noise',
    productionNote: 'Rap mélodique : voix humaine éraillée, 808 jouée, charleston live — pas de voix robotisée.',
    bpm: 92,
  },
  {
    id: 'moderne-variete-radio-fr',
    family: 'moderne-fr',
    label: 'Variété radio FR moderne (référence : Vitaa, Slimane)',
    reference: 'Vitaa, Slimane',
    styleDescriptors:
      'modern French radio pop, powerful female vocals with audible breath, close-miked, grand piano and live strings, 110 BPM',
    excludeAdditions: 'fake strings, synthetic choir, robotic vocals, over-compressed loudness',
    productionNote: 'Variété radio : piano réel, cordes vivantes, voix puissante et respirante.',
    bpm: 110,
  },
  {
    id: 'moderne-chanson-fr',
    family: 'moderne-fr',
    label: 'Chanson française moderne (référence : Pomme, Ben Mazué)',
    reference: 'Pomme, Ben Mazué',
    styleDescriptors:
      'modern French chanson, intimate female vocals with audible breath, fingerpicked nylon guitar and upright piano, 86 BPM',
    excludeAdditions: 'electronic drums, over-compressed loudness, robotic vocals',
    productionNote: 'Chanson intime : guitare nylon, piano droit, voix proche du micro, beaucoup d’air.',
    bpm: 86,
  },
  {
    id: 'moderne-afropop-fr',
    family: 'moderne-fr',
    label: 'Afro-pop FR moderne (référence : Aya Nakamura, Tayc)',
    reference: 'Aya Nakamura, Tayc',
    styleDescriptors:
      'modern French afro-pop, warm male vocals with audible breath, live percussion, real bass guitar and analog keys, 104 BPM',
    excludeAdditions: 'plastic drums, stock sound effects, robotic vocals',
    productionNote: 'Afro-pop : percussions jouées, basse réelle, voix chaude — les sons préfabriqués sont écartés.',
    bpm: 104,
  },
  {
    id: 'moderne-electro-pop-fr',
    family: 'moderne-fr',
    label: 'Électro-pop FR moderne (référence : Paradis, M83)',
    reference: 'Paradis, M83',
    styleDescriptors:
      'modern French electro-pop, breathy female vocals with audible breath, analog synths played by hand, live drums, 116 BPM',
    excludeAdditions: 'plastic drums, riser, whoosh, bitcrush, robotic vocals',
    productionNote: 'Électro-pop : synthés analogiques joués à la main, batterie live, voix soufflée.',
    bpm: 116,
  },
  {
    id: 'moderne-rnb-fr',
    family: 'moderne-fr',
    label: 'R&B FR moderne (référence : Tayc, Dadju)',
    reference: 'Tayc, Dadju',
    styleDescriptors:
      'modern French R&B, smooth male vocals with audible breath, close-miked, real bass guitar, live drums and warm keys, 88 BPM',
    excludeAdditions: 'robotic vocals, plastic drums, glitch noise',
    productionNote: 'R&B : basse ronde réelle, batterie feutrée, voix proche et respirable.',
    bpm: 88,
  },
  {
    id: 'moderne-rock-fr',
    family: 'moderne-fr',
    label: 'Rock FR moderne (référence : Feu! Chatterton, Last Train)',
    reference: 'Feu! Chatterton, Last Train',
    styleDescriptors:
      'modern French rock, raw male vocals with audible breath, live electric guitar and live drums, real bass guitar, 132 BPM',
    excludeAdditions: 'electronic drums, synthetic choir, plastic drums',
    productionNote: 'Rock joué en groupe : guitares réelles, batterie live, voix éraillée et humaine.',
    bpm: 132,
  },

  /* ─────────────── Moderne — États-Unis ─────────────── */
  {
    id: 'moderne-pop-us',
    family: 'moderne-us',
    label: 'Pop US moderne (référence : Dua Lipa, Olivia Rodrigo)',
    reference: 'Dua Lipa, Olivia Rodrigo',
    styleDescriptors:
      'modern US pop, bright female vocals with audible breath, close-miked, live drums and real bass guitar, analog synth, 118 BPM',
    excludeAdditions: 'plastic drums, riser, whoosh, robotic vocals',
    productionNote: 'Pop US : batterie live, basse réelle, synthé analogique discret derrière la voix.',
    bpm: 118,
  },
  {
    id: 'moderne-hiphop-us',
    family: 'moderne-us',
    label: 'Hip-hop US moderne (référence : Kendrick Lamar, J. Cole)',
    reference: 'Kendrick Lamar, J. Cole',
    styleDescriptors:
      'modern US hip-hop, articulate male vocals with audible breath, live drums, real bass guitar and jazz piano sample played live, 90 BPM',
    excludeAdditions: 'robotic vocals, plastic drums, glitch noise',
    productionNote: 'Hip-hop : batterie live, basse réelle, piano jazz joué — pas de boucles plastiques.',
    bpm: 90,
  },
  {
    id: 'moderne-trap-soul-us',
    family: 'moderne-us',
    label: 'Trap soul US moderne (référence : Bryson Tiller, SZA)',
    reference: 'Bryson Tiller, SZA',
    styleDescriptors:
      'modern US trap soul, breathy female vocals with audible breath, real 808 bass guitar, live hi-hats and warm keys, 76 BPM',
    excludeAdditions: 'robotic vocals, autotune wall, plastic drums',
    productionNote: 'Trap soul : 808 jouée, charleston live, voix soufflée très proche du micro.',
    bpm: 76,
  },
  {
    id: 'moderne-rnb-us',
    family: 'moderne-us',
    label: 'R&B US moderne (référence : Frank Ocean, H.E.R.)',
    reference: 'Frank Ocean, H.E.R.',
    styleDescriptors:
      'modern US R&B, warm male vocals with audible breath and falsetto, close-miked, real bass guitar, live drums, electric piano, 82 BPM',
    excludeAdditions: 'robotic vocals, plastic drums, synthetic choir',
    productionNote: 'R&B : falsetto humain, Rhodes joué, basse réelle, batterie feutrée.',
    bpm: 82,
  },
  {
    id: 'moderne-country-pop-us',
    family: 'moderne-us',
    label: 'Country-pop US moderne (référence : Kacey Musgraves, Chris Stapleton)',
    reference: 'Kacey Musgraves, Chris Stapleton',
    styleDescriptors:
      'modern US country-pop, warm male vocals with audible breath, acoustic guitar and pedal steel played live, live drums, 96 BPM',
    excludeAdditions: 'electronic drums, synthetic choir, robotic vocals',
    productionNote: 'Country-pop : guitare acoustique, pedal steel réel, batterie live, voix chaleureuse.',
    bpm: 96,
  },
  {
    id: 'moderne-indie-us',
    family: 'moderne-us',
    label: 'Indie US moderne (référence : Phoebe Bridgers, Bon Iver)',
    reference: 'Phoebe Bridgers, Bon Iver',
    styleDescriptors:
      'modern US indie folk, intimate female vocals with audible breath, fingerpicked acoustic guitar and upright piano, live room drums, 74 BPM',
    excludeAdditions: 'electronic drums, over-compressed loudness, robotic vocals',
    productionNote: 'Indie folk : guitare fingerpicking, piano droit, voix très proche, bruit de pièce assumé.',
    bpm: 74,
  },
  {
    id: 'moderne-rock-alt-us',
    family: 'moderne-us',
    label: 'Rock alternatif US moderne (référence : Arctic Monkeys vibe US, Cage the Elephant)',
    reference: 'Cage the Elephant, Arctic Monkeys',
    styleDescriptors:
      'modern US alternative rock, gritty male vocals with audible breath, live electric guitar and live drums, real bass guitar, 126 BPM',
    excludeAdditions: 'electronic drums, plastic drums, robotic vocals',
    productionNote: 'Rock alternatif : guitares saturées réelles, batterie live, voix rugueuse et humaine.',
    bpm: 126,
  },
  {
    id: 'moderne-pop-punk-us',
    family: 'moderne-us',
    label: 'Pop-punk US moderne (référence : Paramore, Machine Gun Kelly)',
    reference: 'Paramore, Machine Gun Kelly',
    styleDescriptors:
      'modern US pop-punk, energetic female vocals with audible breath, live electric guitar and live drums, real bass guitar, 160 BPM',
    excludeAdditions: 'electronic drums, plastic drums, robotic vocals, glitch noise',
    productionNote: 'Pop-punk : guitares réelles, batterie live rapide, voix énergique et respirante.',
    bpm: 160,
  },
  {
    id: 'moderne-latin-pop-us',
    family: 'moderne-us',
    label: 'Latin-pop US moderne (référence : Bad Bunny, Karol G)',
    reference: 'Bad Bunny, Karol G',
    styleDescriptors:
      'modern Latin pop, warm male vocals with audible breath, live percussion, real bass guitar and analog keys, 98 BPM',
    excludeAdditions: 'plastic drums, stock sound effects, robotic vocals',
    productionNote: 'Latin-pop : percussions jouées, basse réelle, voix chaude et respirante.',
    bpm: 98,
  },

  {
    id: 'moderne-pop-rock-us',
    family: 'moderne-us',
    label: 'Pop-rock US moderne (référence : Imagine Dragons, OneRepublic)',
    reference: 'Imagine Dragons, OneRepublic',
    styleDescriptors:
      'modern US pop-rock, powerful male vocals with audible breath, live electric guitar and live drums, real bass guitar, 124 BPM',
    excludeAdditions: 'plastic drums, riser, whoosh, robotic vocals',
    productionNote: 'Pop-rock : guitares réelles, batterie live, voix puissante et respirante.',
    bpm: 124,
  },
  {
    id: 'moderne-emo-rap-us',
    family: 'moderne-us',
    label: 'Emo-rap US moderne (référence : Juice WRLD, Post Malone)',
    reference: 'Juice WRLD, Post Malone',
    styleDescriptors:
      'modern US emo rap, melodic male vocals with audible breath and slight rasp, real 808 bass guitar, live hi-hats and acoustic guitar, 84 BPM',
    excludeAdditions: 'robotic vocals, autotune wall, plastic drums',
    productionNote: 'Emo-rap : guitare acoustique réelle, 808 jouée, voix mélodique éraillée.',
    bpm: 84,
  },

  /* ─────────────── Légendes — France ─────────────── */
  {
    id: 'legende-chanson-realiste',
    family: 'legende-fr',
    label: 'Chanson réaliste 1950s (référence : Édith Piaf)',
    reference: 'Édith Piaf',
    styleDescriptors:
      '1950s French chanson réaliste, powerful female vocals with audible breath and vibrato, close-miked, accordion and upright piano, 92 BPM',
    excludeAdditions: 'electronic drums, synthetic choir, robotic vocals',
    productionNote: 'Chanson réaliste : accordéon et piano droit réels, voix vibrante et respirée, prise unique.',
    bpm: 92,
  },
  {
    id: 'legende-ballade-variete',
    family: 'legende-fr',
    label: 'Ballade variété 1960s (référence : Charles Aznavour)',
    reference: 'Charles Aznavour',
    styleDescriptors:
      '1960s French variété ballad, warm male vocals with audible breath and slight vibrato, close-miked, grand piano and live strings, 84 BPM',
    excludeAdditions: 'synthetic choir, fake strings, electronic drums',
    productionNote: 'Ballade variété : piano à queue, cordes réelles, voix chaude et très proche.',
    bpm: 84,
  },
  {
    id: 'legende-chanson-texte',
    family: 'legende-fr',
    label: 'Chanson à texte 1960s (référence : Jacques Brel)',
    reference: 'Jacques Brel',
    styleDescriptors:
      '1960s French chanson à texte, intense male vocals with audible breath and rasp, close-miked, upright piano and double bass, 96 BPM',
    excludeAdditions: 'synthetic choir, electronic drums, robotic vocals',
    productionNote: 'Chanson à texte : piano droit et contrebasse, voix qui craque et respire, montée dramatique.',
    bpm: 96,
  },
  {
    id: 'legende-pop-orchestrale',
    family: 'legende-fr',
    label: 'Pop orchestrale 1970s (référence : Serge Gainsbourg)',
    reference: 'Serge Gainsbourg',
    styleDescriptors:
      '1970s French orchestral pop, breathy male vocals with audible breath, close-miked, live strings and electric bass, brushed drums, 100 BPM',
    excludeAdditions: 'synthetic choir, fake strings, robotic vocals',
    productionNote: 'Pop orchestrale : cordes vivantes, basse électrique, voix parlée-chantée soufflée.',
    bpm: 100,
  },
  {
    id: 'legende-disco-fr',
    family: 'legende-fr',
    label: 'Disco-pop 1970s (référence : Dalida)',
    reference: 'Dalida',
    styleDescriptors:
      '1970s French disco-pop, powerful female vocals with audible breath, live strings and real bass guitar, live drums, 120 BPM',
    excludeAdditions: 'plastic drums, synthetic choir, robotic vocals',
    productionNote: 'Disco-pop : cordes réelles, basse funky jouée, batterie live, voix pleine.',
    bpm: 120,
  },
  {
    id: 'legende-folk-guitare',
    family: 'legende-fr',
    label: 'Folk guitare-voix 1960s (référence : Georges Brassens)',
    reference: 'Georges Brassens',
    styleDescriptors:
      '1960s French folk, warm male vocals with audible breath, fingerpicked nylon guitar and double bass played live, 104 BPM',
    excludeAdditions: 'electronic drums, synthetic choir, over-compressed loudness',
    productionNote: 'Folk guitare-voix : nylon fingerpicking, contrebasse, voix proche sans effet.',
    bpm: 104,
  },
  {
    id: 'legende-rock-fr-80s',
    family: 'legende-fr',
    label: 'Rock FR 1980s (référence : Téléphone)',
    reference: 'Téléphone',
    styleDescriptors:
      '1980s French rock, gritty male vocals with audible breath and rasp, live electric guitar and live drums, real bass guitar, 138 BPM',
    excludeAdditions: 'electronic drums, plastic drums, robotic vocals',
    productionNote: 'Rock 80s : guitares réelles, batterie live, voix éraillée, énergie de groupe.',
    bpm: 138,
  },
  {
    id: 'legende-french-touch',
    family: 'legende-fr',
    label: 'French touch électro 1990s-2000s (référence : Daft Punk, Air)',
    reference: 'Daft Punk, Air',
    styleDescriptors:
      '1990s French touch electro, filtered analog synth and real bass guitar, live drum machine played by hand, breathy vocals with audible breath, 122 BPM',
    excludeAdditions: 'plastic drums, riser, whoosh, bitcrush, robotic vocals',
    productionNote: 'French touch : synthés analogiques filtrés, basse réelle, boîte à rythmes jouée — pas de bruit IA.',
    bpm: 122,
  },

  {
    id: 'legende-musette',
    family: 'legende-fr',
    label: 'Musette / bal 1950s (référence : Yvette Horner)',
    reference: 'Yvette Horner',
    styleDescriptors:
      '1950s French musette, warm male vocals with audible breath, live accordion and upright piano, double bass and brushed drums, 112 BPM',
    excludeAdditions: 'electronic drums, synthetic choir, robotic vocals',
    productionNote: 'Musette : accordéon réel, piano droit, contrebasse, balais — l’esprit du bal.',
    bpm: 112,
  },
  {
    id: 'legende-yeye',
    family: 'legende-fr',
    label: 'Yéyé 1960s (référence : France Gall)',
    reference: 'France Gall',
    styleDescriptors:
      '1960s French yéyé, bright young female vocals with audible breath, live electric guitar and real bass guitar, live drums, 128 BPM',
    excludeAdditions: 'electronic drums, synthetic choir, robotic vocals',
    productionNote: 'Yéyé : guitare électrique, basse réelle, batterie live, voix jeune et lumineuse.',
    bpm: 128,
  },
  {
    id: 'legende-slam-90s',
    family: 'legende-fr',
    label: 'Slam / rap FR 1990s (référence : NTM, IAM)',
    reference: 'NTM, IAM',
    styleDescriptors:
      '1990s French rap, raw male vocals with audible breath, live drums and real bass guitar, jazz piano sample played live, 90 BPM',
    excludeAdditions: 'robotic vocals, plastic drums, glitch noise',
    productionNote: 'Rap 90s : batterie live, basse réelle, piano jazz joué — la matière sampler sans la boucle plastique.',
    bpm: 90,
  },
  {
    id: 'legende-chanson-folk-fr',
    family: 'legende-fr',
    label: 'Chanson folk 1970s (référence : Renaud)',
    reference: 'Renaud',
    styleDescriptors:
      '1970s French folk chanson, raspy male vocals with audible breath, fingerpicked acoustic guitar and accordion played live, double bass, 108 BPM',
    excludeAdditions: 'electronic drums, synthetic choir, over-compressed loudness',
    productionNote: 'Chanson folk : guitare acoustique, accordéon réel, contrebasse, voix éraillée.',
    bpm: 108,
  },

  /* ─────────────── Légendes — États-Unis ─────────────── */
  {
    id: 'legende-crooner',
    family: 'legende-us',
    label: 'Crooner big band 1950s (référence : Frank Sinatra)',
    reference: 'Frank Sinatra',
    styleDescriptors:
      '1950s US crooner with big band, smooth male vocals with audible breath, close-miked, live brass section and upright double bass, brushed drums, 88 BPM',
    excludeAdditions: 'synthetic choir, electronic drums, robotic vocals',
    productionNote: 'Crooner : cuivres réels, contrebasse frottée, balais, voix douce et respirée.',
    bpm: 88,
  },
  {
    id: 'legende-rocknroll-50s',
    family: 'legende-us',
    label: 'Rock’n’roll 1950s (référence : Elvis Presley)',
    reference: 'Elvis Presley',
    styleDescriptors:
      '1950s US rock and roll, young male vocals with audible breath, live electric guitar and upright piano, live drums and double bass, 152 BPM',
    excludeAdditions: 'electronic drums, synthetic choir, robotic vocals',
    productionNote: 'Rock’n’roll : guitare électrique, piano droit, contrebasse slap, batterie live.',
    bpm: 152,
  },
  {
    id: 'legende-soul-motown',
    family: 'legende-us',
    label: 'Soul Motown 1960s (référence : Aretha Franklin, The Supremes)',
    reference: 'Aretha Franklin, The Supremes',
    styleDescriptors:
      '1960s US Motown soul, powerful female vocals with audible breath, live brass and real bass guitar, live drums and tambourine, 116 BPM',
    excludeAdditions: 'synthetic choir, electronic drums, robotic vocals',
    productionNote: 'Soul Motown : cuivres réels, basse ronde, tambourin joué, voix puissante et humaine.',
    bpm: 116,
  },
  {
    id: 'legende-folk-protest',
    family: 'legende-us',
    label: 'Folk 1960s (référence : Bob Dylan)',
    reference: 'Bob Dylan',
    styleDescriptors:
      '1960s US folk, nasal male vocals with audible breath, fingerpicked acoustic guitar and harmonica played live, 108 BPM',
    excludeAdditions: 'electronic drums, synthetic choir, over-compressed loudness',
    productionNote: 'Folk : guitare acoustique fingerpicking, harmonica réel, voix brute et proche.',
    bpm: 108,
  },
  {
    id: 'legende-country-classique',
    family: 'legende-us',
    label: 'Country classique (référence : Johnny Cash)',
    reference: 'Johnny Cash',
    styleDescriptors:
      'classic US country, deep male vocals with audible breath, live acoustic guitar and upright bass, brushed drums, 92 BPM',
    excludeAdditions: 'electronic drums, synthetic choir, robotic vocals',
    productionNote: 'Country classique : guitare acoustique, contrebasse, balais, voix grave et proche.',
    bpm: 92,
  },
  {
    id: 'legende-pop-80s',
    family: 'legende-us',
    label: 'Pop 1980s (référence : Michael Jackson)',
    reference: 'Michael Jackson',
    styleDescriptors:
      '1980s US pop, bright male vocals with audible breath and falsetto, close-miked, real bass guitar, live drums and analog synth, 118 BPM',
    excludeAdditions: 'plastic drums, riser, whoosh, robotic vocals',
    productionNote: 'Pop 80s : basse slap réelle, batterie live, synthé analogique, voix en falsetto humain.',
    bpm: 118,
  },
  {
    id: 'legende-grunge-90s',
    family: 'legende-us',
    label: 'Grunge 1990s (référence : Nirvana)',
    reference: 'Nirvana',
    styleDescriptors:
      '1990s US grunge, raw raspy male vocals with audible breath, distorted live electric guitar and live drums, real bass guitar, 132 BPM',
    excludeAdditions: 'electronic drums, synthetic choir, robotic vocals, over-compressed loudness',
    productionNote: 'Grunge : guitares saturées réelles, batterie live, voix rugueuse et respirante.',
    bpm: 132,
  },
  {
    id: 'legende-funk-70s',
    family: 'legende-us',
    label: 'Funk 1970s (référence : James Brown, Earth Wind & Fire)',
    reference: 'James Brown, Earth Wind & Fire',
    styleDescriptors:
      '1970s US funk, gritty male vocals with audible breath, live bass guitar and live drums, real brass section and clavinet, 108 BPM',
    excludeAdditions: 'synthetic choir, electronic drums, robotic vocals',
    productionNote: 'Funk : basse slap réelle, batterie live, cuivres joués, clavinet — groove de musiciens.',
    bpm: 108,
  },
  {
    id: 'legende-metal-80s',
    family: 'legende-us',
    label: 'Metal 1980s (référence : Metallica)',
    reference: 'Metallica',
    styleDescriptors:
      '1980s US thrash metal, powerful male vocals with audible breath and grit, live electric guitars and live drums, real bass guitar, 168 BPM',
    excludeAdditions: 'electronic drums, synthetic choir, plastic drums',
    productionNote: 'Metal : guitares réelles, double grosse caisse jouée, voix puissante et humaine.',
    bpm: 168,
  },
];

/** Retrouve un preset par id (insensible à la casse) ; null si inconnu. */
export function getSunoStylePreset(id: string | undefined | null): SunoStylePreset | null {
  const k = (id || '').trim().toLowerCase();
  return SUNO_STYLE_PRESETS.find((p) => p.id === k) || null;
}

/** Presets d'une famille (pour les <optgroup> de l'interface). */
export function sunoPresetsByFamily(family: SunoPresetFamily): SunoStylePreset[] {
  return SUNO_STYLE_PRESETS.filter((p) => p.family === family);
}

/** Libellés affichés dans les listes déroulantes. */
export function sunoPresetLabels(): string[] {
  return SUNO_STYLE_PRESETS.map((p) => p.label);
}

/**
 * Style prêt à coller pour un preset : descripteurs nettoyés de tout marqueur
 * de dérivation, une seule ligne, ≤ 300 caractères (la limite utile de Suno),
 * tempo du preset si aucun BPM n'est fourni.
 */
export function presetStyleText(preset: SunoStylePreset, bpm?: number): string {
  const base = stripDerivativeMarkers(preset.styleDescriptors);
  const extras: string[] = [];
  const tempo = bpm && Number.isFinite(bpm) ? Math.round(bpm) : preset.bpm;
  if (tempo && !/\b\d{2,3}\s*bpm\b/i.test(base)) extras.push(`${tempo} BPM`);
  return [base, ...extras].join(', ').replace(/,\s*,/g, ',').slice(0, 300);
}

/** Style + exclusions d'un preset, prêts pour un pack Suno. */
export function presetExcludeText(preset: SunoStylePreset, base: string): string {
  return `${base}, ${preset.excludeAdditions}`.slice(0, 1000);
}

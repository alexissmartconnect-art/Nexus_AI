/**
 * Modes Suno v6 : ANALYSE d'un style connu et TRANSFORMATION de style.
 *
 * Le prompt libre ne suffisait pas : l'utilisateur veut pouvoir dire « fais-moi
 * quelque chose dans l'esprit de Petit Papa Noël » (mode Analyse : on écoute /
 * on documente le morceau sur internet, on garde précisément son style mais on
 * ne le clone pas) ou « garde ma chanson et refais-la en techno electro »
 * (mode Transformation).
 *
 * Module pur : le LLM et la recherche web sont injectés (testable sans réseau).
 * La sortie est toujours un pack Suno v6 validé par `validateSunoPack`, avec
 * l'exigence « voix humaine + instruments réels » du socle commun.
 */

import {
  SUNO_LIMITS,
  buildSunoAnalysisSystemInstruction,
  checkSunoCopyrightSafety,
  sanitizeSunoPackForSuno,
  buildSunoTransformSystemInstruction,
  composeSunoStyleForTransform,
  checkSunoLyricCraft,
  getSunoTransformTarget,
  repairSunoLyricsFormatting,
  parseSunoAnalysisPack,
  validateSunoPack,
  type SunoAnalysisPack,
  type SunoPack,
  type SunoPromptMode,
  type SunoTransformTarget,
} from './promptStructures';
import { getSunoStylePreset, presetStyleText, type SunoStylePreset } from './sunoStylePresets';

export type SunoMode = Extract<SunoPromptMode, 'analyse' | 'transform'>;

export interface SunoModeLlm {
  (a: { model: string; system: string; user: string; signal?: AbortSignal }): Promise<string>;
}

export interface SunoModeOptions {
  /** Référence connue (mode Analyse) — ex. « Petit Papa Noël ». */
  reference?: string;
  /** Ce que l'utilisateur veut garder précisément (voix, instruments, époque, structure). */
  keep?: string;
  /** Style original de départ (mode Transformation). */
  originalStyle?: string;
  /** Id du mode cible (SUNO_TRANSFORM_TARGETS) ou libellé libre. */
  targetId?: string;
  /** Paroles fournies par l'utilisateur (conservées mot pour mot en Transformation). */
  lyrics?: string;
  /** Thème / histoire du morceau. */
  theme?: string;
  /** Langue des paroles (défaut : français). */
  language?: string;
  /** Morceau instrumental (pas de voix). */
  instrumental?: boolean;
  /**
   * Mesures réelles du fichier audio analysé dans le studio (BPM, énergie, durée).
   * En mode Transforme, elles ancrent la nouvelle version dans le tempo de l'original.
   */
  sourceHint?: string;
  /**
   * Style pré-enregistré (catalogue `SUNO_STYLE_PRESETS`) : la référence de
   * l'artiste reste interne, seuls les descripteurs musicaux partent dans le pack.
   */
  presetId?: string;
  signal?: AbortSignal;
}

export interface SunoModeRequest extends SunoModeOptions {
  mode: SunoMode;
  llm: SunoModeLlm;
  /** Chaîne de modèles essayés dans l'ordre (gratuit d'abord). */
  models?: string[];
  /** Active la recherche web : sert à documenter un morceau connu (mode Analyse). */
  webSearch?: boolean;
}

export interface SunoModeResult {
  mode: SunoMode;
  pack: SunoPack;
  /** Nettoyages anti-blocage copyright appliqués au pack (référence retirée, titre remplacé…). */
  safety: string[];
  /** Checklist « machine à tube » : structure, refrain répété, accroche, rimes, vers, clichés IA. */
  lyricCraft: ReturnType<typeof checkSunoLyricCraft>;
  /** Analyse en français (5 à 8 lignes) : ce qui est gardé, ce qui change. */
  analysis: string;
  model?: string;
  retried: boolean;
  check: ReturnType<typeof validateSunoPack>;
  log: string[];
  webSearch: boolean;
}

/** Garde-fou : on refuse de partir sur un mode Analyse / Transformation vide. */
export function validateSunoModeRequest(mode: SunoMode, o: SunoModeOptions): string[] {
  const errors: string[] = [];
  if (mode === 'analyse' && !(o.reference || '').trim() && !(o.presetId || '').trim()) {
    errors.push('Mode Analyse : indique le style de musique connu à analyser (ex. « Petit Papa Noël ») ou choisis un style pré-enregistré.');
  }
  if (mode === 'transform') {
    if (!(o.originalStyle || '').trim() && !(o.lyrics || '').trim() && !(o.theme || '').trim() && !(o.presetId || '').trim()) {
      errors.push('Mode Transforme : indique le style original (ou les paroles / le thème) à transformer.');
    }
    if (!(o.targetId || '').trim()) {
      errors.push('Mode Transforme : choisis le mode cible (techno electro, classique, jazz…).');
    }
  }
  return errors;
}

/** Preset sélectionné (catalogue moderne / légendes), ou null. */
export function sunoOptionPreset(o: SunoModeOptions): SunoStylePreset | null {
  return getSunoStylePreset(o.presetId);
}

/**
 * Bloc « style pré-enregistré » du message utilisateur : on transmet les traits
 * musicaux du preset, jamais le nom de l'artiste de référence.
 */
export function presetGuidance(preset: SunoStylePreset, bpm?: number): string {
  return [
    `STYLE PRÉ-ENREGISTRÉ À RESPECTER (référence interne, ne jamais la nommer) : ${preset.family.startsWith('legende') ? 'légende' : 'son actuel'} — ${preset.productionNote}`,
    `Descripteurs musicaux à reprendre : ${presetStyleText(preset, bpm)}`,
    `À écarter en plus : ${preset.excludeAdditions}`,
    "Le nom de l'artiste ou du groupe associé à ce preset ne doit apparaître NI dans le Style, NI dans le titre, NI dans les paroles.",
  ].join('\n');
}

/** Libellés saisis par l'utilisateur : jamais autorisés dans le livrable (anti-blocage Suno). */
export function sunoReferenceLabels(o: SunoModeOptions): string[] {
  const preset = sunoOptionPreset(o);
  // La référence du preset (« Aya Nakamura », « Metallica »…) est protégée comme
  // celle saisie à la main : elle ne doit jamais atterrir dans le pack.
  const presetRefs = preset ? preset.reference.split(/,\s*/) : [];
  return [o.reference, o.originalStyle, ...presetRefs].map((r) => (r || '').trim()).filter((r) => r.length >= 3);
}

/**
 * Applique le filtre anti-copyright : aucune trace du titre / de l'artiste de
 * référence, aucune mention « cover / remix / à la manière de ». C'est ce pack-là
 * qui est affiché, copié et envoyé à Suno.
 */
function guardPack(mode: SunoMode, o: SunoModeOptions, pack: SunoPack): { pack: SunoPack; safety: string[] } {
  const res = sanitizeSunoPackForSuno(pack, { references: sunoReferenceLabels(o), userLyrics: o.lyrics });
  // Balisage Suno réparé AVANT l'affichage : une balise collée au vers casse la
  // structure et fait perdre l'intro / le refrain au moment de la génération.
  const fixed = repairSunoLyricsFormatting(res.pack.lyrics);
  const changes = [...res.changes];
  if (fixed.changed) changes.push('Lyrics : balises de section remises seules sur leur ligne (format Suno)');
  return { pack: { ...res.pack, lyrics: fixed.lyrics }, safety: changes };
}

/** Message utilisateur envoyé au modèle (aucune consigne de format ici : il est dans le système). */
export function buildSunoModeUserPrompt(mode: SunoMode, o: SunoModeOptions, withWeb = false): string {
  const lang = (o.language || 'Français').trim();
  const lines: string[] = [];
  if (mode === 'analyse' && !(o.reference || '').trim() && sunoOptionPreset(o)) {
    lines.push('Aucune référence à analyser : applique directement le style pré-enregistré ci-dessous et écris un morceau original dans ce style.');
  }
  if (mode === 'analyse' && (o.reference || '').trim()) {
    lines.push(`Style de musique connu à analyser : « ${(o.reference || '').trim()} ».`);
    if (withWeb) {
      lines.push(
        "Recherche d'abord sur internet les informations factuelles de ce morceau (genre, époque, tempo, instrumentation, type de voix, structure) — jamais les paroles complètes ni la partition.",
      );
    } else {
      lines.push('Appuie-toi sur ce que tu sais de ce morceau (genre, époque, tempo, instrumentation, type de voix, structure).');
    }
    if (o.keep?.trim()) lines.push(`À garder précisément : ${o.keep.trim()}`);
    lines.push('Objectif : une inspiration ULTRA-PROCHE de ce style, sans cloner le morceau (nouvelles paroles, nouvelle mélodie, nouveau titre).');
  } else {
    const target = o.targetId ? getSunoTransformTarget(o.targetId) : null;
    lines.push(`Style original de départ : « ${(o.originalStyle || '').trim() || 'non précisé'} ».`);
    lines.push(
      `Mode cible demandé : ${target ? target.label : (o.targetId || '').trim()}.` +
        (target ? ` Descripteurs de référence : ${target.styleDescriptors}. À écarter : ${target.excludeAdditions}.` : ''),
    );
    if (o.keep?.trim()) lines.push(`À conserver absolument : ${o.keep.trim()}`);
    lines.push(
      "Objectif : GARDER l'original (thème, structure, type de voix, arc émotionnel, paroles si elles sont fournies) et le MIXER entièrement dans le mode cible — instruments réels et voix humaine avec souffle, même en électro.",
    );
  }
  const preset = sunoOptionPreset(o);
  if (preset) lines.push(presetGuidance(preset));
  if (o.sourceHint?.trim()) lines.push(`Mesures du fichier audio analysé (référence factuelle) : ${o.sourceHint.trim()}`);
  if (o.theme?.trim()) lines.push(`Thème / histoire : ${o.theme.trim()}`);
  lines.push(
    'PAROLES ATTENDUES — machine à tube : structure complète [Intro] [Verse 1] [Pre-Chorus] [Chorus] [Verse 2] [Pre-Chorus] [Chorus] [Bridge] [Chorus] [Outro], chaque balise seule sur sa ligne.',
    'Le refrain est répété À L’IDENTIQUE et contient une accroche de 3 à 6 mots répétée au moins deux fois ; cette accroche peut servir de titre.',
    'Rimes qui claquent (AABB ou ABAB), vers de 6 à 10 syllabes, enchaînements percutants (le dernier mot appelle le suivant), zéro formule creuse (« je m’envole vers l’infini », « briser mes chaînes », « danser sous les étoiles »…).',
  );
  lines.push(`Langue des paroles : ${lang}.`);
  if (o.instrumental) lines.push('Morceau instrumental : aucune voix, paroles réduites aux balises de structure.');
  if (o.lyrics?.trim()) {
    lines.push('Paroles fournies par l’utilisateur (les conserver mot pour mot) :');
    lines.push(o.lyrics.trim().slice(0, SUNO_LIMITS.lyrics));
  }
  return lines.filter(Boolean).join('\n');
}

/** Description produite par le modèle ou repli déterministe, jamais vide. */
function fallbackAnalysis(mode: SunoMode, o: SunoModeOptions): string {
  if (mode === 'analyse') {
    return [
      `Référence : ${(o.reference || '').trim() || 'style connu'}.`,
      'Conservé : genre, époque, tempo, instrumentation, type de voix et structure perçus.',
      'Recréé : mélodie, paroles et titre originaux (inspiration ultra-proche, sans clonage).',
    ].join('\n');
  }
  const target = o.targetId ? getSunoTransformTarget(o.targetId) : null;
  return [
    `Original : ${(o.originalStyle || '').trim() || 'morceau fourni'}.`,
    `Nouveau mode : ${target ? target.label : (o.targetId || '').trim()}.`,
    'Conservé : thème, structure et type de voix ; instruments réels et voix humaine avec souffle.',
  ].join('\n');
}

/** Pack de secours (aucun modèle disponible) : valide au regard du validateur Suno. */
export function buildFallbackSunoModePack(mode: SunoMode, o: SunoModeOptions): SunoAnalysisPack {
  const target = o.targetId ? getSunoTransformTarget(o.targetId) : null;
  const instrumental = !!o.instrumental;
  // Aucun titre / artiste de référence dans le Style de secours : on ne garde que
  // la description musicale (c'est exactement ce qui évite un blocage copyright).
  const preset = sunoOptionPreset(o);
  const targetStyle = preset
    ? presetStyleText(preset)
    : mode === 'analyse' && !target
      ? composeSunoStyleForTransform('', 'folk') // ballade acoustique neutre, voix humaine
      : composeSunoStyleForTransform('', target?.id || 'techno-electro');
  const style = instrumental
    ? `${targetStyle}, instrumental`.slice(0, 300)
    : targetStyle;
  // Gabarit chantable (6 à 10 syllabes, refrain identique, accroche répétée) :
  // sert de point de départ quand aucun modèle n'a répondu, jamais d'écran vide.
  const theme = (o.theme || o.keep || '').trim();
  const hook = (theme ? theme.split(/[,.;:]/)[0].trim().split(/\s+/).slice(0, 4).join(' ') : 'On chante plus fort').replace(/^./, (c) => c.toUpperCase());
  const lyrics = instrumental
    ? '[Intro]\n\n[Instrumental Break]\n\n[Solo]\n\n[Outro]\n[End]'
    : [
        '[Intro]', '',
        '[Verse 1]',
        'On allume la lumière',
        `${hook}, la première`,
        'On avance dans la nuit',
        'Sans faire aucun bruit', '',
        '[Pre-Chorus]',
        'Le jour se rallume',
        'On sort de la brume',
        'Et tout recommence',
        'On avance en silence', '',
        '[Chorus]',
        hook,
        hook,
        'On chante plus fort',
        'On y croit encore', '',
        '[Verse 2]',
        'On empile les habitudes',
        'On oublie les certitudes',
        'On regarde passer les jours',
        'En parlant de nos amours', '',
        '[Bridge]',
        'Si tout s’écroule',
        'On reste debout', '',
        '[Chorus]',
        hook,
        hook,
        'On chante plus fort',
        'On y croit encore', '',
        '[Outro]',
        '[End]',
      ].join('\n');
  const title = `${mode === 'analyse' ? 'Inspiration originale' : 'Transformation originale'}${target ? ` ${target.label}` : ''}`.trim().slice(0, SUNO_LIMITS.title);
  const baseExclude = 'autotune, vocoder, robotic vocals, riser, whoosh, glitch noise, bitcrush, plastic drums, fake strings';
  const exclude = `${baseExclude}${preset ? `, ${preset.excludeAdditions}` : target ? `, ${target.excludeAdditions}` : ''}`.slice(0, SUNO_LIMITS.exclude);
  return { analysis: fallbackAnalysis(mode, o), pack: { title, style, excludeStyles: exclude, lyrics } };
}

/**
 * Nettoie les artefacts markdown que les modèles ajoutent parfois autour des blocs.
 * Attention : on ne touche PAS aux clôtures ``` internes (elles ferment les blocs
 * Title / Style / Exclude / Lyrics) — on ne dé-wrappe que si le modèle a entouré
 * toute sa réponse d'un unique bloc de code.
 */
export function cleanSunoModeResponse(raw: string): string {
  let text = (raw || '')
    .replace(/\*\*(Title|Style of Music|Exclude Styles|Lyrics|Analyse du style)\s*:?\*\*\s*:?/gi, '### $1')
    .trim();
  const fences = text.match(/^\s*```/gm) || [];
  if (fences.length === 2 && /^\s*```/.test(text) && /\n\s*```\s*$/.test(text)) {
    text = text.replace(/^\s*```[a-z]*\s*\n/i, '').replace(/\n\s*```\s*$/i, '').trim();
  }
  return text;
}

/**
 * Lance un mode Analyse ou Transformation : chaîne de modèles, une seule relance
 * sur le même modèle si le pack est invalide, puis repli déterministe (le pack de
 * secours est toujours valide pour le validateur, mais marqué comme repli).
 */
export async function generateSunoStylePack(req: SunoModeRequest): Promise<SunoModeResult> {
  const { mode, llm } = req;
  const errors = validateSunoModeRequest(mode, req);
  if (errors.length) throw new Error(errors.join(' '));

  const target: SunoTransformTarget | null = req.targetId ? getSunoTransformTarget(req.targetId) : null;
  const system = mode === 'analyse' ? buildSunoAnalysisSystemInstruction() : buildSunoTransformSystemInstruction(target?.id);
  const webSearch = mode === 'analyse' ? req.webSearch !== false : false;
  const user = buildSunoModeUserPrompt(mode, req, webSearch);
  const models = req.models?.length ? req.models : ['auto'];
  const log: string[] = [];

  // Le copyright passe AVANT la conformité : un pack qui cite la référence est
  // nettoyé, puis validé. S'il reste une fuite, il y a relance.
  const refs = sunoReferenceLabels(req);
  const checkPack = (pack: SunoPack) => {
    const safe = guardPack(mode, req, pack);
    const copy = checkSunoCopyrightSafety(safe.pack, { references: refs, userLyrics: req.lyrics });
    const std = validateSunoPack(safe.pack, { instrumental: !!req.instrumental, mode, targetId: target?.id });
    return {
      ok: copy.errors.length === 0 && std.ok,
      errors: [...copy.errors, ...std.errors],
      warnings: [...copy.warnings, ...std.warnings],
      pack: safe.pack,
    };
  };

  for (const model of models) {
    let raw: string;
    try {
      raw = cleanSunoModeResponse(await llm({ model, system, user, signal: req.signal }));
    } catch (e) {
      if (req.signal?.aborted) throw new Error('Génération annulée.');
      log.push(`${model} : appel impossible → modèle suivant`);
      continue;
    }
    let parsed = parseSunoAnalysisPack(raw);
    let check = parsed ? checkPack(parsed.pack) : { ok: false, errors: ['Format Suno non respecté (Title / Style of Music / Exclude Styles / Lyrics).'], warnings: [] };
    if (parsed && check.ok) {
      const safe = guardPack(mode, req, parsed.pack);
      return {
        mode, pack: safe.pack, safety: safe.safety,
        lyricCraft: checkSunoLyricCraft(safe.pack.lyrics, { instrumental: !!req.instrumental }),
        analysis: parsed.analysis || fallbackAnalysis(mode, req),
        model, retried: false,
        check: { ok: check.ok, errors: check.errors, warnings: check.warnings },
        log, webSearch,
      };
    }
    log.push(`${model} : ${parsed ? 'pack hors règles' : 'format non respecté'}, une relance`);
    try {
      const fix = [
        user,
        '',
        'Ta réponse précédente ne respectait pas le format ou les règles :',
        ...check.errors.map((e) => `- ${e}`),
        ...check.warnings.map((w) => `- (à corriger aussi) ${w}`),
        '',
        'Réponse précédente :',
        raw,
        '',
        'Réécris le pack complet (analyse + Title + Style of Music + Exclude Styles + Lyrics) en respectant exactement le format.',
      ].join('\n');
      const raw2 = cleanSunoModeResponse(await llm({ model, system, user: fix, signal: req.signal }));
      const parsed2 = parseSunoAnalysisPack(raw2);
      if (parsed2) {
        const c2 = checkPack(parsed2.pack);
        if (c2.ok || c2.errors.length <= check.errors.length) {
          parsed = parsed2;
          check = c2;
        }
        if (check.ok) {
          const safe = guardPack(mode, req, parsed.pack);
          return {
            mode, pack: safe.pack, safety: safe.safety,
            lyricCraft: checkSunoLyricCraft(safe.pack.lyrics, { instrumental: !!req.instrumental }),
            analysis: parsed.analysis || fallbackAnalysis(mode, req),
            model, retried: true,
            check: { ok: check.ok, errors: check.errors, warnings: check.warnings },
            log, webSearch,
          };
        }
      }
    } catch {
      if (req.signal?.aborted) throw new Error('Génération annulée.');
      log.push(`${model} : relance impossible`);
    }
  }

  // Repli déterministe : on ne renvoie jamais un écran vide, et jamais un pack
  // qui citerait la référence.
  const fb = buildFallbackSunoModePack(mode, req);
  const safe = guardPack(mode, req, fb.pack);
  const check = validateSunoPack(safe.pack, { instrumental: !!req.instrumental, mode, targetId: target?.id });
  log.push('Aucun modèle n’a fourni un pack conforme : gabarit de secours renvoyé.');
  return {
    mode, pack: safe.pack, safety: safe.safety,
    lyricCraft: checkSunoLyricCraft(safe.pack.lyrics, { instrumental: !!req.instrumental }),
    analysis: fb.analysis, retried: false, check, log, webSearch,
  };
}

/** Texte prêt à coller dans Suno (Style + Exclude + Lyrics), sans markdown. */
export function sunoPackToText(pack: SunoPack, opts: { withTitle?: boolean } = {}): string {
  const parts = [
    opts.withTitle === false ? '' : `TITRE : ${pack.title}`,
    `STYLE OF MUSIC : ${pack.style}`,
    `EXCLUDE STYLES : ${pack.excludeStyles || 'none'}`,
    '',
    pack.lyrics,
  ];
  return parts.filter((p, i) => i === 3 || p).join('\n').trim();
}

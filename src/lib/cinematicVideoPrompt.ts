/**
 * « Prompt vidéo cinématographique (plan unique) » : instruction système imposée par Alex, validateur
 * déterministe et génération (gratuit d'abord, une seule relance si le format n'est pas respecté).
 * Module pur : le LLM est injecté (testable sans réseau). Le garde-fou de coût reste celui de la cascade serveur.
 */

/** Texte de l'instruction, intégré tel quel. */
export const CINEMATIC_SINGLE_SHOT_INSTRUCTION = `Tu dois générer un prompt multimédia cinématographique structuré exactement selon ce formalisme :
integrated_multimodal_description: [Shot 1] Description cinématographique détaillée d’un plan unique (durée approximative, type de plan, mouvement de caméra, environnement, action principale, détails visuels importants, expression et regard du sujet, éventuel dialogue synchronisé). Le dialogue éventuel doit être placé ainsi : (S1) <d>[Langue] Texte du dialogue.</d> et intégré naturellement dans l’action. Termine en précisant que la parole se synchronise aux lèvres et que le plan se termine proprement.
overall_soundscape: Liste claire et concise des sons diégétiques (ambiance, bruits d’environnement, actions, voix) qui doivent être présents pendant le plan.
non_diegetic_music: Description courte de la musique non-diégétique (instrument, caractère, évolution) qui accompagne le plan, si souhaitée. Indique si elle monte, se maintient ou s’éteint à la fin.
Règles :
- Un seul plan (single take).
- Style cinématographique et précis.
- Description visuelle riche mais fluide.
- Dialogue optionnel, toujours synchronisé.
- Rester dans le format exact ci-dessus, sans ajouter d’autres sections.`;

export const CINEMATIC_SECTIONS = ['integrated_multimodal_description', 'overall_soundscape', 'non_diegetic_music'] as const;

export function buildCinematicSystemInstruction(): string {
  return `${CINEMATIC_SINGLE_SHOT_INSTRUCTION}

Réponds uniquement par les trois lignes de sections, sans titre, sans markdown, sans bloc de code ni commentaire.`;
}

export const CINEMATIC_IMAGE_RULE = `Une image de référence est jointe : reprends fidèlement son sujet (apparence, tenue, traits), son look (lumière, couleurs, grain, optique), son décor et son style. Décris-les explicitement dans la description, sans écrire « sur l'image » ni « la photo ».`;

/** Mode « Idée → histoire complète » : plusieurs plans consécutifs, chacun au formalisme exact. */
export const CINEMATIC_STORY_RULES = `Mode HISTOIRE COMPLÈTE : à partir de l'idée, écris toute l'histoire de la vidéo (début, développement, chute) découpée en plans consécutifs.
- Chaque plan est un bloc complet au formalisme exact ci-dessus : integrated_multimodal_description (commençant par [Shot N]), puis overall_soundscape, puis non_diegetic_music.
- Numérote les plans dans l'ordre : [Shot 1], [Shot 2], [Shot 3]… ; chaque plan reste une prise unique (single take).
- Sépare les blocs par une ligne vide, sans titre ni commentaire.
- Garde exactement les mêmes personnages (nom, apparence, tenue, voix), le même décor et le même style visuel d'un plan à l'autre ; répète ces détails dans chaque plan pour qu'il soit autonome.
- Chaque description se termine en précisant que la parole se synchronise aux lèvres et que le plan se termine proprement.`;

export function buildCinematicStorySystemInstruction(shots?: number): string {
  return `${CINEMATIC_SINGLE_SHOT_INSTRUCTION.replace('- Un seul plan (single take).', '- Chaque plan est une prise unique (single take).')}

${CINEMATIC_STORY_RULES}
${shots ? `- Nombre de plans : ${shots}.` : '- Nombre de plans : entre 3 et 6 selon l\'idée.'}

Réponds uniquement par les blocs de plans, sans titre, sans markdown, sans bloc de code ni commentaire.`;
}

export function buildCinematicUserPrompt(request: string, o: { language?: string; dialogue?: string; hasImage?: boolean; story?: boolean } = {}): string {
  return [
    `${o.story ? 'Idée de la vidéo' : 'Idée du plan'} : ${request.trim()}`,
    o.hasImage ? CINEMATIC_IMAGE_RULE : '',
    o.dialogue?.trim() ? `Réplique à conserver mot pour mot : « ${o.dialogue.trim()} »` : '',
    `Langue du dialogue éventuel : ${o.language || 'Français'}.`,
  ].filter(Boolean).join('\n');
}

export interface CinematicCheck { ok: boolean; errors: string[] }

/** Retire les clôtures markdown / gras que les modèles ajoutent souvent, sans toucher au contenu. */
export function cleanCinematicText(raw: string): string {
  return (raw || '')
    .replace(/^\s*```[a-z]*\s*\n?/i, '')
    .replace(/\n?```\s*$/i, '')
    .replace(/\*\*(integrated_multimodal_description|overall_soundscape|non_diegetic_music)\s*:?\*\*\s*:?/g, '$1:')
    .trim();
}

export function validateCinematicPrompt(text: string, shot = 1): CinematicCheck {
  const errors: string[] = [];
  const t = text || '';
  const pos = CINEMATIC_SECTIONS.map((s) => {
    const re = new RegExp(`^\\s*${s}\\s*:`, 'gm');
    const hits = [...t.matchAll(re)];
    if (hits.length === 0) errors.push(`Section manquante : ${s}.`);
    if (hits.length > 1) errors.push(`Section en double : ${s}.`);
    return hits[0]?.index ?? -1;
  });
  if (pos.every((p) => p >= 0) && !(pos[0] < pos[1] && pos[1] < pos[2])) errors.push('Sections dans le désordre (attendu : description, soundscape, musique).');
  if (pos[0] > 0 && t.slice(0, pos[0]).trim()) errors.push('Texte en trop avant integrated_multimodal_description.');
  const extra = t.match(/^\s*([a-z][a-z_]{2,})\s*:/gm)?.map((m) => m.trim().replace(/:$/, '').trim()).filter((k) => !(CINEMATIC_SECTIONS as readonly string[]).includes(k)) ?? [];
  if (extra.length) errors.push(`Sections non autorisées : ${[...new Set(extra)].join(', ')}.`);
  const desc = pos[0] >= 0 ? t.slice(pos[0], pos[1] > pos[0] ? pos[1] : undefined) : '';
  if (desc && !new RegExp(`^\\s*integrated_multimodal_description\\s*:\\s*\\[Shot ${shot}\\]`).test(desc)) errors.push(`La description doit commencer par [Shot ${shot}].`);
  const otherShots = [...t.matchAll(/\[Shot\s*(\d+)\]/gi)].filter((m) => Number(m[1]) !== shot);
  if (otherShots.length) errors.push(`Un seul plan par bloc autorisé ([Shot ${shot}] uniquement).`);
  // Dialogue optionnel, mais s'il y en a, format strict.
  const dOpen = (t.match(/<d>/g) || []).length;
  const dClose = (t.match(/<\/d>/g) || []).length;
  if (dOpen !== dClose) errors.push('Balises de dialogue <d>…</d> déséquilibrées.');
  const good = t.match(/\(S\d+\)\s*<d>\[[^\]\n]+\]\s*[^<]+<\/d>/g) || [];
  if (dOpen > 0 && good.length !== dOpen) errors.push('Dialogue au mauvais format : attendu (S1) <d>[Langue] Texte du dialogue.</d>.');
  return { ok: errors.length === 0, errors };
}

/** Histoire multi-plans : chaque bloc doit passer le validateur du plan unique, numérotés 1, 2, 3… */
export function validateCinematicStory(text: string, minShots = 2): CinematicCheck {
  const t = (text || '').trim();
  const starts = [...t.matchAll(/^\s*integrated_multimodal_description\s*:/gm)].map((m) => m.index ?? 0);
  const errors: string[] = [];
  if (starts.length < minShots) errors.push(`Histoire trop courte : ${starts.length} plan(s), au moins ${minShots} attendus.`);
  if (starts.length && t.slice(0, starts[0]).trim()) errors.push('Texte en trop avant le premier plan.');
  starts.forEach((s, i) => {
    const block = t.slice(s, starts[i + 1] ?? t.length).trim();
    for (const e of validateCinematicPrompt(block, i + 1).errors) errors.push(`Plan ${i + 1} : ${e}`);
  });
  return { ok: errors.length === 0, errors };
}

/** Découpe une histoire validée en blocs (un par plan), pour copier/envoyer plan par plan. */
export function splitCinematicStory(text: string): string[] {
  const t = (text || '').trim();
  const starts = [...t.matchAll(/^\s*integrated_multimodal_description\s*:/gm)].map((m) => m.index ?? 0);
  return starts.map((s, i) => t.slice(s, starts[i + 1] ?? t.length).trim());
}

/** Modèles multimodaux gratuits essayés d'abord quand une image est jointe (Gemini free tier). */
export const CINEMATIC_FREE_VISION_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash'];

export function cinematicModelOrder(models: string[], hasImage: boolean): string[] {
  const base = models.length ? models : ['auto'];
  return hasImage ? [...new Set([...CINEMATIC_FREE_VISION_MODELS, ...base])] : base;
}

export type CinematicLlm = (a: { model: string; system: string; user: string; images?: string[]; signal?: AbortSignal }) => Promise<string>;

export interface CinematicResult { text: string; check: CinematicCheck; model?: string; retried: boolean; log: string[] }

/**
 * Essaie les modèles dans l'ordre (gratuits d'abord). Sur le premier modèle qui répond, une seule relance
 * (même modèle, erreurs jointes) si le format est faux. Pas d'autre essai payant : on rend le dernier texte, marqué non conforme.
 */
export async function generateCinematicPrompt(request: string, opt: { llm: CinematicLlm; models: string[]; language?: string; dialogue?: string; image?: string | null; mode?: 'shot' | 'story'; shots?: number; signal?: AbortSignal }): Promise<CinematicResult> {
  const req = (request || '').trim();
  if (!req) throw new Error(opt.mode === 'story' ? 'Décris ton idée de vidéo en quelques mots.' : 'Décris ton plan en quelques mots.');
  const story = opt.mode === 'story';
  const images = opt.image ? [opt.image] : undefined;
  const system = story ? buildCinematicStorySystemInstruction(opt.shots) : buildCinematicSystemInstruction();
  const user = buildCinematicUserPrompt(req, { ...opt, hasImage: !!images, story });
  const validate = (x: string) => (story ? validateCinematicStory(x) : validateCinematicPrompt(x));
  const llm: CinematicLlm = (a) => opt.llm(images ? { ...a, images } : a);
  const log: string[] = [];
  for (const model of cinematicModelOrder(opt.models, !!images)) {
    let raw: string;
    try {
      raw = cleanCinematicText(await llm({ model, system, user, signal: opt.signal }));
    } catch (e) {
      if (opt.signal?.aborted) throw new Error('Génération annulée.');
      log.push(`${model} : appel impossible → modèle suivant`);
      continue;
    }
    let check = validate(raw);
    if (check.ok) return { text: raw, check, model, retried: false, log };
    log.push(`${model} : format non respecté, une relance`);
    try {
      const fix = `${user}\n\nTa réponse précédente ne respectait pas le format :\n${check.errors.map((e) => `- ${e}`).join('\n')}\n\nRéponse précédente :\n${raw}\n\nRéécris-la en respectant exactement le formalisme.`;
      const raw2 = cleanCinematicText(await llm({ model, system, user: fix, signal: opt.signal }));
      const c2 = validate(raw2);
      if (c2.ok || c2.errors.length <= check.errors.length) { raw = raw2; check = c2; }
    } catch {
      if (opt.signal?.aborted) throw new Error('Génération annulée.');
    }
    return { text: raw, check, model, retried: true, log };
  }
  throw new Error('Aucun modèle disponible pour le moment. Réessaie dans un instant.');
}

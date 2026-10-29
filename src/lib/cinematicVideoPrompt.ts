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

export function buildCinematicUserPrompt(request: string, o: { language?: string; dialogue?: string } = {}): string {
  return [
    `Idée du plan : ${request.trim()}`,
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

export function validateCinematicPrompt(text: string): CinematicCheck {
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
  if (desc && !/^\s*integrated_multimodal_description\s*:\s*\[Shot 1\]/.test(desc)) errors.push('La description doit commencer par [Shot 1].');
  if (/\[Shot\s*[2-9]/i.test(t)) errors.push('Un seul plan autorisé ([Shot 1] uniquement).');
  // Dialogue optionnel, mais s'il y en a, format strict.
  const dOpen = (t.match(/<d>/g) || []).length;
  const dClose = (t.match(/<\/d>/g) || []).length;
  if (dOpen !== dClose) errors.push('Balises de dialogue <d>…</d> déséquilibrées.');
  const good = t.match(/\(S\d+\)\s*<d>\[[^\]\n]+\]\s*[^<]+<\/d>/g) || [];
  if (dOpen > 0 && good.length !== dOpen) errors.push('Dialogue au mauvais format : attendu (S1) <d>[Langue] Texte du dialogue.</d>.');
  return { ok: errors.length === 0, errors };
}

export type CinematicLlm = (a: { model: string; system: string; user: string; signal?: AbortSignal }) => Promise<string>;

export interface CinematicResult { text: string; check: CinematicCheck; model?: string; retried: boolean; log: string[] }

/**
 * Essaie les modèles dans l'ordre (gratuits d'abord). Sur le premier modèle qui répond, une seule relance
 * (même modèle, erreurs jointes) si le format est faux. Pas d'autre essai payant : on rend le dernier texte, marqué non conforme.
 */
export async function generateCinematicPrompt(request: string, opt: { llm: CinematicLlm; models: string[]; language?: string; dialogue?: string; signal?: AbortSignal }): Promise<CinematicResult> {
  const req = (request || '').trim();
  if (!req) throw new Error('Décris ton plan en quelques mots.');
  const system = buildCinematicSystemInstruction();
  const user = buildCinematicUserPrompt(req, opt);
  const log: string[] = [];
  for (const model of opt.models.length ? opt.models : ['auto']) {
    let raw: string;
    try {
      raw = cleanCinematicText(await opt.llm({ model, system, user, signal: opt.signal }));
    } catch (e) {
      if (opt.signal?.aborted) throw new Error('Génération annulée.');
      log.push(`${model} : appel impossible → modèle suivant`);
      continue;
    }
    let check = validateCinematicPrompt(raw);
    if (check.ok) return { text: raw, check, model, retried: false, log };
    log.push(`${model} : format non respecté, une relance`);
    try {
      const fix = `${user}\n\nTa réponse précédente ne respectait pas le format :\n${check.errors.map((e) => `- ${e}`).join('\n')}\n\nRéponse précédente :\n${raw}\n\nRéécris-la en respectant exactement le formalisme.`;
      const raw2 = cleanCinematicText(await opt.llm({ model, system, user: fix, signal: opt.signal }));
      const c2 = validateCinematicPrompt(raw2);
      if (c2.ok || c2.errors.length <= check.errors.length) { raw = raw2; check = c2; }
    } catch {
      if (opt.signal?.aborted) throw new Error('Génération annulée.');
    }
    return { text: raw, check, model, retried: true, log };
  }
  throw new Error('Aucun modèle disponible pour le moment. Réessaie dans un instant.');
}

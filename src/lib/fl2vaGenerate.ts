/**
 * Transforme une demande vidéo courte (n'importe quelle langue) en prompt MiniMax Hailuo H3 (FL2VA Pruned 20B).
 * Le modèle de langage ne renvoie qu'une spec JSON ; la structure est assemblée (`composeFl2vaPrompt`) puis vérifiée
 * (`validateFl2vaPrompt`) par du code déterministe. Échec → nouvelle tentative avec l'erreur → modèle suivant →
 * repli procédural explicitement marqué « dégradé ». Module pur : le LLM est injecté (testable sans réseau).
 */
import { extractJson } from './deck/json';
import {
  PromptCheck,
  buildFl2vaSpecSystemInstruction,
  composeFl2vaPrompt,
  extractVerbatimQuotes,
  fl2vaLanguageName,
  missingVerbatimQuotes,
  normalizeFl2vaText,
  parseFl2vaSpec,
  validateFl2vaPrompt,
  type Fl2vaSpec,
} from './promptStructures';

export type Fl2vaLlm = (a: { model: string; system: string; user: string; signal?: AbortSignal }) => Promise<string>;

export interface Fl2vaGenerateOptions {
  llm: Fl2vaLlm;
  /** Modèles essayés dans l'ordre (gratuits d'abord). */
  models: string[];
  hasReference?: boolean;
  /** Langue des répliques (« français », « fr », « English »…). Défaut : French. */
  language?: string;
  dialogue?: boolean;
  shots?: number;
  attemptsPerModel?: number;
  signal?: AbortSignal;
}

export interface Fl2vaGenerateResult {
  text: string;
  check: PromptCheck;
  spec?: Fl2vaSpec;
  /** Modèle ayant produit la spec (absent : texte déjà conforme ou repli procédural). */
  model?: string;
  source: 'already-compliant' | 'normalized' | 'llm' | 'fallback';
  /** true : repli procédural, à relire (la demande est reprise telle quelle, non traduite). */
  degraded: boolean;
  repairs: string[];
  log: string[];
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function buildFl2vaUserPrompt(request: string, o: Pick<Fl2vaGenerateOptions, 'hasReference' | 'language' | 'dialogue' | 'shots'>): string {
  const lang = fl2vaLanguageName(o.language || 'French');
  const quotes = extractVerbatimQuotes(request);
  return [
    `DEMANDE DE L'UTILISATEUR :\n${request.trim()}`,
    `Langue des répliques : ${lang}.`,
    o.hasReference ? 'Image de référence : oui (premier sujet = <Picture 1>).' : 'Image de référence : non.',
    o.dialogue === false ? 'Dialogues : non.' : 'Dialogues : oui.',
    `Nombre de plans : ${o.shots ?? 1}.`,
    quotes.length ? `À CONSERVER MOT POUR MOT (répliques ou textes à l'écran) :\n${quotes.map((q) => `- ${q}`).join('\n')}` : '',
    'Renvoie uniquement le JSON de la spec.',
  ].filter(Boolean).join('\n\n');
}

/** Repli sans modèle : structure correcte, contenu pauvre. La demande est reprise telle quelle (non traduite). */
export function fallbackFl2vaSpec(request: string, o: Pick<Fl2vaGenerateOptions, 'hasReference' | 'language' | 'dialogue'>): Fl2vaSpec {
  const lang = fl2vaLanguageName(o.language || 'French');
  const idea = clip(request.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim(), 400);
  const quotes = o.dialogue === false ? [] : extractVerbatimQuotes(request).filter((q) => q.split(/\s+/).length >= 2).slice(0, 2);
  const name = 'Hero';
  const beats: Fl2vaSpec['shots'][number]['beats'] = [];
  quotes.forEach((q, i) => {
    if (i > 0) beats.push({ action: 'The character reacts with a clear, readable change of expression and body language.' });
    beats.push({ dialogue: q, speaker: name, language: lang });
  });
  return {
    globalStyle: `Cinematic lighting, expressive animation${quotes.length ? `, precise ${lang} lip-sync` : ''}.`,
    subjects: [{
      name,
      appearance: `Main character, appearance faithful to the creator's request, kept identical in every frame. Creator's request (not translated): ${idea}`,
      keepStyle: 'original visual', gender: 'neutral', organ: 'lip', hasReference: !!o.hasReference,
    }],
    shots: [{
      scene: `A single continuous cinematic shot staged exactly as the creator describes. Creator's request (not translated): ${idea}. The camera frames the main character clearly, with readable action and consistent lighting.`,
      voices: quotes.length ? [{ speaker: name, language: lang, voice: 'clear, expressive voice' }] : [],
      beats,
      ending: 'The camera slowly pushes in toward the main character for a clear final close-up.',
    }],
    soundscape: `Natural ambient sound matching the setting, with synchronized sound effects for every visible action${quotes.length ? '; the voice is prominent, intelligible and synchronized with the character' : ''}.`,
    music: 'A short, subtle instrumental theme that follows the action and ends cleanly with the scene.',
  };
}

function judge(text: string, request: string, o: Fl2vaGenerateOptions): PromptCheck {
  const check = validateFl2vaPrompt(text, { hasReference: !!o.hasReference, dialogue: o.dialogue === false ? false : undefined });
  const missing = missingVerbatimQuotes(request, text);
  if (missing.length) check.errors.push(`Texte de la demande modifié ou absent (à conserver mot pour mot) : ${missing.map((m) => `« ${clip(m, 60)} »`).join(', ')}.`);
  return { ok: check.errors.length === 0, errors: check.errors, warnings: check.warnings };
}

export async function generateFl2vaPrompt(request: string, opt: Fl2vaGenerateOptions): Promise<Fl2vaGenerateResult> {
  const log: string[] = [];
  const req = (request || '').trim();
  if (!req) throw new Error('Décris ta scène en quelques mots.');
  const checkOpts = { hasReference: !!opt.hasReference, dialogue: opt.dialogue === false ? false : undefined, language: opt.language } as const;

  // 1. Déjà au bon format (ou presque) : aucun appel de modèle.
  if (/#!PROMPT!|subject_definitions:/.test(req)) {
    const direct = validateFl2vaPrompt(req, { hasReference: opt.hasReference, dialogue: checkOpts.dialogue });
    if (direct.ok) return { text: req, check: direct, source: 'already-compliant', degraded: false, repairs: [], log: ['Le texte respecte déjà le formalisme : aucun appel de modèle.'] };
    const n = normalizeFl2vaText(req, { hasReference: opt.hasReference, dialogue: checkOpts.dialogue, language: opt.language });
    if (n.check.ok) return { text: n.text, check: n.check, source: 'normalized', degraded: false, repairs: n.repairs, log: [`Réparé sans modèle : ${n.repairs.join(', ') || 'mise en forme'}.`] };
    log.push(`Texte au format partiel non réparable sans modèle (${clip(n.check.errors[0] || '', 100)}).`);
  }

  // 2. Modèles gratuits d'abord : spec JSON → composition → validation.
  const system = buildFl2vaSpecSystemInstruction({ hasReference: opt.hasReference, language: opt.language, dialogue: opt.dialogue, shots: opt.shots });
  const baseUser = buildFl2vaUserPrompt(req, opt);
  const per = Math.max(1, opt.attemptsPerModel ?? 2);
  const models = opt.models.length ? opt.models : ['auto'];
  for (const model of models) {
    let user = baseUser;
    for (let a = 0; a < per; a++) {
      if (opt.signal?.aborted) throw new Error('Génération annulée.');
      let raw: string;
      try {
        raw = await opt.llm({ model, system, user, signal: opt.signal });
      } catch (e) {
        if (opt.signal?.aborted) throw new Error('Génération annulée.');
        log.push(`${model} : appel impossible (${clip((e as Error).message, 120)}) → modèle suivant`);
        break;
      }
      let problem = '';
      try {
        // Un modèle qui répond directement au bon format est accepté après normalisation (jamais sans validation).
        if (/#!PROMPT!/.test(raw) && !/^\s*[{`]/.test(raw)) {
          const n = normalizeFl2vaText(raw, { hasReference: opt.hasReference, dialogue: checkOpts.dialogue, language: opt.language });
          const c = judge(n.text, req, opt);
          if (c.ok) return { text: n.text, check: c, source: 'normalized', model, degraded: false, repairs: n.repairs, log: [...log, `${model} : texte formalisé directement, normalisé (${n.repairs.join(', ') || 'rien à réparer'})`] };
          throw new Error(c.errors.slice(0, 4).join(' ; '));
        }
        const { value } = extractJson(raw);
        const parsed = parseFl2vaSpec(value, { hasReference: opt.hasReference, language: opt.language, dialogue: opt.dialogue });
        const text = composeFl2vaPrompt(parsed.spec);
        const c = judge(text, req, opt);
        if (!c.ok) throw new Error(c.errors.slice(0, 5).join(' ; '));
        if (a > 0 || log.length) log.push(`${model} : spec valide après correction`);
        return { text, check: { ...c, warnings: [...c.warnings, ...parsed.warnings] }, spec: parsed.spec, model, source: 'llm', degraded: false, repairs: [], log };
      } catch (e) {
        problem = clip((e as Error).message, 400);
      }
      log.push(`${model} : sortie invalide (${clip(problem, 160)})${a + 1 < per ? ' → nouvelle tentative avec le message d\'erreur' : ' → modèle suivant'}`);
      user = `${baseUser}\n\nTA RÉPONSE PRÉCÉDENTE ÉTAIT INVALIDE : ${problem}\nRenvoie uniquement le JSON de la spec, corrigé et complet.`;
    }
  }

  // 3. Repli procédural : structure garantie, contenu minimal, signalé.
  const spec = fallbackFl2vaSpec(req, opt);
  const text = composeFl2vaPrompt(spec);
  const check = validateFl2vaPrompt(text, { hasReference: opt.hasReference, dialogue: checkOpts.dialogue });
  log.push('Aucun modèle n\'a renvoyé de spec exploitable : repli procédural (à relire, demande non traduite).');
  return { text, check: { ...check, warnings: [...check.warnings, 'Repli procédural : relire et enrichir la scène.'] }, spec, source: 'fallback', degraded: true, repairs: [], log };
}

import { extractJson } from './json';
import {
  degradedSlide,
  enforceNarrative,
  normalizeSlide,
  parseOutline,
  type Outline,
  type OutlineItem,
} from './schema';
import { IMAGE_LAYOUTS, imageDims } from './layouts';
import { outlineSystemPrompt, outlineUserPrompt, repairSuffix, slideSystemPrompt, slideUserPrompt, type Tone } from './prompts';
import { clip } from './text';
import type { Deck, DeckSlide, ThemeId } from './types';

// ---------------------------------------------------------------------------
// Adaptateurs injectés (le moteur ne connaît ni fetch, ni clés, ni navigateur)
// ---------------------------------------------------------------------------

export interface LlmRequest {
  model: string;
  system: string;
  user: string;
  signal?: AbortSignal;
}
/** Appelle un modèle de texte et renvoie sa réponse brute. Doit lever en cas d'échec (quota, réseau…). */
export type DeckLlm = (req: LlmRequest) => Promise<string>;

export interface ImageRequest {
  prompt: string;
  width: number;
  height: number;
  signal?: AbortSignal;
}
export interface ImageResult {
  /** Data URL PNG ou JPEG. */
  data: string;
  provider: string;
  free: boolean;
}
/** Génère une image via la chaîne gratuite en premier. Doit lever si rien n'est disponible. */
export type DeckImageFn = (req: ImageRequest) => Promise<ImageResult>;

export interface GenerationEvent {
  stage: 'outline' | 'slides' | 'images' | 'done';
  done: number;
  total: number;
  message: string;
}

export interface GenerateOptions {
  llm: DeckLlm;
  /** Chaîne de modèles : on essaie le premier, puis on passe au suivant en cas d'échec. */
  models: string[];
  signal?: AbortSignal;
  onProgress?: (e: GenerationEvent) => void;
  /** Tentatives par modèle (la 2e renvoie l'erreur de validation au modèle). */
  attemptsPerModel?: number;
}

export class DeckGenerationError extends Error {
  log: string[];
  constructor(message: string, log: string[]) {
    super(message);
    this.name = 'DeckGenerationError';
    this.log = log;
  }
}

// ---------------------------------------------------------------------------
// Appel JSON avec réparation automatique : retry avec le message d'erreur, puis modèle suivant
// ---------------------------------------------------------------------------

export interface JsonCallResult<T> {
  value: T;
  model: string;
  attempts: number;
  log: string[];
}

export async function callJsonWithRecovery<T>(o: {
  llm: DeckLlm;
  models: string[];
  system: string;
  user: string;
  validate: (raw: unknown) => T;
  signal?: AbortSignal;
  attemptsPerModel?: number;
}): Promise<JsonCallResult<T>> {
  const log: string[] = [];
  const per = Math.max(1, o.attemptsPerModel ?? 2);
  const models = o.models.length ? o.models : ['auto'];
  let attempts = 0;
  for (const model of models) {
    let user = o.user;
    for (let a = 0; a < per; a++) {
      if (o.signal?.aborted) throw new DeckGenerationError('Génération annulée.', log);
      attempts++;
      let raw: string;
      try {
        raw = await o.llm({ model, system: o.system, user, signal: o.signal });
      } catch (e) {
        if (o.signal?.aborted) throw new DeckGenerationError('Génération annulée.', log);
        log.push(`${model} : appel impossible (${clip((e as Error).message, 120)}) → modèle suivant`);
        break; // quota / réseau : inutile de réessayer le même modèle
      }
      try {
        const { value } = extractJson(raw);
        const checked = o.validate(value);
        if (a > 0 || log.length) log.push(`${model} : réponse valide après correction`);
        return { value: checked, model, attempts, log };
      } catch (e) {
        const msg = clip((e as Error).message, 220);
        log.push(`${model} : JSON/structure invalide (${msg})${a + 1 < per ? ' → nouvelle tentative avec le message d\'erreur' : ' → modèle suivant'}`);
        user = o.user + repairSuffix(msg);
      }
    }
  }
  throw new DeckGenerationError('Aucun modèle n\'a renvoyé de réponse exploitable.', log);
}

// ---------------------------------------------------------------------------
// Étape 1 : le plan
// ---------------------------------------------------------------------------

export interface OutlineInput {
  topic: string;
  slideCount: number;
  tone: Tone;
  language: string;
  sourceText?: string;
  audience?: string;
  withImages: boolean;
}

export async function generateOutline(input: OutlineInput, opt: GenerateOptions): Promise<{ outline: Outline; model: string; log: string[] }> {
  opt.onProgress?.({ stage: 'outline', done: 0, total: 1, message: 'Création du plan…' });
  const count = Math.min(15, Math.max(4, input.slideCount));
  const res = await callJsonWithRecovery<Outline>({
    llm: opt.llm,
    models: opt.models,
    system: outlineSystemPrompt(),
    user: outlineUserPrompt({ ...input, slideCount: count }),
    attemptsPerModel: opt.attemptsPerModel,
    signal: opt.signal,
    validate: (raw) => {
      const { outline } = parseOutline(raw);
      if (outline.slides.length < Math.min(4, count)) throw new Error(`Le plan doit contenir ${count} slides (reçu ${outline.slides.length}).`);
      return outline;
    },
  });
  let outline = enforceNarrative(res.value, count);
  outline = {
    ...outline,
    slides: outline.slides.map((s) => {
      if (!input.withImages) return { ...s, imagePrompt: undefined };
      // Un image_split sans prompt reçoit un prompt neutre tiré de son titre (la slide perd sinon son visuel).
      if (s.layout === 'image_split' && !s.imagePrompt) return { ...s, imagePrompt: `Editorial illustration for a presentation slide about: ${s.title}` };
      return s;
    }),
  };
  opt.onProgress?.({ stage: 'outline', done: 1, total: 1, message: 'Plan prêt' });
  return { outline, model: res.model, log: res.log };
}

// ---------------------------------------------------------------------------
// Étape 2 : le contenu de chaque slide
// ---------------------------------------------------------------------------

export interface SlideInput {
  deckTitle: string;
  outline: Outline;
  index: number;
  tone: Tone;
  language: string;
  sourceText?: string;
  userInstruction?: string;
  previous?: DeckSlide;
}

export async function generateSlideContent(input: SlideInput, opt: GenerateOptions): Promise<{ slide: DeckSlide; model?: string; log: string[] }> {
  const item = input.outline.slides[input.index];
  try {
    const res = await callJsonWithRecovery<DeckSlide>({
      llm: opt.llm,
      models: opt.models,
      system: slideSystemPrompt(),
      user: slideUserPrompt({
        deckTitle: input.deckTitle,
        item,
        index: input.index,
        total: input.outline.slides.length,
        outlineTitles: input.outline.slides.map((s) => clip(s.title, 50)),
        tone: input.tone,
        language: input.language,
        sourceText: input.sourceText,
        userInstruction: input.userInstruction,
        previous: input.previous ? clip(JSON.stringify({ title: input.previous.title, bullets: input.previous.bullets, columns: input.previous.columns }), 700) : undefined,
      }),
      attemptsPerModel: opt.attemptsPerModel,
      signal: opt.signal,
      validate: (raw) => {
        const r = normalizeSlide(raw, item.layout);
        if (!r.slide) throw new Error(r.errors.join(' ; '));
        return r.slide;
      },
    });
    const slide = res.value;
    if (item.imagePrompt && IMAGE_LAYOUTS.includes(slide.layout)) slide.image = { prompt: item.imagePrompt, status: 'pending' };
    return { slide, model: res.model, log: res.log };
  } catch (e) {
    if (e instanceof DeckGenerationError && /annulée/.test(e.message)) throw e;
    const log = e instanceof DeckGenerationError ? e.log : [(e as Error).message];
    // Dernier recours : version simplifiée construite uniquement avec le message clé du plan (aucun chiffre inventé).
    const slide = degradedSlide(item, log[log.length - 1] || 'échec du modèle');
    if (item.imagePrompt && IMAGE_LAYOUTS.includes(slide.layout)) slide.image = { prompt: item.imagePrompt, status: 'pending' };
    return { slide, log };
  }
}

// ---------------------------------------------------------------------------
// Images (chaîne gratuite en premier ; abandon propre, jamais d'image factice)
// ---------------------------------------------------------------------------

const STYLE_SUFFIX = 'modern editorial illustration, clean composition, soft lighting, no text, no letters, no logos, no watermark';

export async function attachImages(slides: DeckSlide[], imageFn: DeckImageFn | undefined, opt: { max?: number; signal?: AbortSignal; onProgress?: GenerateOptions['onProgress'] } = {}): Promise<DeckSlide[]> {
  const max = opt.max ?? 4;
  const targets = slides
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.image?.prompt && IMAGE_LAYOUTS.includes(s.layout) && s.image.status === 'pending')
    .sort((a, b) => IMAGE_LAYOUTS.indexOf(a.s.layout) - IMAGE_LAYOUTS.indexOf(b.s.layout))
    .slice(0, max);
  const out = slides.map((s) => ({ ...s, image: s.image ? { ...s.image } : undefined }));
  // Les slides à image au-delà du plafond sont marquées « ignorées » (quota gratuit préservé).
  out.forEach((s, i) => {
    if (s.image?.status === 'pending' && !targets.some((t) => t.i === i)) s.image = { ...s.image, status: 'skipped', reason: 'Limite d\'images atteinte (quota gratuit préservé).' };
  });
  if (!imageFn) {
    targets.forEach(({ i }) => (out[i].image = { ...out[i].image!, status: 'skipped', reason: 'Génération d\'images non disponible.' }));
    return out;
  }
  let done = 0;
  let stop = false;
  for (const { i } of targets) {
    const slide = out[i];
    const dims = imageDims(slide.layout)!;
    opt.onProgress?.({ stage: 'images', done, total: targets.length, message: `Image ${done + 1}/${targets.length}…` });
    if (stop || opt.signal?.aborted) {
      slide.image = { ...slide.image!, status: 'skipped', reason: 'Génération interrompue.' };
      continue;
    }
    try {
      const r = await imageFn({ prompt: `${slide.image!.prompt}. ${STYLE_SUFFIX}`, width: dims.width, height: dims.height, signal: opt.signal });
      slide.image = { ...slide.image!, status: 'ok', data: r.data, provider: r.provider, free: r.free, alt: slide.image!.alt || slide.title };
    } catch (e) {
      const msg = clip((e as Error).message || 'indisponible', 140);
      slide.image = { ...slide.image!, status: 'failed', reason: msg };
      // Quota ou clé manquante : inutile d'insister sur les images suivantes.
      if (/quota|429|limite|limit|aucun|cl[ée]|key|indisponible|unavailable/i.test(msg)) stop = true;
    }
    done++;
  }
  opt.onProgress?.({ stage: 'images', done, total: targets.length, message: 'Images terminées' });
  return out;
}

// ---------------------------------------------------------------------------
// Assemblage du deck
// ---------------------------------------------------------------------------

export interface BuildInput {
  topic: string;
  slideCount: number;
  tone: Tone;
  language: string;
  theme: ThemeId;
  sourceText?: string;
  audience?: string;
  author?: string;
  withImages: boolean;
  maxImages?: number;
}

export interface BuildResult {
  deck: Deck;
  outline: Outline;
  log: string[];
  degradedCount: number;
}

async function pool<T, R>(items: T[], size: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}

/** Remplit l'agenda à partir des titres réels du plan (aucun appel modèle, donc jamais faux). */
export function fillAgenda(slides: DeckSlide[]): DeckSlide[] {
  const sections = slides.filter((s) => s.layout === 'section').map((s) => s.title);
  const content = slides.filter((s) => !['cover', 'agenda', 'closing', 'section', 'sources'].includes(s.layout)).map((s) => s.title);
  const items = (sections.length >= 3 ? sections : content).slice(0, 8).map((t) => clip(t, 80));
  return slides.map((s) => (s.layout === 'agenda' ? { ...s, bullets: items } : s));
}

/** Ajoute une slide « Sources » listant les sources réellement renseignées (hors « Estimation à vérifier »). */
export function appendSources(slides: DeckSlide[], language: string): DeckSlide[] {
  const norm = (s: string) => s.replace(/^\s*sources?\s*[:：]\s*/i, '').replace(/[\s.]+$/, '').trim();
  const seen = new Set<string>();
  const real: string[] = [];
  for (const raw of slides.map((s) => s.source)) {
    if (!raw || /estimation/i.test(raw)) continue;
    const n = norm(raw);
    const key = n.toLowerCase().replace(/[«»"'’\s]/g, '');
    if (seen.has(key)) continue;
    seen.add(key);
    real.push(n);
  }
  const estimated = slides.some((s) => s.source && /estimation/i.test(s.source));
  if (real.length === 0 && !estimated) return slides;
  const bullets = [...real.map((s) => clip(s, 110))];
  if (estimated) bullets.push(language.startsWith('en') ? 'Some figures are estimates to be verified before use.' : 'Certains chiffres sont des estimations à vérifier avant usage.');
  const sources: DeckSlide = { layout: 'sources', title: language.startsWith('en') ? 'Sources' : 'Sources et réserves', bullets, notes: language.startsWith('en') ? 'List of sources used in this deck.' : 'Liste des sources citées dans la présentation.' };
  const last = slides[slides.length - 1];
  return last?.layout === 'closing' ? [...slides.slice(0, -1), last, sources] : [...slides, sources];
}

export async function buildDeckFromOutline(outline: Outline, input: BuildInput, opt: GenerateOptions & { imageFn?: DeckImageFn }): Promise<BuildResult> {
  const log: string[] = [];
  let finished = 0;
  const total = outline.slides.length;
  opt.onProgress?.({ stage: 'slides', done: 0, total, message: 'Rédaction des slides…' });
  const results = await pool(outline.slides, 2, async (_item, index) => {
    const r = await generateSlideContent({ deckTitle: outline.title, outline, index, tone: input.tone, language: input.language, sourceText: input.sourceText }, opt);
    finished++;
    opt.onProgress?.({ stage: 'slides', done: finished, total, message: `Slide ${finished}/${total}` });
    r.log.forEach((l) => log.push(`slide ${index + 1} — ${l}`));
    return r;
  });
  let slides = results.map((r) => r.slide);
  const degradedCount = slides.filter((s) => s.degraded).length;
  slides = fillAgenda(slides);
  slides = await attachImages(slides, input.withImages ? opt.imageFn : undefined, { max: input.maxImages ?? 4, signal: opt.signal, onProgress: opt.onProgress });
  if (!input.withImages) slides = slides.map((s) => ({ ...s, image: undefined }));
  slides = appendSources(slides, input.language);
  const deck: Deck = {
    title: outline.title,
    subtitle: outline.subtitle,
    author: input.author,
    language: input.language,
    theme: input.theme,
    slides,
    createdAt: new Date().toISOString(),
  };
  opt.onProgress?.({ stage: 'done', done: total, total, message: 'Présentation prête' });
  return { deck, outline, log, degradedCount };
}

/** Régénère une seule slide (instruction libre de l'utilisateur), en conservant le reste du deck. */
export async function regenerateSlide(deck: Deck, index: number, instruction: string, input: { tone: Tone; sourceText?: string; layout?: DeckSlide['layout'] }, opt: GenerateOptions & { imageFn?: DeckImageFn }): Promise<DeckSlide> {
  const current = deck.slides[index];
  const layout = input.layout ?? current.layout;
  const outline: Outline = {
    title: deck.title,
    subtitle: deck.subtitle,
    slides: deck.slides.map((s): OutlineItem => ({ title: s.title, layout: s.layout, keyMessage: s.notes ? clip(s.notes, 200) : s.title })),
  };
  outline.slides[index] = { ...outline.slides[index], layout, imagePrompt: current.image?.prompt };
  const r = await generateSlideContent({ deckTitle: deck.title, outline, index, tone: input.tone, language: deck.language, sourceText: input.sourceText, userInstruction: instruction, previous: current }, opt);
  let slide = r.slide;
  if (current.image?.status === 'ok' && current.image.data && slide.image && slide.layout === current.layout) slide = { ...slide, image: current.image };
  else if (slide.image?.status === 'pending' && opt.imageFn) slide = (await attachImages([slide], opt.imageFn, { max: 1, signal: opt.signal }))[0];
  if (slide.layout === 'agenda') slide = fillAgenda(deck.slides.map((s, i) => (i === index ? slide : s)))[index];
  return slide;
}

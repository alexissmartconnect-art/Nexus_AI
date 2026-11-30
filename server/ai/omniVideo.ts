/**
 * Gemini Omni Flash (remplaçant de Veo dans l'API Gemini, arrêté le 22/10/2026) : génération vidéo par clip.
 * Doc officielle : https://ai.google.dev/gemini-api/docs/omni (relevé du 30/11/2026).
 *
 * Capacités RÉELLEMENT exposées ici (toutes documentées) :
 *  - texte → vidéo, audio natif inclus ;
 *  - image → vidéo (1 image) et références de sujet (jusqu'à 6 images) ;
 *  - interpolation première / dernière image (2 images, 3 à 10 s) ;
 *  - format 16:9 ou 9:16 ; durée 3 à 15 s (défaut API 10 s) ; résolution 360p, 720p (défaut), 1080p, 4K (suréchantillonnés).
 * Non exposé volontairement : l'édition multi-tour et l'extension exigent `store: true` (conservation 7 jours chez Google),
 * incompatible avec la règle « no-store » de Nexus ; l'édition de vidéos importées n'est pas disponible dans l'EEE.
 *
 * Confidentialité : clé Gemini de l'utilisateur uniquement (BYOK, jamais la clé serveur), `store: false`, et pour 1080p/4K
 * (livraison par URI) le fichier est supprimé chez Google juste après téléchargement. Les vidéos ne sont gardées
 * qu'en mémoire, 1 h, accessibles uniquement à leur propriétaire (uid).
 */
import { randomBytes } from 'node:crypto';
import { providerApiBase } from '../config/providerUrls';
import { callGeminiWithModelReplacement, type GeminiModelDirectory } from './modelResolver';
import {
  GEMINI_VIDEO_MODELS, geminiVideoCostUsd, geminiVideoRealCostUsd, type GeminiVideoResolution,
} from '../../src/lib/geminiOfficialPricing';

export const OMNI_DOC_URL = 'https://ai.google.dev/gemini-api/docs/omni';
export const OMNI_SPEND_URL = 'https://ai.studio/spend';
export const OMNI_RESOLUTIONS: readonly GeminiVideoResolution[] = ['360p', '720p', '1080p', '4k'];
export const OMNI_ASPECTS = ['16:9', '9:16'] as const;
export type OmniAspect = (typeof OMNI_ASPECTS)[number];
export const OMNI_MAX_IMAGES = 6;
/** Taille max d'une image envoyée (base64 décodé). */
export const OMNI_MAX_IMAGE_BYTES = 7 * 1024 * 1024;

export type OmniMode = 'text' | 'image' | 'frames' | 'reference';

export interface OmniOptions {
  model: string;
  prompt: string;
  seconds: number;
  resolution: GeminiVideoResolution;
  aspectRatio: OmniAspect;
  mode: OmniMode;
  images: Array<{ mimeType: string; data: string }>;
}

export type OmniErrorCode = 'BAD_OPTION' | 'QUOTA' | 'SPEND_CAP' | 'PAID_TIER' | 'AUTH' | 'SAFETY' | 'MODEL_GONE' | 'PRICE_UNKNOWN' | 'UPSTREAM' | 'TIMEOUT' | 'EMPTY';

export class OmniVideoError extends Error {
  constructor(readonly code: OmniErrorCode, message: string, readonly status = 502) {
    super(message);
    this.name = 'OmniVideoError';
  }
}

const DATA_URL = /^data:(image\/(?:png|jpe?g|webp));base64,([A-Za-z0-9+/=\s]+)$/i;

/** Lecture stricte des options (bornes de la doc officielle). Lève OmniVideoError('BAD_OPTION') en français. */
export function parseOmniOptions(body: any, defaultModel = 'gemini-omni-1.2-flash'): OmniOptions {
  const bad = (m: string) => new OmniVideoError('BAD_OPTION', m, 400);
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  if (!prompt) throw bad('Le prompt est obligatoire.');
  if (prompt.length > 4000) throw bad('Prompt trop long (4 000 caractères max).');
  const model = typeof body?.model === 'string' && body.model.trim() ? body.model.trim().replace(/^(?:gemini|google|models)[:/]/, '').slice(0, 80) : defaultModel;
  if (!/^[a-z0-9][a-z0-9.\-]*$/i.test(model)) throw bad('Modèle vidéo invalide.');
  const info = GEMINI_VIDEO_MODELS[model];
  if (info && !info.clip) throw bad(`${info.label} est un monde interactif en temps réel, pas un générateur de clip.`);
  const resolution = String(body?.resolution || '720p').toLowerCase() as GeminiVideoResolution;
  if (!OMNI_RESOLUTIONS.includes(resolution)) throw bad('Résolution invalide (360p, 720p, 1080p ou 4K).');
  const aspectRatio = String(body?.aspectRatio || '16:9') as OmniAspect;
  if (!OMNI_ASPECTS.includes(aspectRatio)) throw bad('Format invalide : Omni accepte 16:9 (paysage) ou 9:16 (vertical).');
  const raw = Array.isArray(body?.images) ? body.images : [];
  if (raw.length > OMNI_MAX_IMAGES) throw bad(`6 images maximum (${raw.length} reçues).`);
  const images = raw.map((v: unknown, i: number) => {
    const m = typeof v === 'string' ? DATA_URL.exec(v.trim()) : null;
    if (!m) throw bad(`Image ${i + 1} : format non pris en charge (PNG, JPEG ou WEBP en data URL).`);
    const data = m[2].replace(/\s+/g, '');
    if (Math.floor((data.length * 3) / 4) > OMNI_MAX_IMAGE_BYTES) throw bad(`Image ${i + 1} trop lourde (7 Mo max).`);
    return { mimeType: m[1].toLowerCase().replace('jpg', 'jpeg'), data };
  });
  let mode: OmniMode = ['text', 'image', 'frames', 'reference'].includes(body?.mode) ? body.mode : images.length === 0 ? 'text' : images.length === 1 ? 'image' : 'reference';
  if (mode === 'text' && images.length) mode = images.length === 1 ? 'image' : 'reference';
  if (mode !== 'text' && images.length === 0) throw bad('Ajoute au moins une image pour ce mode.');
  if (mode === 'frames' && images.length !== 2) throw bad('Première + dernière image : exactement 2 images.');
  const seconds = Number(body?.seconds ?? 8);
  const maxSec = mode === 'frames' ? 10 : info?.maxSeconds ?? 15;
  const minSec = info?.minSeconds ?? 3;
  if (!Number.isInteger(seconds) || seconds < minSec || seconds > maxSec) {
    throw bad(`Durée invalide : ${minSec} à ${maxSec} s${mode === 'frames' ? ' avec première + dernière image' : ''}.`);
  }
  return { model, prompt, seconds, resolution, aspectRatio, mode, images };
}

/** Phrase ajoutée au prompt pour guider l'usage des images (la doc recommande le langage naturel, pas de balises). */
function modeHint(mode: OmniMode): string {
  if (mode === 'image') return 'Use the provided image as the starting frame and bring it to life.';
  if (mode === 'frames') return 'The first image is the first frame and the second image is the last frame; animate a smooth transition between them.';
  if (mode === 'reference') return 'Keep the subjects, products and style shown in the reference images consistent.';
  return '';
}

/** Corps POST /v1beta/interactions (store: false = rien n'est conservé chez Google après la réponse). */
export function buildOmniBody(o: OmniOptions, model = o.model): Record<string, unknown> {
  const hint = modeHint(o.mode);
  const text = hint ? `${o.prompt}\n\n${hint}` : o.prompt;
  const input = o.images.length
    ? [...o.images.map((img) => ({ type: 'image', data: img.data, mime_type: img.mimeType })), { type: 'text', text }]
    : text;
  return {
    model,
    store: false,
    input,
    response_format: {
      type: 'video',
      // > 720p : plus de 4 Mo, la doc recommande la livraison par URI.
      delivery: o.resolution === '1080p' || o.resolution === '4k' ? 'uri' : 'inline',
      duration: `${o.seconds}s`,
      aspect_ratio: o.aspectRatio,
      resolution: o.resolution,
    },
  };
}

export interface OmniUsage { inputTokens?: number; outputTokens?: number; thoughtTokens?: number; totalTokens?: number; reported: boolean }

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** Vidéo + jetons d'une réponse Interactions (REST : steps[].content[] de type « video »). */
export function extractOmniVideo(json: any): { data?: string; uri?: string; mimeType: string; usage: OmniUsage; model?: string } {
  const contents: any[] = [];
  for (const step of Array.isArray(json?.steps) ? json.steps : []) for (const c of Array.isArray(step?.content) ? step.content : []) contents.push(c);
  for (const c of Array.isArray(json?.outputs) ? json.outputs : []) contents.push(c);
  if (json?.output_video) contents.push({ type: 'video', ...json.output_video });
  const video = contents.find((c) => c?.type === 'video' && (typeof c.data === 'string' || typeof c.uri === 'string'));
  const u = json?.usage ?? {};
  const usage: OmniUsage = {
    inputTokens: n(u.total_input_tokens), outputTokens: n(u.total_output_tokens), thoughtTokens: n(u.total_thought_tokens), totalTokens: n(u.total_tokens),
    reported: n(u.total_output_tokens) !== undefined,
  };
  return { data: video?.data, uri: video?.uri, mimeType: typeof video?.mime_type === 'string' ? video.mime_type : 'video/mp4', usage, model: typeof json?.model === 'string' ? json.model : undefined };
}

/** Erreur fournisseur → message clair en français (jamais le corps brut, qui peut contenir des identifiants). */
export function mapOmniError(status: number, message: string): OmniVideoError {
  const m = String(message || '');
  if (status === 401 || /API key not valid|API_KEY_INVALID|unauthenticated/i.test(m)) {
    return new OmniVideoError('AUTH', 'Clé Gemini refusée par Google : vérifie-la dans ton Coffre d’API.', 401);
  }
  if (/spend(?:ing)?\s*cap|spend limit|budget/i.test(m)) {
    return new OmniVideoError('SPEND_CAP', `Plafond de dépenses Gemini atteint : relève-le sur ${OMNI_SPEND_URL} puis relance. Rien n’a été généré.`, 402);
  }
  if (/free tier|not available on the free|billing|requires a paid/i.test(m) || (status === 403 && /permission|tier/i.test(m))) {
    return new OmniVideoError('PAID_TIER', `Gemini Omni n’existe que sur le palier payant : active la facturation de ta clé (${OMNI_SPEND_URL}).`, 402);
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(m)) {
    return new OmniVideoError('QUOTA', `Quota Gemini dépassé pour l’instant. Réessaie dans quelques minutes ou vérifie tes limites sur ${OMNI_SPEND_URL}.`, 429);
  }
  if (/safety|blocked|policy|prohibited|responsible ai/i.test(m)) {
    return new OmniVideoError('SAFETY', 'Google a bloqué ce prompt ou cette image (filtres de sécurité). Reformule sans personne réelle reconnaissable ni contenu sensible.', 422);
  }
  if (status === 404) return new OmniVideoError('MODEL_GONE', 'Modèle vidéo introuvable chez Google (retiré ou renommé).', 404);
  if (status === 400) return new OmniVideoError('BAD_OPTION', `Paramètre refusé par Google : ${m.replace(/\s+/g, ' ').slice(0, 160)}`, 400);
  return new OmniVideoError('UPSTREAM', `Google n’a pas pu générer la vidéo (HTTP ${status || '—'}). Rien d’autre n’a été relancé.`, 502);
}

class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

async function googleJson(fetchImpl: typeof fetch, url: string, apiKey: string, body: unknown, timeoutMs: number): Promise<any> {
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey, 'Cache-Control': 'no-store' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    if ((e as any)?.name === 'TimeoutError' || (e as any)?.name === 'AbortError') throw new OmniVideoError('TIMEOUT', 'Google met trop longtemps à rendre la vidéo (délai dépassé). Si elle a été facturée, le coût apparaîtra sur ai.studio/spend.', 504);
    throw new OmniVideoError('UPSTREAM', 'Google injoignable (réseau). Rien n’a été généré.', 502);
  }
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* corps non JSON */ }
  if (!res.ok) throw new HttpError(res.status, String(json?.error?.message || json?.message || text || '').slice(0, 600));
  return json;
}

/** Livraison URI (1080p/4K) : attente ACTIVE, téléchargement, puis suppression du fichier chez Google. */
async function downloadAndDelete(fetchImpl: typeof fetch, uri: string, apiKey: string, timeoutMs: number, sleep: (ms: number) => Promise<void>): Promise<Buffer> {
  const id = /files\/([A-Za-z0-9_-]+)/.exec(uri)?.[1];
  if (!id) throw new OmniVideoError('EMPTY', 'Lien vidéo Google illisible.', 502);
  const base = providerApiBase('gemini');
  const headers = { 'x-goog-api-key': apiKey, 'Cache-Control': 'no-store' };
  const deadline = Date.now() + timeoutMs;
  try {
    for (;;) {
      const st = await fetchImpl(`${base}/files/${id}`, { headers, signal: AbortSignal.timeout(20_000) });
      const info: any = await st.json().catch(() => ({}));
      if (info?.state === 'ACTIVE' || !info?.state) break;
      if (info?.state === 'FAILED') throw new OmniVideoError('UPSTREAM', 'Google a échoué à finaliser la vidéo.', 502);
      if (Date.now() > deadline) throw new OmniVideoError('TIMEOUT', 'Vidéo pas prête à temps chez Google.', 504);
      await sleep(5000);
    }
    const dl = await fetchImpl(`${base}/files/${id}:download?alt=media`, { headers, signal: AbortSignal.timeout(120_000) });
    if (!dl.ok) throw new OmniVideoError('UPSTREAM', `Téléchargement de la vidéo impossible (HTTP ${dl.status}).`, 502);
    return Buffer.from(await dl.arrayBuffer());
  } finally {
    await fetchImpl(`${base}/files/${id}`, { method: 'DELETE', headers, signal: AbortSignal.timeout(15_000) }).catch(() => undefined);
  }
}

export interface OmniResult {
  bytes: Buffer;
  mimeType: string;
  model: string;
  replacedFrom?: string;
  usage: OmniUsage;
  estimatedUsd: number;
  /** Coût réel calculé avec les jetons renvoyés et la grille officielle ; null si Google n'a rien communiqué. */
  realUsd: number | null;
}

/**
 * Génère UNE vidéo (appel synchrone `store: false`, recommandé par la doc pour la vitesse et la confidentialité).
 * Modèle retiré (404) : remplaçant recommandé / suivant de GET /models, UNE seule relance, et SEULEMENT si son prix est
 * publié et ne dépasse pas le montant confirmé par l'utilisateur.
 */
export async function generateOmniVideo(args: {
  apiKey: string;
  uid?: string;
  options: OmniOptions;
  fetchImpl: typeof fetch;
  confirmedUsd: number;
  timeoutMs?: number;
  directory?: GeminiModelDirectory;
  sleep?: (ms: number) => Promise<void>;
}): Promise<OmniResult> {
  const o = args.options;
  const timeoutMs = args.timeoutMs ?? 10 * 60_000;
  const sleep = args.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const url = `${providerApiBase('gemini')}/interactions`;
  const run = async (model: string) => {
    const price = geminiVideoCostUsd(model, o.seconds, o.resolution);
    if (price === null) throw new OmniVideoError('PRICE_UNKNOWN', `Prix non communiqué pour ${model} : lancement bloqué (aucun coût inventé).`, 409);
    if (price > args.confirmedUsd + 1e-9) throw new OmniVideoError('PRICE_UNKNOWN', `Le modèle de remplacement ${model} coûte plus que le montant confirmé : rien n’a été lancé.`, 409);
    try {
      return await googleJson(args.fetchImpl, url, args.apiKey, buildOmniBody(o, model), timeoutMs);
    } catch (e) {
      if (e instanceof HttpError) {
        const err: any = new Error(e.message);
        err.status = e.status;
        throw err;
      }
      throw e;
    }
  };
  let out: { result: any; model: string; replacedFrom?: string };
  try {
    out = await callGeminiWithModelReplacement({ model: o.model, apiKey: args.apiKey, uid: args.uid, fetchImpl: args.fetchImpl, directory: args.directory }, run);
  } catch (e) {
    if (e instanceof OmniVideoError) throw e;
    throw mapOmniError(Number((e as any)?.status) || 0, e instanceof Error ? e.message : '');
  }
  const v = extractOmniVideo(out.result);
  let bytes: Buffer;
  if (v.data) bytes = Buffer.from(v.data, 'base64');
  else if (v.uri) bytes = await downloadAndDelete(args.fetchImpl, v.uri, args.apiKey, timeoutMs, sleep);
  else throw new OmniVideoError('EMPTY', 'Google n’a renvoyé aucune vidéo (filtre de sécurité possible). Reformule le prompt.', 502);
  if (bytes.length < 1024) throw new OmniVideoError('EMPTY', 'Vidéo reçue vide ou tronquée.', 502);
  const model = out.model;
  return {
    bytes, mimeType: v.mimeType, model, ...(out.replacedFrom ? { replacedFrom: out.replacedFrom } : {}), usage: v.usage,
    estimatedUsd: geminiVideoCostUsd(model, o.seconds, o.resolution) ?? 0,
    realUsd: v.usage.reported ? geminiVideoRealCostUsd(model, v.usage) : null,
  };
}

// ---- Tâches en mémoire (suivi par le client, propriétaire strict) ------------------------------------------------

export type OmniJobState = 'processing' | 'done' | 'failed';

export interface OmniJob {
  id: string;
  owner: string;
  state: OmniJobState;
  createdAt: number;
  model: string;
  seconds: number;
  resolution: string;
  aspectRatio: string;
  result?: OmniResult;
  error?: { code: string; message: string };
}

export class OmniJobStore {
  private readonly jobs = new Map<string, OmniJob>();
  constructor(private readonly opts: { ttlMs?: number; maxPerOwner?: number; maxJobs?: number; now?: () => number } = {}) {}
  private now() { return (this.opts.now ?? Date.now)(); }
  private sweep() {
    const ttl = this.opts.ttlMs ?? 60 * 60_000;
    for (const [id, j] of this.jobs) if (this.now() - j.createdAt > ttl) this.jobs.delete(id);
    const max = this.opts.maxJobs ?? 40;
    while (this.jobs.size > max) this.jobs.delete(this.jobs.keys().next().value as string);
  }
  activeCount(owner: string): number {
    this.sweep();
    return [...this.jobs.values()].filter((j) => j.owner === owner && j.state === 'processing').length;
  }
  create(owner: string, o: Pick<OmniOptions, 'model' | 'seconds' | 'resolution' | 'aspectRatio'>): OmniJob {
    this.sweep();
    if (this.activeCount(owner) >= (this.opts.maxPerOwner ?? 2)) {
      throw new OmniVideoError('QUOTA', 'Deux vidéos Omni sont déjà en cours sur ton compte : attends qu’elles finissent.', 429);
    }
    const job: OmniJob = { id: `omni_${randomBytes(12).toString('hex')}`, owner, state: 'processing', createdAt: this.now(), model: o.model, seconds: o.seconds, resolution: o.resolution, aspectRatio: o.aspectRatio };
    this.jobs.set(job.id, job);
    return job;
  }
  /** null si la tâche n'existe pas OU appartient à quelqu'un d'autre (pas de distinction : rien ne fuit). */
  get(id: string, owner: string): OmniJob | null {
    this.sweep();
    const j = this.jobs.get(id);
    return j && j.owner === owner ? j : null;
  }
  finish(id: string, result: OmniResult) {
    const j = this.jobs.get(id);
    if (j) { j.state = 'done'; j.result = result; j.model = result.model; }
  }
  fail(id: string, error: { code: string; message: string }) {
    const j = this.jobs.get(id);
    if (j) { j.state = 'failed'; j.error = error; }
  }
}

export const sharedOmniJobs = new OmniJobStore();
export const OMNI_JOB_ID = /^omni_[a-f0-9]{24}$/;

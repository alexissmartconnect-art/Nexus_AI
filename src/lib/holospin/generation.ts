import type { ApiKeyRecord } from '../../types';
import { imageRequestExtras } from '../studioFree';
import { isPlaceholderSecret } from '../accountState';
import { isZeroRetentionActive } from '../zeroRetention';

const TEXT_PROVIDERS = ['openrouter', 'gemini', 'groq', 'mistral', 'openai', 'anthropic', 'deepseek', 'qwen', 'agnes', 'huggingface', 'ifm', 'zai', 'cloudflare'] as const;
const ALIASES: Record<string, string[]> = { gemini: ['gemini', 'google'], qwen: ['qwen', 'dashscope'], anthropic: ['anthropic', 'claude'], huggingface: ['huggingface', 'hf'] };

/** Only keys of the current account passed by the parent, never an unrelated browser session. */
export function holoKey(keys: ApiKeyRecord[], provider: string): string {
  const aliases = ALIASES[provider] || [provider];
  return keys.find((k) => aliases.includes(String(k.provider).toLowerCase()) && !isPlaceholderSecret(k.key))?.key.trim()
    || keys.find((k) => aliases.some((a) => String(k.service || '').toLowerCase().includes(a)) && !isPlaceholderSecret(k.key))?.key.trim()
    || '';
}
export function holoTextKeys(keys: ApiKeyRecord[]): Record<string, string> {
  return Object.fromEntries(TEXT_PROVIDERS.map((p) => [p, holoKey(keys, p)]).filter(([, key]) => !!key));
}

type Fetcher = typeof fetch;
async function responseJson(res: Response): Promise<Record<string, any>> {
  return await res.json().catch(() => ({}));
}

export async function generateHoloImage(opts: {
  prompt: string; aspectRatio: string; reference?: string; keys: ApiKeyRecord[]; cloudflareAccountId?: string; cloudflareApiToken?: string;
  imageProvider?: 'auto' | 'pollinations'; pollinationsConsent?: boolean; signal: AbortSignal; fetcher?: Fetcher;
}): Promise<{ url: string; creditInfo?: string }> {
  const agnes = holoKey(opts.keys, 'agnes');
  const gemini = holoKey(opts.keys, 'gemini');
  const openrouter = holoKey(opts.keys, 'openrouter');
  const cloudflare = opts.cloudflareApiToken?.trim() || holoKey(opts.keys, 'cloudflare');
  const pollinations = holoKey(opts.keys, 'pollinations');
  if (opts.imageProvider === 'pollinations' && !opts.pollinationsConsent) throw new Error('Confirme les frais possibles de Pollinations avant de générer.');
  const res = await (opts.fetcher ?? fetch)('/api/media/generate-image', {
    method: 'POST', signal: opts.signal,
    headers: { 'Content-Type': 'application/json', ...(opts.imageProvider !== 'pollinations' && gemini ? { 'x-gemini-api-key': gemini } : {}) },
    body: JSON.stringify({ ...imageRequestExtras(), engine: opts.imageProvider || 'auto', prompt: opts.prompt, aspectRatio: opts.aspectRatio,
      ...(opts.imageProvider === 'pollinations' ? { pollinationsCostConsent: opts.pollinationsConsent === true, zeroRetentionPreference: isZeroRetentionActive(), ...(pollinations ? { pollinationsApiKey: pollinations } : {}) } : {}),
      ...(opts.imageProvider !== 'pollinations' && agnes ? { customApiKey: agnes } : {}), ...(opts.imageProvider !== 'pollinations' && openrouter ? { openrouterApiKey: openrouter } : {}),
      ...(opts.imageProvider !== 'pollinations' && cloudflare ? { cloudflareApiToken: cloudflare } : {}), ...(opts.imageProvider !== 'pollinations' && opts.cloudflareAccountId?.trim() ? { cloudflareAccountId: opts.cloudflareAccountId.trim() } : {}),
      ...(opts.reference ? { images: [opts.reference] } : {}) }),
  });
  const data = await responseJson(res);
  if (!res.ok || data.ok !== true) throw new Error(data.error || `Génération image impossible (${res.status}).`);
  // The simulators draw on canvas: use the same-origin signed proxy for remote images (CORS).
  const url = typeof data.proxyUrl === 'string' && data.proxyUrl ? data.proxyUrl : data.imageUrl;
  if (typeof url !== 'string' || !url) throw new Error('Aucune image renvoyée.');
  return { url, creditInfo: typeof data.creditInfo === 'string' ? data.creditInfo : undefined };
}

/** The provider must be able to fetch this temporary image; never persist the capability URL. */
export async function uploadHoloReference(dataUrl: string, signal: AbortSignal, origin: string, fetcher: Fetcher = fetch): Promise<string> {
  const res = await fetcher('/api/media/reference-image', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dataUrl }), signal,
  });
  const data = await responseJson(res);
  if (!res.ok || typeof data.path !== 'string' || !/^\/api\/media\/reference-image\/[A-Za-z0-9_-]+$/.test(data.path)) {
    throw new Error(data.error || 'Envoi de la photo impossible ; aucune vidéo lancée.');
  }
  return new URL(data.path, origin).href;
}

export interface HoloVideoJob { id: string; model: string; prompt: string; aspectRatio: string; creditInfo?: string; }
export class HoloVideoFailedError extends Error { constructor(message: string) { super(message); this.name = 'HoloVideoFailedError'; } }

/** Exactly one create request. Network errors never trigger an automatic second job. */
export async function startHoloVideo(opts: {
  prompt: string; aspectRatio: string; model: string; seconds: number; key: string; referenceUrl?: string;
  costConfirmToken?: string; signal: AbortSignal; fetcher?: Fetcher;
}): Promise<{ job?: HoloVideoJob; url?: string; creditInfo?: string }> {
  let res: Response;
  try {
    res = await (opts.fetcher ?? fetch)('/api/media/generate-video', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: opts.signal,
      body: JSON.stringify({ prompt: opts.prompt, engine: 'agnes-video', model: opts.model, seconds: String(opts.seconds), size: '720P',
        aspectRatio: opts.aspectRatio, mode: opts.referenceUrl ? 'reference' : 'text',
        ...(opts.referenceUrl ? { images: [opts.referenceUrl] } : {}),
        ...(opts.key ? { customApiKey: opts.key } : {}), ...(opts.costConfirmToken ? { costConfirmToken: opts.costConfirmToken } : {}) }),
    });
  } catch (err) {
    if (opts.signal.aborted) throw err;
    throw new Error('Réponse de création perdue : vérifie ton compte Agnes avant de relancer, une tâche a peut-être été créée.');
  }
  const data = await responseJson(res);
  if (!res.ok || data.ok !== true) throw new Error(data.error || `Génération vidéo impossible (${res.status}).`);
  const creditInfo = typeof data.creditInfo === 'string' ? data.creditInfo : undefined;
  if (typeof data.videoUrl === 'string' && data.videoUrl) return { url: data.videoUrl, creditInfo };
  const id = data.videoId || data.taskId;
  if (typeof id !== 'string' || !id) throw new Error('Tâche créée sans identifiant : vérifie ton compte Agnes avant de relancer.');
  return { job: { id, model: opts.model, prompt: opts.prompt, aspectRatio: opts.aspectRatio, creditInfo } };
}

export async function pollHoloVideo(opts: {
  job: HoloVideoJob; key: string; signal: AbortSignal; fetcher?: Fetcher;
  onStatus?: (message: string) => void; intervalMs?: number; timeoutMs?: number;
}): Promise<string> {
  const started = Date.now();
  const fetcher = opts.fetcher ?? fetch;
  while (Date.now() - started < (opts.timeoutMs ?? 15 * 60_000)) {
    if (opts.signal.aborted) throw new DOMException('Suivi arrêté', 'AbortError');
    const url = `/api/media/agnes-video/status?video_id=${encodeURIComponent(opts.job.id)}&model=${encodeURIComponent(opts.job.model)}`;
    const res = await fetcher(url, { headers: opts.key ? { 'x-api-key': opts.key } : {}, signal: opts.signal });
    const data = await responseJson(res);
    if (!res.ok || data.ok !== true) throw new Error(data.error || `Suivi vidéo indisponible (${res.status}).`);
    const status = String(data.status || '').toLowerCase();
    if (['failed', 'error', 'cancelled', 'canceled'].includes(status)) throw new HoloVideoFailedError(data.error || 'La génération vidéo a échoué chez Agnes.');
    if (typeof data.videoUrl === 'string' && data.videoUrl && ['completed', 'succeeded', 'success', 'done'].includes(status)) return data.videoUrl;
    opts.onStatus?.('Vidéo en cours chez Agnes…');
    await new Promise<void>((resolve, reject) => {
      const onAbort = () => { clearTimeout(timer); reject(new DOMException('Suivi arrêté', 'AbortError')); };
      const timer = setTimeout(() => { opts.signal.removeEventListener('abort', onAbort); resolve(); }, opts.intervalMs ?? 3000);
      opts.signal.addEventListener('abort', onAbort, { once: true });
      if (opts.signal.aborted) onAbort();
    });
  }
  throw new Error('Suivi en pause après 15 minutes. Reprends le suivi de la même vidéo.');
}

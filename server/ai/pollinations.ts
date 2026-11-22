import { providerApiBase } from '../config/providerUrls';

/** API actuelle Pollinations : la liste des modèles est publique et ne valide pas une clé. */
export async function checkPollinationsKey(keyValue: unknown, fetchImpl: typeof fetch = fetch) {
  const key = typeof keyValue === 'string' ? keyValue.trim() : '';
  if (!key) return { ok: false, status: 'no_key', provider: 'pollinations', error: 'Ajoutez une clé secrète Pollinations (sk_…) dans le Coffre.' };
  if (key.startsWith('pk_')) return { ok: false, status: 'invalid', provider: 'pollinations', error: 'Une clé pk_ est une clé d’application, pas une clé secrète pour générer. Utilisez une clé sk_.' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  const started = Date.now();
  try {
    const res = await fetchImpl(`${providerApiBase('pollinations')}/account/key`, {
      method: 'GET', headers: { Authorization: `Bearer ${key}` }, signal: controller.signal, redirect: 'error',
    });
    const latency = Date.now() - started;
    if (res.status === 401) return { ok: false, status: 'invalid', provider: 'pollinations', latency, error: 'Pollinations a refusé la clé (HTTP 401).' };
    if (!res.ok) return { ok: false, status: 'unreachable', provider: 'pollinations', latency, error: `Pollinations a répondu HTTP ${res.status} ; la validité de la clé reste indéterminée.` };
    const data: any = await res.json().catch(() => null);
    if (data?.valid === false) return { ok: false, status: 'invalid', provider: 'pollinations', latency, error: 'Pollinations indique que cette clé est inactive ou invalide.' };
    if (data?.valid !== true || data?.type !== 'secret') return { ok: false, status: 'unreachable', provider: 'pollinations', latency, error: 'Réponse Pollinations inattendue : la clé n’a pas été validée.' };
    return { ok: true, status: 'valid', provider: 'pollinations', latency, message: 'Clé secrète Pollinations active. Permissions de modèles, solde et génération non vérifiés ; des frais peuvent s’appliquer.' };
  } catch {
    return { ok: false, status: 'unreachable', provider: 'pollinations', error: 'Pollinations injoignable ou délai dépassé ; la clé n’a pas été validée.' };
  } finally { clearTimeout(timer); }
}

export class PollinationsImageError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

/** Appel explicite, sans reprise ni repli : un résultat incertain peut avoir été facturé. */
export async function generatePollinationsImage(opts: {
  key: string; prompt: string; width: number; height: number; reference?: string; fetchImpl?: typeof fetch; timeoutMs?: number;
}): Promise<{ image: string; model: string }> {
  const key = opts.key.trim();
  if (!key || key.startsWith('pk_')) throw new PollinationsImageError('Une clé secrète Pollinations sk_ est requise.', 400);
  const reference = opts.reference;
  const model = reference ? 'openai/gpt-image-1-mini' : 'black-forest-labs/flux.1-schnell';
  let body: BodyInit;
  const headers: Record<string, string> = { Authorization: `Bearer ${key}` };
  if (reference) {
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/i.exec(reference);
    if (!match || match[2].length > 12 * 1024 * 1024) throw new PollinationsImageError('Photo de référence invalide ou trop volumineuse (PNG, JPEG ou WebP, 8 Mo maximum).', 400);
    const bytes = Buffer.from(match[2], 'base64');
    if (!bytes.length || bytes.length > 8 * 1024 * 1024) throw new PollinationsImageError('Photo de référence invalide ou trop volumineuse (8 Mo maximum).', 400);
    const form = new FormData();
    form.set('model', model);
    form.set('prompt', opts.prompt);
    form.set('size', `${opts.width}x${opts.height}`);
    form.set('response_format', 'b64_json');
    form.set('output_format', 'png');
    const mime = match[1].toLowerCase();
    const extension = mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png';
    form.set('image', new Blob([new Uint8Array(bytes)], { type: mime }), `reference.${extension}`);
    body = form;
  } else {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify({ model, prompt: opts.prompt, size: `${opts.width}x${opts.height}`, output_format: 'png', response_format: 'b64_json', n: 1 });
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 90000);
  try {
    const res = await (opts.fetchImpl ?? fetch)(`${providerApiBase('pollinations')}/v1/images/${reference ? 'edits' : 'generations'}`, {
      method: 'POST', headers, body, signal: controller.signal, redirect: 'error',
    });
    if (!res.ok) {
      const text = res.status === 401 ? 'Clé Pollinations refusée.' : res.status === 402 ? 'Solde ou budget Pollinations insuffisant.' : res.status === 403 ? 'Permission Pollinations insuffisante pour ce modèle.' : res.status === 429 ? 'Limite Pollinations atteinte.' : `Pollinations a répondu HTTP ${res.status}.`;
      throw new PollinationsImageError(text, res.status === 401 || res.status === 402 || res.status === 403 || res.status === 429 ? res.status : 502);
    }
    const data: any = await res.json().catch(() => null);
    const b64 = data?.data?.[0]?.b64_json;
    if (typeof b64 !== 'string' || b64.length < 100 || b64.length > 24 * 1024 * 1024 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) throw new PollinationsImageError('Pollinations n’a pas renvoyé d’image exploitable.', 502);
    const bytes = Buffer.from(b64, 'base64');
    const mime = bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? 'image/png'
      : bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? 'image/jpeg'
      : bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP' ? 'image/webp' : '';
    if (!mime) throw new PollinationsImageError('Pollinations a renvoyé un format d’image inattendu.', 502);
    return { image: `data:${mime};base64,${b64}`, model };
  } catch (error) {
    if (error instanceof PollinationsImageError) throw error;
    throw new PollinationsImageError('Réponse Pollinations perdue ou délai dépassé. Vérifiez votre solde et votre historique avant de réessayer : la requête a peut-être été facturée.', 502);
  } finally { clearTimeout(timer); }
}

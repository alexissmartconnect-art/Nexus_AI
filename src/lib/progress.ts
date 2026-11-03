/**
 * Progression honnête : une fraction n'existe que si elle est MESURÉE (octets envoyés, éléments
 * traités, étapes terminées). Sinon on affiche une barre indéterminée + l'étape en cours + le temps écoulé.
 * Module pur, testé dans tests/progressBar.test.tsx.
 */

/** Fraction bornée à [0, 1], ou null si la valeur n'est pas mesurable. */
export function toFraction(done: number | null | undefined, total: number | null | undefined): number | null {
  if (done == null || total == null || !Number.isFinite(done) || !Number.isFinite(total) || total <= 0) return null;
  return Math.min(1, Math.max(0, done / total));
}

/** « 4 s », « 1 min 05 s ». */
export function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
}

/** « 12,3 Mo », « 850 Ko ». */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
}

export interface UploadProgress {
  loaded: number;
  /** null si le navigateur ne connaît pas la taille totale. */
  total: number | null;
}

export interface UploadResult {
  ok: boolean;
  status: number;
  text: string;
  json<T = any>(): T | null;
}

/**
 * POST avec progression RÉELLE de l'envoi (XMLHttpRequest.upload.onprogress — fetch ne l'expose pas).
 * `onUploadDone` est appelé quand le corps est entièrement envoyé : le serveur travaille alors.
 * Annulable via `signal` (rejette avec une AbortError).
 */
export function postWithUploadProgress(
  url: string,
  opts: {
    headers?: Record<string, string>;
    body: string | Blob | FormData;
    signal?: AbortSignal;
    onUploadProgress?: (p: UploadProgress) => void;
    onUploadDone?: () => void;
  },
): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    if (typeof XMLHttpRequest === 'undefined') {
      reject(new Error('XMLHttpRequest indisponible'));
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    for (const [k, v] of Object.entries(opts.headers || {})) xhr.setRequestHeader(k, v);
    const abortError = () => {
      const e = new Error('Opération annulée.');
      e.name = 'AbortError';
      return e;
    };
    if (opts.signal) {
      if (opts.signal.aborted) {
        reject(abortError());
        return;
      }
      opts.signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }
    xhr.upload.onprogress = (ev) => opts.onUploadProgress?.({ loaded: ev.loaded, total: ev.lengthComputable ? ev.total : null });
    xhr.upload.onload = () => opts.onUploadDone?.();
    xhr.onload = () => {
      const text = xhr.responseText || '';
      resolve({
        ok: xhr.status >= 200 && xhr.status < 300,
        status: xhr.status,
        text,
        json: () => {
          try {
            return JSON.parse(text);
          } catch {
            return null;
          }
        },
      });
    };
    xhr.onerror = () => reject(new Error('Erreur réseau pendant l’envoi.'));
    xhr.onabort = () => reject(abortError());
    xhr.send(opts.body as any);
  });
}

export function isAbortError(err: unknown): boolean {
  return !!err && typeof err === 'object' && (err as { name?: string }).name === 'AbortError';
}

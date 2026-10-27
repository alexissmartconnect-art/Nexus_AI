/**
 * « Lecteur de page » (ex-Browser Operator) et source de l'inspecteur de site (/api/web-clone/inspect).
 * Lecture HTTP simple, SANS navigateur : pas de JavaScript exécuté, pas de session utilisateur.
 */
import type { Request, RequestHandler, Response } from 'express';
import { isPrivateOrMetadataHost, safeFetchWithTimeout, type SafeFetchDeps } from '../security/ssrf';
import { fetchPublicPage, readBodyCapped, toPublicFetchError, MAX_PAGE_BYTES } from '../security/pageFetch';

const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MAX_CSS_BYTES = 300_000;

export type NormalizedUrl = { ok: true; url: string; parsed: URL } | { ok: false; status: number; error: string };

/** Ajoute https:// si besoin, valide le protocole et refuse les hôtes internes. */
export function normalizeTargetUrl(input: unknown): NormalizedUrl {
  if (typeof input !== 'string' || !input.trim()) return { ok: false, status: 400, error: 'Adresse requise.' };
  let target = input.trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target) && !/^https?:\/\//i.test(target)) {
    return { ok: false, status: 400, error: 'Seules les adresses http et https sont acceptées.' };
  }
  if (!/^https?:\/\//i.test(target)) target = `https://${target}`;
  let parsed: URL;
  try {
    parsed = new URL(target);
  } catch {
    return { ok: false, status: 400, error: 'Format d’adresse invalide.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, status: 400, error: 'Seules les adresses http et https sont acceptées.' };
  }
  if (isPrivateOrMetadataHost(parsed.hostname)) {
    return { ok: false, status: 403, error: 'Adresse refusée : seuls les sites publics peuvent être lus.' };
  }
  return { ok: true, url: target, parsed };
}

/** Retire <tag>…</tag> en temps linéaire (pas de regex à retour arrière) ; un bloc non fermé est coupé jusqu'à la fin. */
export function stripBlocks(html: string, tag: string): string {
  const lower = html.toLowerCase();
  const open = `<${tag}`;
  const close = `</${tag}`;
  let out = '';
  let pos = 0;
  while (pos < html.length) {
    const start = lower.indexOf(open, pos);
    if (start === -1) { out += html.slice(pos); break; }
    out += html.slice(pos, start);
    const end = lower.indexOf(close, start + open.length);
    if (end === -1) break;
    const gt = lower.indexOf('>', end);
    pos = gt === -1 ? html.length : gt + 1;
  }
  return out;
}

export interface PageSummary {
  title: string;
  contentSnippet: string;
  links: Array<{ text: string; href: string }>;
}

export function summarizeHtml(rawHtml: string, baseUrl: string, fallbackTitle: string): PageSummary {
  const titleMatch = rawHtml.match(/<title[^>]*>([^<]+)<\/title>/i);
  const title = titleMatch ? titleMatch[1].trim() : fallbackTitle;

  const linkRegex = /<a[^>]{1,500}?href=["']([^"']{1,2000})["'][^>]{0,500}>([\s\S]{0,500}?)<\/a>/gi;
  const links: Array<{ text: string; href: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = linkRegex.exec(rawHtml)) !== null && links.length < 30) {
    const rawHref = m[1];
    const text = m[2].replace(/<[^>]+>/g, '').trim();
    if (text && rawHref && !rawHref.startsWith('#') && !/^javascript:/i.test(rawHref)) {
      try {
        links.push({ text: text.slice(0, 80), href: new URL(rawHref, baseUrl).href });
      } catch { /* lien invalide ignoré */ }
    }
  }

  const bodyMatch = rawHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const body = bodyMatch ? bodyMatch[1] : rawHtml;
  const contentSnippet = stripBlocks(stripBlocks(body, 'script'), 'style')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 12000);
  return { title, contentSnippet, links };
}

/** POST /api/browser-operator/fetch-page : { url } → titre, texte (≤ 12 000 car.), 30 liens max. */
export function createPageReaderHandler(deps: SafeFetchDeps = {}): RequestHandler {
  return async (req: Request, res: Response) => {
    const norm = normalizeTargetUrl((req.body || {}).url);
    if ('error' in norm) return res.status(norm.status).json({ error: norm.error });
    try {
      const page = await fetchPublicPage(norm.url, {
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7',
        },
        timeoutMs: 15000,
        deps,
      });
      const summary = summarizeHtml(page.text, norm.url, norm.parsed.hostname);
      return res.json({
        url: norm.url,
        title: summary.title,
        status: page.status,
        contentSnippet: summary.contentSnippet,
        links: summary.links,
        truncated: page.truncated,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      const pub = toPublicFetchError(err, 'Lecteur de page', norm.url);
      return res.status(pub.status).json({ error: pub.message });
    }
  };
}

export type InspectUrlResult =
  | { ok: true; targetUrl: string; rawHtml: string; headers: Record<string, string>; truncated: boolean }
  | { ok: false; status: number; error: string };

/** Récupère la page à inspecter (corps ≤ 1,5 Mo, SSRF vérifié, erreurs génériques). */
export async function loadInspectUrl(input: unknown, deps: SafeFetchDeps = {}): Promise<InspectUrlResult> {
  const norm = normalizeTargetUrl(input);
  if ('error' in norm) return norm;
  try {
    const page = await fetchPublicPage(norm.url, {
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7',
      },
      timeoutMs: 20000,
      deps,
    });
    return { ok: true, targetUrl: norm.url, rawHtml: page.text, headers: page.headers, truncated: page.truncated };
  } catch (err) {
    const pub = toPublicFetchError(err, 'Inspecteur de site', norm.url);
    return { ok: false, status: pub.status, error: `Impossible de contacter le site cible. ${pub.message}` };
  }
}

/** Télécharge les feuilles de style (≤ 300 Ko chacune) ; toute erreur d'une feuille est ignorée. */
export async function fetchStylesheets(urls: string[], deps: SafeFetchDeps = {}): Promise<string[]> {
  return Promise.all(urls.map(async (u) => {
    try {
      const r = await safeFetchWithTimeout(u, { headers: { 'User-Agent': BROWSER_UA, Accept: 'text/css,*/*;q=0.1' } }, 6000, 4, deps);
      if (!r.ok) return '';
      return (await readBodyCapped(r, MAX_CSS_BYTES)).text;
    } catch {
      return '';
    }
  }));
}

/** Plafond du HTML collé par l'utilisateur. */
export function capSnippet(html: string): string {
  return html.length > MAX_PAGE_BYTES ? html.slice(0, MAX_PAGE_BYTES) : html;
}

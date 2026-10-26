/**
 * Outils web du mini-agent : recherche (DuckDuckGo HTML, puis Brave en secours) et lecture de page.
 * Tout passe par safeFetchWithTimeout (SSRF : IP privées, métadonnées cloud, redirections, rebinding DNS).
 * read_url n'ouvre que des adresses que l'utilisateur a données ou que la recherche a renvoyées : une page
 * piégée ne peut pas faire sortir de données vers une adresse arbitraire.
 */
import { safeFetchWithTimeout } from '../../security/ssrf';
import type { AgentTool, ToolContext } from '../types';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const MAX_BODY_BYTES = 1_500_000;

export interface SearchResult { title: string; url: string; snippet: string }

export function normalizeUrl(raw: string): string {
  try {
    const u = new URL(raw.trim());
    u.hash = '';
    let s = u.toString();
    if (s.endsWith('/') && u.pathname === '/' && !u.search) s = s.slice(0, -1);
    return s;
  } catch {
    return raw.trim();
  }
}

export function extractUrls(text: string): string[] {
  return [...String(text || '').matchAll(/https?:\/\/[^\s<>"')\]]+/gi)].map((m) => normalizeUrl(m[0].replace(/[.,;:!?]+$/, '')));
}

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", rsquo: '’', lsquo: '‘', hellip: '…', ndash: '–', mdash: '—', laquo: '«', raquo: '»' };
export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch { return ' '; } })
    .replace(/&#(\d+);/g, (_, d) => { try { return String.fromCodePoint(parseInt(d, 10)); } catch { return ' '; } })
    .replace(/&([a-z]+|#39);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
}
const stripTags = (s: string) => decodeEntities(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

export function parseDuckDuckGo(html: string): SearchResult[] {
  const titles = [...html.matchAll(/<h2 class="result__title">[\s\S]*?<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
  const snippets = [...html.matchAll(/<a class="result__snippet[^>]*>([\s\S]*?)<\/a>/gi)];
  return titles
    .map((tm, i) => {
      const uddg = tm[1].match(/uddg=([^&]+)/);
      let url = tm[1];
      if (uddg) { try { url = decodeURIComponent(uddg[1]); } catch { /* garde l'URL brute */ } }
      if (url.startsWith('//')) url = `https:${url}`;
      return { title: stripTags(tm[2]), url: normalizeUrl(url), snippet: snippets[i] ? stripTags(snippets[i][1]) : '' };
    })
    .filter((r) => /^https?:\/\//i.test(r.url) && !r.url.includes('duckduckgo.com') && !r.url.includes('ad_domain') && r.title);
}

export function parseBrave(html: string): SearchResult[] {
  const out: SearchResult[] = [];
  const blocks = html.split(/<div class="snippet\s[^"]*"\s+data-pos=/i).slice(1);
  for (const b of blocks) {
    if (!/data-type="web"/.test(b.slice(0, 80))) continue;
    const href = b.match(/<a href="(https?:\/\/[^"]+)"[^>]*class="[^"]*\bl1\b[^"]*"/i) || b.match(/<a href="(https?:\/\/[^"]+)"/i);
    const title = b.match(/class="title[^"]*"[^>]*?(?:title="([^"]*)")?>([\s\S]*?)<\/div>/i);
    const content = b.match(/<div class="content[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    if (!href) continue;
    const t = title ? stripTags(title[1] || title[2]) : '';
    if (!t) continue;
    out.push({ title: t, url: normalizeUrl(decodeEntities(href[1])), snippet: content ? stripTags(content[1]) : '' });
  }
  return out.filter((r) => !/brave\.com/.test(new URL(r.url).hostname));
}

export function htmlToText(html: string): { title: string; text: string } {
  const title = decodeEntities((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/\s+/g, ' ').trim()).slice(0, 200);
  const body = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|head|template|iframe|nav|footer)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)\s*\/?>/gi, '\n');
  const text = decodeEntities(body.replace(/<[^>]+>/g, ' '))
    .replace(/[ \t\f\v\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { title, text };
}

async function readCapped(res: Response, maxBytes: number, signal: AbortSignal): Promise<string> {
  if (!res.body) return (await res.text()).slice(0, maxBytes);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      if (signal.aborted) throw new DOMException('Annulé', 'AbortError');
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    try { await reader.cancel(); } catch { /* flux déjà fermé */ }
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).subarray(0, maxBytes).toString('utf8');
}

function fetchDeps(ctx: ToolContext) {
  return { fetchImpl: ctx.fetchImpl, lookup: ctx.lookup };
}

export function parseWikipedia(json: unknown, host: string): SearchResult[] {
  const rows = (json as any)?.query?.search;
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((r) => r && typeof r.title === 'string')
    .map((r) => ({
      title: decodeEntities(String(r.title)).slice(0, 200),
      url: `https://${host}/wiki/${encodeURIComponent(String(r.title).replace(/ /g, '_'))}`,
      snippet: stripTags(String(r.snippet || '')),
    }));
}

type Engine = 'ddg' | 'brave' | 'wikipedia';

/** Wikipédia (API ouverte, sans clé) : secours fiable quand les moteurs web refusent les adresses de serveurs. */
async function searchWikipedia(ctx: ToolContext, query: string): Promise<SearchResult[]> {
  for (const host of ['fr.wikipedia.org', 'en.wikipedia.org']) {
    const url = `https://${host}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=6&utf8=1`;
    const res = await safeFetchWithTimeout(url, { headers: { 'User-Agent': 'NexusAgent/1.0 (assistant personnel)', Accept: 'application/json' }, signal: ctx.signal }, 10_000, 2, fetchDeps(ctx));
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    const results = parseWikipedia(JSON.parse(await readCapped(res, 500_000, ctx.signal)), host);
    if (results.length) return results;
  }
  return [];
}

async function searchOnce(ctx: ToolContext, engine: Engine, query: string): Promise<SearchResult[]> {
  if (engine === 'wikipedia') return searchWikipedia(ctx, query);
  const url = engine === 'ddg'
    ? `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}&kl=fr-fr`
    : `https://search.brave.com/search?q=${encodeURIComponent(query)}&source=web`;
  const res = await safeFetchWithTimeout(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.7' }, signal: ctx.signal }, 10_000, 3, fetchDeps(ctx));
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  const html = await readCapped(res, 2_000_000, ctx.signal);
  return engine === 'ddg' ? parseDuckDuckGo(html) : parseBrave(html);
}

export const webSearchTool: AgentTool = {
  name: 'web_search',
  description: 'Cherche sur le web et renvoie des titres, adresses et extraits. Utilise ensuite read_url pour lire une page.',
  args: {
    query: { type: 'string', required: true, max: 200, description: 'Requête de recherche.' },
    max_results: { type: 'number', integer: true, min: 1, max: 8, description: 'Nombre de résultats (défaut 5).' },
  },
  kind: 'server',
  confirm: 'never',
  timeoutMs: 25_000,
  label: (a) => ({ label: `Recherche web : « ${String(a.query ?? '').slice(0, 80)} »`, spoken: 'Je cherche sur le web.' }),
  async run(ctx, args) {
    const query = String(args.query);
    const max = typeof args.max_results === 'number' ? args.max_results : 5;
    const errors: string[] = [];
    for (const engine of ['ddg', 'brave', 'wikipedia'] as const) {
      try {
        const results = (await searchOnce(ctx, engine, query)).slice(0, max);
        if (results.length === 0) { errors.push(`${engine} : aucun résultat exploitable`); continue; }
        for (const r of results) ctx.memory.allowedUrls.add(normalizeUrl(r.url));
        const data = results.map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}\n   ${r.snippet.slice(0, 260)}`).join('\n');
        return { ok: true, summary: `${results.length} résultat(s) pour « ${query.slice(0, 60)} ».`, data };
      } catch (err: any) {
        if (ctx.signal.aborted) throw err;
        errors.push(`${engine} : ${String(err?.message || 'erreur').slice(0, 120)}`);
      }
    }
    return { ok: false, summary: 'Recherche web indisponible.', data: `Échec de la recherche : ${errors.join(' ; ')}. Réessaie avec d'autres mots ou réponds sans recherche.` };
  },
};

export const readUrlTool: AgentTool = {
  name: 'read_url',
  description: "Lit le texte d'une page web (http/https) donnée par l'utilisateur ou renvoyée par web_search.",
  args: {
    url: { type: 'string', required: true, max: 500, description: 'Adresse complète de la page.' },
  },
  kind: 'server',
  confirm: 'never',
  timeoutMs: 25_000,
  label: (a) => {
    let host = '';
    try { host = new URL(String(a.url)).hostname; } catch { host = String(a.url ?? '').slice(0, 40); }
    return { label: `Lecture de la page ${host}`, spoken: 'Je lis une page web.' };
  },
  async run(ctx, args) {
    const raw = String(args.url);
    const url = normalizeUrl(raw);
    if (!/^https?:\/\//i.test(url)) return { ok: false, summary: 'Adresse refusée (http/https uniquement).', data: 'Refusé : seules les adresses http et https sont lisibles.' };
    if (!ctx.memory.allowedUrls.has(url)) {
      return { ok: false, summary: 'Adresse non autorisée.', data: "Refusé : cette adresse ne figure ni dans la demande de l'utilisateur ni dans les résultats de recherche. Utilise web_search pour trouver une page à lire." };
    }
    let res: Response;
    try {
      res = await safeFetchWithTimeout(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.7', Accept: 'text/html,text/plain,application/xhtml+xml,application/json;q=0.8' }, signal: ctx.signal }, 12_000, 4, fetchDeps(ctx));
    } catch (err: any) {
      if (ctx.signal.aborted) throw err;
      const msg = String(err?.message || 'erreur réseau');
      const refused = /SSRF|non sécurisée|non publique|DNS/i.test(msg);
      return { ok: false, summary: refused ? 'Adresse refusée par la protection réseau.' : 'Page injoignable.', data: `Échec de la lecture : ${msg.slice(0, 200)}` };
    }
    if (!res.ok) return { ok: false, summary: `La page a répondu HTTP ${res.status}.`, data: `Échec : HTTP ${res.status}.` };
    const type = (res.headers.get('content-type') || '').toLowerCase();
    if (type && !/^(text\/|application\/(xhtml\+xml|json|xml))/.test(type)) {
      return { ok: false, summary: 'Type de contenu non lisible.', data: `Refusé : type "${type.slice(0, 60)}" non pris en charge (texte et HTML uniquement).` };
    }
    const body = await readCapped(res, MAX_BODY_BYTES, ctx.signal);
    const parsed = /html|xml/.test(type) || !type ? htmlToText(body) : { title: '', text: body.trim() };
    if (parsed.text.length < 40) return { ok: false, summary: 'Page vide ou illisible.', data: 'Échec : la page ne contient presque pas de texte (elle demande peut-être JavaScript).' };
    const text = parsed.text.slice(0, 5500);
    return { ok: true, summary: `Page lue : ${parsed.title || new URL(url).hostname} (${parsed.text.length} caractères).`, data: `Titre : ${parsed.title || '(sans titre)'}\nAdresse : ${url}\nContenu :\n${text}` };
  },
};

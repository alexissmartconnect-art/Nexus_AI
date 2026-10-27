/**
 * Outils web du mini-agent : recherche gratuite multi-moteurs (DuckDuckGo, Brave, Bing, Bing/Google Actualités, Wikipédia)
 * et lecture de page avec date de publication.
 * Tout passe par safeFetchWithTimeout (SSRF : IP privées, métadonnées cloud, redirections, rebinding DNS).
 * read_url n'ouvre que des adresses que l'utilisateur a données ou que la recherche a renvoyées : une page
 * piégée ne peut pas faire sortir de données vers une adresse arbitraire.
 */
import { safeFetchWithTimeout } from '../../security/ssrf';
import type { AgentTool, ToolContext } from '../types';
import { needsFreshness } from '../freshness';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const MAX_BODY_BYTES = 1_500_000;

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  /** Date de publication connue (ISO), surtout pour les moteurs d'actualité. */
  date?: string;
  /** Nom du média quand l'adresse est une redirection non lisible. */
  site?: string;
  /** false : l'adresse ne peut pas être lue par read_url (redirection JavaScript). */
  readable?: boolean;
}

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


/** Bing (HTML) : les liens passent par /ck/a?...&u=a1<base64url de l'adresse réelle>. */
export function decodeBingLink(href: string): string {
  const h = decodeEntities(href);
  try {
    const u = new URL(h);
    const enc = u.searchParams.get('u');
    if (enc && /^a1/.test(enc)) {
      const real = Buffer.from(enc.slice(2).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
      if (/^https?:\/\//i.test(real)) return real;
    }
  } catch { /* adresse brute */ }
  return h;
}

export function parseBing(html: string): SearchResult[] {
  const out: SearchResult[] = [];
  for (const b of html.split(/<li class="b_algo"/i).slice(1)) {
    const block = b.split(/<\/li>/i)[0];
    const h = block.match(/<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!h) continue;
    const url = normalizeUrl(decodeBingLink(h[1]));
    const title = stripTags(h[2]);
    const snip = block.match(/<p[^>]*class="[^"]*b_lineclamp[^"]*"[^>]*>([\s\S]*?)<\/p>/i) || block.match(/<div class="b_caption[^"]*"[^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i);
    if (!/^https?:\/\//i.test(url) || /(^|\.)bing\.com$/.test(new URL(url).hostname) || !title) continue;
    out.push({ title, url, snippet: snip ? stripTags(snip[1]) : '' });
  }
  return out;
}

function isoOf(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const d = new Date(raw.trim());
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

/** Bing Actualités (RSS) : adresse réelle dans le paramètre url=, date dans pubDate. */
export function parseBingNewsRss(xml: string): SearchResult[] {
  const out: SearchResult[] = [];
  for (const it of xml.split(/<item>/i).slice(1)) {
    const title = stripTags(it.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '');
    const link = decodeEntities(it.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || '');
    let real = link;
    try { const u = new URL(link); const q = u.searchParams.get('url'); if (q) real = q; } catch { /* garde */ }
    const desc = stripTags(decodeEntities(it.match(/<description>([\s\S]*?)<\/description>/i)?.[1] || ''));
    const site = stripTags(it.match(/<News:Source>([\s\S]*?)<\/News:Source>/i)?.[1] || '') || undefined;
    const date = isoOf(it.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1]);
    if (!title || !/^https?:\/\//i.test(real) || /(^|\.)bing\.com$/.test(new URL(real).hostname)) continue;
    out.push({ title, url: normalizeUrl(real), snippet: desc, date, ...(site ? { site } : {}) });
  }
  return out;
}

/** Google Actualités (RSS) : titres, médias et dates fiables, mais adresses = redirections non lisibles. */
export function parseGoogleNewsRss(xml: string): SearchResult[] {
  const out: SearchResult[] = [];
  for (const it of xml.split(/<item>/i).slice(1)) {
    const title = stripTags(it.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '');
    const link = decodeEntities(it.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || '').trim();
    const site = stripTags(it.match(/<source[^>]*>([\s\S]*?)<\/source>/i)?.[1] || '') || undefined;
    const date = isoOf(it.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1]);
    if (!title || !/^https?:\/\//i.test(link)) continue;
    out.push({ title, url: normalizeUrl(link), snippet: site ? `Source : ${site}` : '', date, site, readable: false });
  }
  return out;
}

const PAGE_DATE_PATTERNS = [
  /<meta[^>]+(?:property|name|itemprop)=["'](?:article:published_time|og:article:published_time|datePublished|date|pubdate|publishdate|dc\.date(?:\.issued)?|parsely-pub-date|sailthru\.date)["'][^>]*content=["']([^"']+)["']/i,
  /<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name|itemprop)=["'](?:article:published_time|datePublished|date|pubdate|publishdate|dc\.date(?:\.issued)?)["']/i,
  /"datePublished"\s*:\s*"([^"]+)"/i,
  /<time[^>]+datetime=["']([^"']+)["']/i,
  /<meta[^>]+(?:property|itemprop)=["'](?:article:modified_time|og:updated_time|dateModified)["'][^>]*content=["']([^"']+)["']/i,
  /"dateModified"\s*:\s*"([^"]+)"/i,
];

/** Date de publication d'une page HTML (métadonnées usuelles), au format ISO ; undefined si introuvable. */
export function extractPageDate(html: string): string | undefined {
  const head = html.slice(0, 400_000);
  for (const re of PAGE_DATE_PATTERNS) {
    const m = head.match(re);
    const iso = isoOf(m?.[1]);
    if (iso) return iso;
  }
  return undefined;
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

type Engine = 'ddg' | 'brave' | 'bing' | 'bingnews' | 'gnews' | 'wikipedia';

/** Ordre des moteurs gratuits (sans clé). Questions d'actualité : moteurs d'actualité datés d'abord. */
export function engineOrder(fresh: boolean): Engine[] {
  return fresh ? ['bingnews', 'brave', 'bing', 'ddg', 'gnews', 'wikipedia'] : ['ddg', 'brave', 'bing', 'bingnews', 'gnews', 'wikipedia'];
}

function engineUrl(engine: Exclude<Engine, 'wikipedia'>, q: string): string {
  const e = encodeURIComponent(q);
  switch (engine) {
    case 'ddg': return `https://html.duckduckgo.com/html/?q=${e}&kl=fr-fr`;
    case 'brave': return `https://search.brave.com/search?q=${e}&source=web`;
    case 'bing': return `https://www.bing.com/search?q=${e}&setlang=fr&cc=fr`;
    case 'bingnews': return `https://www.bing.com/news/search?q=${e}&format=rss&setlang=fr`;
    case 'gnews': return `https://news.google.com/rss/search?q=${e}&hl=fr&gl=FR&ceid=FR:fr`;
  }
}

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
  const url = engineUrl(engine, query);
  const res = await safeFetchWithTimeout(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.7' }, signal: ctx.signal }, 9_000, 3, fetchDeps(ctx));
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  const body = await readCapped(res, 2_000_000, ctx.signal);
  switch (engine) {
    case 'ddg': return parseDuckDuckGo(body);
    case 'brave': return parseBrave(body);
    case 'bing': return parseBing(body);
    case 'bingnews': return parseBingNewsRss(body);
    case 'gnews': return parseGoogleNewsRss(body);
  }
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
  timeoutMs: 45_000,
  label: (a) => ({ label: `Recherche web : « ${String(a.query ?? '').slice(0, 80)} »`, spoken: 'Je cherche sur le web.' }),
  async run(ctx, args) {
    const query = String(args.query);
    const max = typeof args.max_results === 'number' ? args.max_results : 5;
    const errors: string[] = [];
    const fresh = needsFreshness(query, new Date(ctx.now()));
    // Question évolutive : on fusionne 2 moteurs (actualité daté + web) pour croiser les sources ; sinon le 1er qui répond.
    const wanted = fresh ? 2 : 1;
    const merged: SearchResult[] = [];
    let successes = 0;
    for (const engine of engineOrder(fresh)) {
      try {
        const results = await searchOnce(ctx, engine, query);
        if (results.length === 0) { errors.push(`${engine} : aucun résultat exploitable`); continue; }
        for (const r of results) if (!merged.some((m) => m.url === r.url)) merged.push(r);
        successes++;
        if (successes >= wanted || (!fresh && merged.length >= 1)) break;
      } catch (err: any) {
        if (ctx.signal.aborted) throw err;
        errors.push(`${engine} : ${String(err?.message || 'erreur').slice(0, 120)}`);
      }
    }
    if (merged.length === 0) {
      return { ok: false, summary: 'Recherche web indisponible.', data: `Échec de la recherche : ${errors.join(' ; ')}. Réessaie avec d'autres mots ou réponds sans recherche.` };
    }
    // Entrelace pour garder des résultats de chaque moteur, les plus récents d'abord parmi les datés.
    const results = (fresh ? [...merged].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')) : merged).slice(0, max);
    ctx.memory.sources ??= [];
    for (const r of results) {
      if (r.readable !== false) ctx.memory.allowedUrls.add(normalizeUrl(r.url));
      ctx.memory.sources.push({ url: normalizeUrl(r.url), title: r.title, date: r.date, kind: 'search', site: r.site, readable: r.readable });
    }
    const fmt = (d?: string) => (d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }) : 'date inconnue');
    const data = results
      .map((r, i) => `${i + 1}. ${r.title}\n   ${r.readable === false ? `(lien non lisible${r.site ? ` — ${r.site}` : ''})` : r.url}\n   Date : ${fmt(r.date)}\n   ${r.snippet.slice(0, 260)}`)
      .join('\n');
    return { ok: true, summary: `${results.length} résultat(s) pour « ${query.slice(0, 60)} ».`, data };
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
    const isHtml = /html|xml/.test(type) || !type;
    const parsed = isHtml ? htmlToText(body) : { title: '', text: body.trim() };
    const pageDate = isHtml ? extractPageDate(body) : undefined;
    if (parsed.text.length < 40) return { ok: false, summary: 'Page vide ou illisible.', data: 'Échec : la page ne contient presque pas de texte (elle demande peut-être JavaScript).' };
    const text = parsed.text.slice(0, 5500);
    ctx.memory.sources ??= [];
    const known = ctx.memory.sources.find((x) => x.url === url);
    const dateIso = pageDate ?? known?.date;
    ctx.memory.sources = ctx.memory.sources.filter((x) => x.url !== url);
    ctx.memory.sources.push({ url, title: parsed.title || undefined, date: dateIso, kind: 'page' });
    const dateLine = dateIso ? new Date(dateIso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }) : 'inconnue (aucune date détectée sur la page)';
    return { ok: true, summary: `Page lue : ${parsed.title || new URL(url).hostname} (${parsed.text.length} caractères).`, data: `Titre : ${parsed.title || '(sans titre)'}\nAdresse : ${url}\nDate de publication de la page : ${dateLine}\nContenu :\n${text}` };
  },
};

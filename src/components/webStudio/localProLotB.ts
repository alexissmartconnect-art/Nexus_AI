/**
 * Lot B — fonctions métier optionnelles des sites « Service local pro ».
 * Chaque option est désactivée par défaut, sans dépendance payante, et fonctionne en export statique (Hostinger).
 */
import type { LocalProPlan } from './localProSite';

export interface SiteFeatures {
  /** URL publique Cal.com ou Calendly : bouton « Prendre rendez-vous », iframe chargée au clic. */
  bookingUrl?: string;
  /** Bouton WhatsApp flottant + appel direct (numéro du plan). */
  whatsapp?: boolean;
  /** Version anglaise /en/ (hreflang + sélecteur de langue). */
  multilingual?: boolean;
  /** Service worker : pages statiques consultables hors-ligne. */
  pwa?: boolean;
  /** Simulateur de devis côté navigateur, à partir des services/prix. */
  quote?: boolean;
  /** 3 articles statiques + flux RSS + entrées sitemap. */
  blog?: boolean;
  /** Extrait de statistiques sans cookies (Umami, GoatCounter, Plausible) collé par l'utilisateur. */
  analyticsSnippet?: string;
  /** Filtres de services (onglets accessibles). */
  serviceFilters?: boolean;
  /** Lot C — effets avancés (tous désactivés par défaut). */
  effects?: import('./localProLotC').SiteEffects;
}

export interface BlogArticle { slug: string; title: string; excerpt: string; body: string[]; date: string }

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export const slugify = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'article';

/** Accepte uniquement une URL https Cal.com / Calendly (sinon rien). */
export function safeBookingUrl(u?: string): string | null {
  if (!u) return null;
  try {
    const url = new URL(u.trim());
    if (url.protocol !== 'https:') return null;
    if (!/(^|\.)(cal\.com|calendly\.com)$/i.test(url.hostname)) return null;
    return url.toString();
  } catch { return null; }
}

/** Extrait d'analytics accepté seulement s'il s'agit de balises <script> d'un fournisseur sans cookies connu. */
export function safeAnalyticsSnippet(s?: string): string | null {
  const t = (s || '').trim();
  if (!t || t.length > 1500) return null;
  if (!/^(\s*<script\b[^>]*>[\s\S]*?<\/script>\s*)+$/i.test(t)) return null;
  const hosts = [...t.matchAll(/src=["']([^"']+)["']/gi)].map((m) => { try { return new URL(m[1], 'https://x.invalid').hostname; } catch { return ''; } });
  if (!hosts.length) return null;
  const ok = /(umami\.is|umami\.|goatcounter\.com|plausible\.io|plausible\.)/i;
  return hosts.every((h) => ok.test(h)) ? t : null;
}

export const waNumber = (phone: string) => phone.replace(/[^\d+]/g, '').replace(/^\+/, '').replace(/^0/, '33');

export function normalizeBlog(raw: any, p: LocalProPlan): BlogArticle[] {
  const today = new Date();
  const date = (i: number) => new Date(today.getTime() - i * 14 * 86400000).toISOString().slice(0, 10);
  const list = Array.isArray(raw) ? raw.filter((a) => a && typeof a.title === 'string').slice(0, 3) : [];
  const out: BlogArticle[] = list.map((a, i) => ({
    slug: slugify(a.title),
    title: String(a.title).slice(0, 90),
    excerpt: String(a.excerpt || '').slice(0, 200),
    body: (Array.isArray(a.body) ? a.body : String(a.body || '').split(/\n+/)).map((x: unknown) => String(x).trim()).filter(Boolean).slice(0, 8).map((x: string) => x.slice(0, 900)),
    date: date(i),
  }));
  // Repli déterministe : articles tirés des services et de la FAQ (aucun appel IA).
  for (let i = out.length; i < 3; i++) {
    const s = p.services[i % p.services.length];
    const f = p.faq[i % Math.max(1, p.faq.length)];
    const title = `${s.title} à ${p.city} : nos conseils`;
    out.push({ slug: slugify(title), title, excerpt: s.description, body: [s.description, f ? `${f.q} ${f.a}` : '', `Besoin d’aide ? ${p.businessName} intervient à ${p.city} et alentours. Appelez le ${p.phone}.`].filter(Boolean), date: date(i) });
  }
  const seen = new Set<string>();
  for (const a of out) { while (seen.has(a.slug)) a.slug += '-2'; seen.add(a.slug); }
  return out;
}

/** Prix « dès 49 € », « 35 €/h » → 49 / 35 ; « sur devis » → null. */
export const parsePrice = (s?: string): number | null => {
  const m = (s || '').replace(/\s/g, '').match(/(\d+(?:[.,]\d+)?)/);
  return m ? Number(m[1].replace(',', '.')) : null;
};

export const LOT_B_CSS = `
/* Lot B */
.fab-stack{position:fixed;right:16px;bottom:16px;z-index:60;display:flex;flex-direction:column;gap:10px}
.fab{width:54px;height:54px;border-radius:50%;display:grid;place-items:center;color:#fff;box-shadow:0 8px 24px rgba(0,0,0,.25);text-decoration:none}
.fab:focus-visible{outline:3px solid var(--text);outline-offset:3px}
.fab-wa{background:#1f8f4e}.fab-call{background:var(--accent)}
.booking-box{border:1px solid var(--line);border-radius:var(--radius,16px);padding:24px;background:var(--surface)}
.booking-frame{width:100%;min-height:640px;border:0;border-radius:12px;background:#fff}
.quote{display:grid;gap:12px;max-width:640px}.quote-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border:1px solid var(--line);border-radius:12px}
.quote fieldset{border:0;padding:0;margin:0;display:grid;gap:10px}
.quote-row input{width:20px;height:20px;accent-color:var(--accent)}.quote-total{font-size:1.4rem;font-weight:700}
.filters{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 20px}.filters button{border:1px solid var(--line);background:transparent;color:var(--text);padding:8px 14px;border-radius:999px;cursor:pointer;font:inherit}
.filters button[aria-pressed="true"]{background:var(--accent);color:#fff;border-color:var(--accent)}
.posts{display:grid;gap:20px;grid-template-columns:repeat(auto-fit,minmax(240px,1fr))}.post-card{border:1px solid var(--line);border-radius:var(--radius,16px);padding:22px;background:var(--surface)}
.post-card a{color:var(--text)}.article{max-width:720px;margin:0 auto;padding:120px 20px 80px}.article p{line-height:1.75}
.lang-switch{font-weight:600;text-decoration:none;color:var(--text);border:1px solid var(--line);border-radius:999px;padding:6px 10px;font-size:.8rem}
@media (prefers-reduced-motion: reduce){.fab{transition:none}}
`;

export const LOT_B_JS = `
// Lot B : réservation chargée au clic, filtres de services, simulateur de devis, service worker
(function () {
  var b = document.getElementById('booking-load');
  if (b) b.addEventListener('click', function () {
    var box = document.getElementById('booking-embed');
    var f = document.createElement('iframe');
    f.src = b.getAttribute('data-src'); f.title = 'Prise de rendez-vous en ligne'; f.className = 'booking-frame'; f.loading = 'lazy';
    box.innerHTML = ''; box.appendChild(f); b.hidden = true;
  });
  var filters = document.querySelectorAll('[data-filter]');
  filters.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var v = btn.getAttribute('data-filter');
      filters.forEach(function (o) { o.setAttribute('aria-pressed', String(o === btn)); });
      document.querySelectorAll('#services [data-cat]').forEach(function (el) { el.hidden = v !== 'all' && el.getAttribute('data-cat') !== v; });
    });
  });
  var q = document.getElementById('quote-form');
  if (q) {
    var out = document.getElementById('quote-total');
    var upd = function () {
      var t = 0, n = 0;
      q.querySelectorAll('input[type=checkbox]:checked').forEach(function (c) { t += Number(c.getAttribute('data-price')) || 0; n++; });
      out.textContent = n ? 'À partir de ' + t.toLocaleString('fr-FR') + ' € TTC (estimation)' : 'Cochez une ou plusieurs prestations';
    };
    q.addEventListener('change', upd); upd();
  }
  if ('serviceWorker' in navigator && document.documentElement.hasAttribute('data-sw')) {
    window.addEventListener('load', function () { navigator.serviceWorker.register(document.documentElement.getAttribute('data-sw')).catch(function () {}); });
  }
})();
`;

export function serviceWorker(pages: string[], version: string): string {
  const assets = ['./', ...pages.map((p) => './' + p), './style.css', './script.js', './favicon.svg', './site.webmanifest'];
  return `// Service worker : pages statiques disponibles hors-ligne (réseau d'abord, cache en secours)
var CACHE = 'site-${version}';
var ASSETS = ${JSON.stringify([...new Set(assets)])};
self.addEventListener('install', function (e) { e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(function (r) { var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); return r; }).catch(function () { return caches.match(e.request).then(function (r) { return r || caches.match('./'); }); }));
});
`;
}

export function bookingSection(url: string): string {
  return `  <section id="rendez-vous" class="section" aria-labelledby="rdv-title">
    <div class="container reveal"><div class="section-head"><p class="kicker mono">Rendez-vous</p><h2 id="rdv-title">Réservez <em>en ligne.</em></h2></div>
      <div class="booking-box"><div id="booking-embed"><p class="lead">Choisissez un créneau dans notre agenda en ligne. L’agenda se charge uniquement si vous cliquez (aucun traceur avant).</p></div>
        <button class="btn btn-primary" id="booking-load" type="button" data-src="${esc(url)}">Prendre rendez-vous</button>
        <p class="muted"><a href="${esc(url)}" target="_blank" rel="noopener">Ouvrir l’agenda dans un nouvel onglet</a> · ou <a href="#contact">écrivez-nous via le formulaire</a>.</p></div>
    </div>
  </section>`;
}

export function quoteSection(p: LocalProPlan): string {
  const priced = p.services.map((s) => ({ s, v: parsePrice(s.price) })).filter((x) => x.v !== null);
  if (!priced.length) return '';
  return `  <section id="devis" class="section" aria-labelledby="devis-title">
    <div class="container reveal"><div class="section-head"><p class="kicker mono">Simulateur</p><h2 id="devis-title">Estimez <em>votre devis.</em></h2></div>
      <form class="quote" id="quote-form" onsubmit="return false"><fieldset><legend class="muted">Prestations souhaitées</legend>
        ${priced.map(({ s, v }, i) => `<label class="quote-row" for="q-${i}"><span>${esc(s.title)} <span class="muted">(${esc(s.price)})</span></span><input id="q-${i}" type="checkbox" data-price="${v}"></label>`).join('\n        ')}
      </fieldset><p class="quote-total" id="quote-total" role="status" aria-live="polite"></p><p class="muted">Estimation indicative hors déplacement exceptionnel ; le devis écrit et gratuit fait foi. <a href="#contact">Demander mon devis</a></p></form>
    </div>
  </section>`;
}

export function blogSection(posts: BlogArticle[], prefix = ''): string {
  return `  <section id="actualites" class="section" aria-labelledby="blog-title">
    <div class="container reveal"><div class="section-head"><p class="kicker mono">Actualités</p><h2 id="blog-title">Conseils <em>&amp; actualités.</em></h2></div>
      <div class="posts">${posts.map((a) => `<article class="post-card"><p class="mono muted"><time datetime="${a.date}">${a.date.split('-').reverse().join('/')}</time></p><h3><a href="${prefix}blog/${a.slug}.html">${esc(a.title)}</a></h3><p>${esc(a.excerpt)}</p></article>`).join('')}</div>
      <p><a href="${prefix}rss.xml">Flux RSS</a></p></div>
  </section>`;
}

export function rssFeed(p: LocalProPlan, posts: BlogArticle[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>${esc(p.businessName)} — Actualités</title><link>${esc(p.siteUrl)}/</link><description>${esc(p.tagline)}</description><language>fr-fr</language>
${posts.map((a) => `<item><title>${esc(a.title)}</title><link>${esc(p.siteUrl)}/blog/${a.slug}.html</link><guid>${esc(p.siteUrl)}/blog/${a.slug}.html</guid><pubDate>${new Date(a.date + 'T08:00:00Z').toUTCString()}</pubDate><description>${esc(a.excerpt)}</description></item>`).join('\n')}
</channel></rss>
`;
}

export function fabs(p: LocalProPlan, tel: string): string {
  return `<div class="fab-stack"><a class="fab fab-wa" href="https://wa.me/${waNumber(p.phone)}" target="_blank" rel="noopener" aria-label="Nous écrire sur WhatsApp"><svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.8s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.4.6-.3.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.7-.1l1.9.9c.3.1.5.2.5.3.1.2.1.7-.1 1.3Z"/></svg></a><a class="fab fab-call" href="${tel}" aria-label="Appeler le ${esc(p.phone)}"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2"/></svg></a></div>`;
}

/** Libellés d'interface FR → EN pour la page /en/ (le contenu vient de la traduction du modèle). */
export const EN_CHROME: [string, string][] = [
  ['Aller au contenu', 'Skip to content'], ['Navigation principale', 'Main navigation'], ['>Méthode<', '>Method<'], ['>Tarifs<', '>Pricing<'], ['>Avis<', '>Reviews<'],
  ['Demander un devis gratuit', 'Get a free quote'], ['Demander un devis', 'Get a quote'], ['Me contacter', 'Contact me'], ['Disponible', 'Available'],
  ['Tout ce dont vous avez besoin, <em>au même endroit.</em>', 'Everything you need, <em>in one place.</em>'], ['Des prix clairs, <em>annoncés à l’avance.</em>', 'Clear prices, <em>announced upfront.</em>'],
  ['Simple, rapide, <em>transparent.</em>', 'Simple, fast, <em>transparent.</em>'], ['Ils nous font <em>confiance.</em>', 'They <em>trust us.</em>'], ['Questions <em>fréquentes.</em>', 'Frequently asked <em>questions.</em>'],
  ['Un artisan de proximité, <em>engagé.</em>', 'A local, <em>committed</em> professional.'], ['>Avis clients<', '>Customer reviews<'], ['>À propos<', '>About<'], ['>Choisir<', '>Choose<'], ['Le plus choisi', 'Most popular'],
  ['Créneaux disponibles cette semaine', 'Slots available this week'], ['Parlons de <em>votre besoin.</em>', 'Let’s talk about <em>your needs.</em>'],
  ['Réponse sous 24 h ouvrées. Pour une urgence, appelez directement.', 'Reply within 24 business hours. For emergencies, please call.'],
  ['>Nom<', '>Name<'], ['>Téléphone <span class="muted">(facultatif)</span>', '>Phone <span class="muted">(optional)</span>'], ['>Votre demande<', '>Your request<'],
  ['J’accepte que mes données soient utilisées pour répondre à ma demande', 'I agree that my data may be used to answer my request'], ['>confidentialité<', '>privacy<'], ['Envoyer ma demande', 'Send my request'],
  ['>Horaires<', '>Opening hours<'], ['>Légal<', '>Legal<'], ['Mentions légales', 'Legal notice'], ['Tous droits réservés.', 'All rights reserved.'], ['Haut de page ↑', 'Back to top ↑'], ['et alentours.', 'and surrounding area.'],
  ['Basculer thème clair / sombre', 'Toggle light / dark theme'], ['Ouvrir le menu', 'Open menu'], [', accueil"', ', home"'],
  ['Nous écrire sur WhatsApp', 'Message us on WhatsApp'], ['aria-label="Appeler le', 'aria-label="Call'],
];

/** Champs textuels envoyés au modèle pour la traduction anglaise (un seul appel). */
export const EN_FIELDS = ['tagline', 'heroTitle', 'heroAccent', 'heroSubtitle', 'activity', 'about', 'stats', 'steps', 'services', 'pricing', 'testimonials', 'faq', 'hours'] as const;
export const EN_SYSTEM_PROMPT = 'Translate the values of this JSON from French to natural, professional British English. Keep keys, numbers, prices, names, structure and order identical. Answer with the JSON only.';

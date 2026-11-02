/**
 * Profils de site : TOUTE idée passe par le pipeline plan → construction (identité, photos, lots A/B/C).
 * Le type détecté adapte le plan demandé au modèle, les libellés, les sections propres au type et les images.
 * Module pur (testable sous Node).
 */
import { esc, type LocalProPlan } from './localProSite';

export type SiteType = 'local' | 'creator' | 'saas' | 'association' | 'event' | 'personal';

const RULES: { id: SiteType; re: RegExp }[] = [
  { id: 'creator', re: /bande dessin|\bbd\b|comics?\b|manga|illustrat|portfolio|artiste|auteur|autrice|écrivain|ecrivain|romanci|musicien|groupe de musique|graphiste|tatou|sculpt|plasticien|céramiste|ceramiste|créateur de (?!site)|createur de (?!site)|créatrice|creatrice|dessinat|animat(eur|rice) 2d|game ?design|studio d['’]animation|personnages?\b/i },
  { id: 'saas', re: /\bsaas\b|logiciel|application|\bapp\b|startup|start-up|plateforme|\bapi\b|outil en ligne|extension chrome|intelligence artificielle|\bia\b|no-?code/i },
  { id: 'association', re: /association|\basso\b|\bong\b|bénévol|benevol|fondation|caritati|solidari|club (de|sportif)|amicale|collectif/i },
  { id: 'event', re: /festival|salon (du|de la|des)|conférence|conference|mariage|concert|événement|evenement|meetup|hackathon|séminaire|seminaire|gala|exposition/i },
  { id: 'personal', re: /\bcv\b|marque personnelle|personal brand|blog personnel|influenceu|créateur de contenu|createur de contenu|youtubeu|podcast|conférencier|conferencier|consultant indépendant|freelance/i },
];

/** Type de site déduit de la demande. Tout ce qui n'est pas reconnu = entreprise locale (le cas le plus courant). */
export function detectSiteType(prompt: string): SiteType {
  for (const r of RULES) if (r.re.test(prompt)) return r.id;
  return 'local';
}

interface Profile {
  label: string;
  /** Consignes ajoutées au prompt du plan. */
  guidance: string;
  schemaHint: string;
  /** Images illustrées générées (sujets créatifs/fictifs) plutôt que photos de stock. */
  illustrated: boolean;
  peopleTitle: [string, string, string];
  chrome: [string, string][];
  newsletter?: string;
}

const COMMON_CHROME = (cta: string, cta2: string): [string, string][] => [
  ['Demander un devis gratuit', cta], ['Demander un devis', cta2], ['Créneaux disponibles cette semaine', 'Réponse rapide par e-mail'], ['— prise en charge', '— en bref'],
];

export const SITE_PROFILES: Record<SiteType, Profile> = {
  local: { label: 'Entreprise locale', guidance: '', schemaHint: '', illustrated: false, peopleTitle: ['Équipe', 'L’équipe', 'à votre service.'], chrome: [] },
  creator: {
    label: 'Portfolio / créateur',
    guidance: `C'est un site d'ARTISTE / CRÉATEUR (marque personnelle), PAS un commerce local : pas de dépannage, pas de zone d'intervention.
- "services" = 6 œuvres, séries ou offres créatives (albums, planches, commandes, ateliers, dédicaces, tirages), avec prix seulement si pertinent.
- "steps" = déroulé d'une commande (brief, croquis, encrage/couleur, livraison).
- "pricing" = offres de commande (ex. portrait illustré, planche personnalisée, couverture), en €.
- "testimonials" = lecteurs, éditeurs, clients ; "stats" = albums, planches, lecteurs, années.
- "people" = 2 à 4 personnages ou figures de l'univers : [{"name":"","role":"rôle dans l'univers","description":"1-2 phrases vivantes"}].
- "gallery" = 6 œuvres : [{"title":"","caption":"1 phrase"}].
- "imagePrompt" = description EN ANGLAIS du style visuel et des sujets (ex. "colorful comic book art, crazy cartoon duck and friendly android, bold ink lines").
- "city" peut rester la ville de l'atelier ; "areaServed" = ["France","International"].`,
    schemaHint: 'Person',
    illustrated: true,
    peopleTitle: ['Univers', 'Les personnages', 'de l’univers.'],
    chrome: [
      ...COMMON_CHROME('Commander une illustration', 'Me contacter'),
      ['>Services<', '>Œuvres<'], ['>Méthode<', '>Commandes<'], ['>Tarifs<', '>Tarifs<'],
      ['Tout ce dont vous avez besoin, <em>au même endroit.</em>', 'Œuvres, séries <em>et créations.</em>'],
      ['Simple, rapide, <em>transparent.</em>', 'Une commande, <em>de l’idée à la planche.</em>'],
      ['Des prix clairs, <em>annoncés à l’avance.</em>', 'Commandes <em>et commissions.</em>'],
      ['Un artisan de proximité, <em>engagé.</em>', 'Derrière <em>les planches.</em>'],
      ['Nos réalisations <em>en images.</em>', 'Galerie <em>d’œuvres.</em>'], ['>Avis clients<', '>Ils en parlent<'], ['Ils nous font <em>confiance.</em>', 'Lecteurs <em>et éditeurs.</em>'],
      ['Parlons de <em>votre besoin.</em>', 'Un projet, <em>une commande ?</em>'], ['Réponse sous 24 h ouvrées. Pour une urgence, appelez directement.', 'Commandes, dédicaces, presse : réponse sous 48 h.'],
      ['aria-label="Zone d’intervention"', 'aria-label="Diffusion"'],
    ],
    newsletter: 'Recevez les nouvelles planches, les dates de dédicace et les tirages limités.',
  },
  saas: {
    label: 'SaaS / startup',
    guidance: `C'est un site de PRODUIT NUMÉRIQUE (SaaS / application), pas un commerce local.
- "services" = 6 fonctionnalités clés avec bénéfice concret (pas de prix).
- "steps" = 4 étapes de prise en main ; "pricing" = 3 offres mensuelles (Gratuit, Pro, Équipe) ; "stats" = utilisateurs, temps gagné, disponibilité, note.
- "people" = 3 cas d'usage ou profils clients : [{"name":"profil","role":"secteur","description":"résultat obtenu"}].
- "gallery" = 6 écrans ou usages : [{"title":"","caption":""}].
- "imagePrompt" = EN ANGLAIS, style visuel du produit (ex. "clean saas dashboard ui, analytics charts, modern isometric illustration").
- "areaServed" = ["France","Europe"].`,
    schemaHint: 'SoftwareApplication',
    illustrated: true,
    peopleTitle: ['Cas d’usage', 'Pour qui', 'concrètement ?'],
    chrome: [
      ...COMMON_CHROME('Essayer gratuitement', 'Essai gratuit'),
      ['>Services<', '>Fonctionnalités<'], ['>Méthode<', '>Démarrer<'],
      ['Tout ce dont vous avez besoin, <em>au même endroit.</em>', 'Tout votre flux, <em>dans un seul outil.</em>'],
      ['Simple, rapide, <em>transparent.</em>', 'Opérationnel <em>en 5 minutes.</em>'],
      ['Un artisan de proximité, <em>engagé.</em>', 'Pourquoi <em>nous existons.</em>'], ['Nos réalisations <em>en images.</em>', 'Le produit <em>en images.</em>'],
      ['Parlons de <em>votre besoin.</em>', 'Une question, <em>une démo ?</em>'], ['Réponse sous 24 h ouvrées. Pour une urgence, appelez directement.', 'Réponse de l’équipe produit sous 24 h.'],
      ['aria-label="Zone d’intervention"', 'aria-label="Disponible en"'],
    ],
    newsletter: 'Nouveautés produit, guides et accès anticipé aux fonctionnalités.',
  },
  association: {
    label: 'Association',
    guidance: `C'est un site d'ASSOCIATION (loi 1901), pas une entreprise.
- "services" = 6 actions ou programmes ; "steps" = comment s'engager (adhérer, donner, être bénévole, relayer).
- "pricing" = 3 formules : adhésion, don ponctuel, don mensuel (mentionne la réduction d'impôt de 66 %).
- "stats" = bénéficiaires, bénévoles, années, actions ; "testimonials" = bénévoles et bénéficiaires.
- "people" = 3 membres du bureau ou bénévoles : [{"name":"","role":"","description":""}].
- "gallery" = 6 moments d'action ; "imagePrompt" = EN ANGLAIS (ex. "volunteers helping community, warm documentary photography").`,
    schemaHint: 'NGO',
    illustrated: false,
    peopleTitle: ['L’équipe', 'Celles et ceux', 'qui font vivre l’association.'],
    chrome: [
      ...COMMON_CHROME('Nous soutenir', 'Adhérer'),
      ['>Services<', '>Actions<'], ['>Méthode<', '>S’engager<'], ['>Tarifs<', '>Soutenir<'], ['>Choisir<', '>Je soutiens<'],
      ['Tout ce dont vous avez besoin, <em>au même endroit.</em>', 'Nos actions, <em>sur le terrain.</em>'],
      ['Simple, rapide, <em>transparent.</em>', 'Quatre façons <em>de s’engager.</em>'], ['Des prix clairs, <em>annoncés à l’avance.</em>', 'Adhésion <em>et dons.</em>'],
      ['Un artisan de proximité, <em>engagé.</em>', 'Notre <em>mission.</em>'], ['Nos réalisations <em>en images.</em>', 'Nos actions <em>en images.</em>'],
      ['Ils nous font <em>confiance.</em>', 'Ils en <em>témoignent.</em>'], ['Parlons de <em>votre besoin.</em>', 'Rejoignez <em>le mouvement.</em>'],
      ['Réponse sous 24 h ouvrées. Pour une urgence, appelez directement.', 'Bénévoles, partenaires, presse : écrivez-nous.'],
    ],
    newsletter: 'Les nouvelles de l’association, les appels à bénévoles et nos résultats.',
  },
  event: {
    label: 'Événement',
    guidance: `C'est un site d'ÉVÉNEMENT. Le "heroSubtitle" doit contenir la date et le lieu.
- "services" = 6 temps forts du programme ; "steps" = programme horaire en 4 temps (titre = horaire).
- "pricing" = 3 billets ; "stats" = jours, intervenants/artistes, participants, ateliers.
- "people" = 3 ou 4 intervenants / artistes : [{"name":"","role":"","description":""}].
- "gallery" = 6 ambiances ; "imagePrompt" = EN ANGLAIS (ex. "festival crowd at golden hour, stage lights").`,
    schemaHint: 'Event',
    illustrated: false,
    peopleTitle: ['Intervenants', 'Sur scène', 'cette année.'],
    chrome: [
      ...COMMON_CHROME('Réserver mon billet', 'Billetterie'),
      ['>Services<', '>Temps forts<'], ['>Méthode<', '>Programme<'], ['>Tarifs<', '>Billets<'], ['>Choisir<', '>Réserver<'],
      ['Tout ce dont vous avez besoin, <em>au même endroit.</em>', 'Les temps forts, <em>à ne pas manquer.</em>'],
      ['Simple, rapide, <em>transparent.</em>', 'Le programme, <em>heure par heure.</em>'], ['Des prix clairs, <em>annoncés à l’avance.</em>', 'Billetterie <em>ouverte.</em>'],
      ['Un artisan de proximité, <em>engagé.</em>', 'L’esprit <em>de l’événement.</em>'], ['Nos réalisations <em>en images.</em>', 'L’ambiance <em>en images.</em>'],
      ['Parlons de <em>votre besoin.</em>', 'Infos <em>pratiques.</em>'],
    ],
    newsletter: 'Annonces de programmation, ouverture de billetterie et infos pratiques.',
  },
  personal: {
    label: 'Marque personnelle',
    guidance: `C'est un site de MARQUE PERSONNELLE (indépendant, créateur de contenu, consultant).
- "services" = 6 offres ou expertises ; "steps" = méthode de travail ; "pricing" = 3 formules d'accompagnement.
- "people" = 3 projets ou réalisations marquantes : [{"name":"projet","role":"client / année","description":"résultat"}].
- "gallery" = 6 projets ; "imagePrompt" = EN ANGLAIS du style visuel. "areaServed" = ["France","À distance"].`,
    schemaHint: 'Person',
    illustrated: true,
    peopleTitle: ['Projets', 'Projets', 'marquants.'],
    chrome: [
      ...COMMON_CHROME('Travaillons ensemble', 'Me contacter'),
      ['>Services<', '>Expertises<'], ['>Méthode<', '>Méthode<'],
      ['Un artisan de proximité, <em>engagé.</em>', 'Qui <em>suis-je ?</em>'], ['Nos réalisations <em>en images.</em>', 'Projets <em>en images.</em>'],
      ['Parlons de <em>votre besoin.</em>', 'Parlons de <em>votre projet.</em>'],
    ],
    newsletter: 'Une lettre mensuelle : coulisses, conseils et nouveaux projets.',
  },
};

/** Consignes de plan ajoutées au prompt système selon le type. */
export function planGuidance(type: SiteType): string {
  const pr = SITE_PROFILES[type];
  if (type === 'local') return '\nAjoute aussi "gallery": [{"title":"","caption":""}] (6 réalisations) et "imagePrompt" (EN ANGLAIS, sujets photo du métier).';
  return `\n\nTYPE DE SITE : ${pr.label}.\n${pr.guidance}\nPour "schemaType", utilise "${pr.schemaHint}". Ajoute la clé "siteType":"${type}".`;
}

export interface PlanExtras {
  siteType: SiteType;
  imagePrompt: string;
  gallery: { title: string; caption: string }[];
  people: { name: string; role: string; description: string }[];
}

const s = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export function normalizeExtras(raw: any, fallbackType: SiteType): PlanExtras {
  const r = raw && typeof raw === 'object' ? raw : {};
  const t = (Object.keys(SITE_PROFILES) as SiteType[]).includes(r.siteType) ? (r.siteType as SiteType) : fallbackType;
  const list = (v: unknown) => (Array.isArray(v) ? v : []);
  return {
    siteType: t,
    imagePrompt: s(r.imagePrompt, 240).replace(/[^\w\s,.'-]/g, ' '),
    gallery: list(r.gallery).map((g: any) => ({ title: s(g?.title, 60), caption: s(g?.caption, 160) })).filter((g) => g.title).slice(0, 8),
    people: list(r.people).map((g: any) => ({ name: s(g?.name, 50), role: s(g?.role, 60), description: s(g?.description, 220) })).filter((g) => g.name && g.description).slice(0, 4),
  };
}

/** Champs indispensables pour éviter qu'un plan incomplet retombe sur le contenu d'exemple (dépannage informatique). */
export function missingPlanKeys(raw: any, type: SiteType): string[] {
  const r = raw && typeof raw === 'object' ? raw : {};
  const need: [string, number][] = [['services', 4], ['steps', 3], ['testimonials', 2], ['faq', 3], ['stats', 3]];
  if (type !== 'local') need.push(['people', 2], ['gallery', 3]);
  const miss = need.filter(([k, n]) => !Array.isArray(r[k]) || r[k].length < n).map(([k]) => k);
  for (const k of ['businessName', 'heroTitle', 'heroSubtitle', 'about', 'activity']) if (!s(r[k], 999)) miss.push(k);
  return miss;
}

export const illustrationUrl = (prompt: string, i: number, w: number, h: number, seed: string) =>
  `https://image.pollinations.ai/prompt/${encodeURIComponent(`${prompt.slice(0, 220)}, scene ${i + 1}, high quality, no text`)}?width=${w}&height=${h}&seed=${(hashSeed(seed) + i * 97) % 100000}&nologo=true`;
function hashSeed(v: string): number {
  let h = 7;
  for (const c of v) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

function peopleSection(p: LocalProPlan, x: PlanExtras): string {
  if (!x.people.length) return '';
  const [kicker, t1, t2] = SITE_PROFILES[x.siteType].peopleTitle;
  return `  <section id="univers" class="section alt" aria-labelledby="univers-title">
    <div class="container">
      <div class="section-head reveal"><p class="kicker mono">${esc(kicker)}</p><h2 id="univers-title">${esc(t1)} <em>${esc(t2)}</em></h2></div>
      <div class="cards people">${x.people.map((m, i) => `<article class="card person reveal"><div class="person-mark" aria-hidden="true">${esc(m.name.charAt(0))}</div><h3>${esc(m.name)}</h3><p class="mono person-role">${esc(m.role)}</p><p>${esc(m.description)}</p></article>`).join('')}</div>
    </div>
  </section>`;
}

function newsletterSection(x: PlanExtras): string {
  const txt = SITE_PROFILES[x.siteType].newsletter;
  if (!txt) return '';
  return `  <section id="newsletter" class="section" aria-labelledby="nl-title">
    <div class="container newsletter reveal"><div><p class="kicker mono">Lettre d’information</p><h2 id="nl-title">Restez <em>au courant.</em></h2><p class="lead">${esc(txt)}</p></div>
      <form class="nl-form" action="contact.php" method="post" novalidate><label for="nl-email" class="sr-only">E-mail</label><input id="nl-email" name="email" type="email" required placeholder="votre@email.fr" autocomplete="email"><input type="hidden" name="message" value="Inscription lettre d’information"><button class="btn btn-primary" type="submit">S’inscrire</button></form></div>
  </section>`;
}

export const PROFILE_CSS = `
img.img-missing{visibility:hidden}
:has(> img.img-missing){background:radial-gradient(circle at 30% 30%,color-mix(in srgb,var(--accent,#c55) 35%,transparent),transparent 60%),linear-gradient(135deg,color-mix(in srgb,var(--accent,#c55) 18%,var(--bg,#fff)),var(--bg,#fff))}
.people .person-mark{width:56px;height:56px;border-radius:50%;display:grid;place-items:center;font-size:1.5rem;font-weight:800;color:#fff;background:linear-gradient(135deg,var(--accent),color-mix(in srgb,var(--accent) 40%,#000));margin-bottom:.8rem}
.person-role{opacity:.7;font-size:.8rem;margin:-.3rem 0 .5rem}
.newsletter{display:grid;gap:1.5rem;grid-template-columns:1.2fr 1fr;align-items:center}
.nl-form{display:flex;gap:.6rem;flex-wrap:wrap}.nl-form input{flex:1;min-width:200px;padding:.8rem 1rem;border-radius:var(--radius,12px);border:1px solid color-mix(in srgb,currentColor 20%,transparent);background:transparent;color:inherit}
.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.gallery-cap{display:block;padding:.5rem .2rem 0;font-size:.85rem;opacity:.85;text-align:left}
img[src*="pollinations.ai"],img[src^="images/"]{background:linear-gradient(135deg,color-mix(in srgb,var(--accent) 35%,transparent),transparent)}
@media (max-width:760px){.newsletter{grid-template-columns:1fr}}
`;

/** Applique le profil à la page d'accueil FR : libellés, sections propres au type, légendes de galerie. */
export function applyProfile(html: string, p: LocalProPlan, x: PlanExtras): string {
  const prof = SITE_PROFILES[x.siteType];
  let out = html;
  for (const [a, b] of prof.chrome) out = out.split(a).join(b);
  if (x.gallery.length) {
    let i = 0;
    out = out.replace(/(<button type="button" class="gallery-item"[^>]*>)(<img[^>]*>)(<\/button>)/g, (m, a, img, c) => {
      const g = x.gallery[i++];
      return g ? `${a}${img.replace(/alt="[^"]*"/, `alt="${esc(`${g.title} — ${g.caption}`)}"`)}${c}<span class="gallery-cap"><strong>${esc(g.title)}</strong> · ${esc(g.caption)}</span>` : m;
    });
  }
  const extra = [peopleSection(p, x), newsletterSection(x)].filter(Boolean).join('\n\n');
  if (extra) out = out.replace('  <section id="contact"', `${extra}\n\n  <section id="contact"`);
  if (x.people.length) out = out.replace(/(<li><a href="#faq">FAQ<\/a><\/li>)/, `<li><a href="#univers">${esc(prof.peopleTitle[0])}</a></li>$1`);
  return out;
}

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
export interface SiteAudit { ok: boolean; issues: string[]; images: number; words: number }
/** Contrôle qualité déterministe de la page d'accueil : densité, images, emoji en hero, liens internes, sections vides. */
export function auditSite(files: { path: string; content: string }[]): SiteAudit {
  const issues: string[] = [];
  const map = new Map(files.map((f) => [f.path, f.content]));
  const html = map.get('index.html') ?? '';
  const hero = html.match(/<section class="hero"[\s\S]*?<\/section>/)?.[0] ?? '';
  if (!hero) issues.push('hero absent');
  if (EMOJI_RE.test(hero.replace(/<[^>]+>/g, ' '))) issues.push('emoji dans le hero');
  const images = (html.match(/<img\b/g) || []).length;
  if (images < 4) issues.push(`trop peu d'images (${images})`);
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ');
  const words = text.split(/\s+/).filter((w) => w.length > 2).length;
  if (words < 450) issues.push(`contenu trop maigre (${words} mots)`);
  for (const sec of html.match(/<section id="[^"]+"[\s\S]*?<\/section>/g) || []) {
    const id = sec.match(/id="([^"]+)"/)![1];
    const w = sec.replace(/<[^>]+>/g, ' ').split(/\s+/).filter((x) => x.length > 2).length;
    if (w < 12 && !/<img|<iframe|<form/.test(sec)) issues.push(`section vide : ${id}`);
  }
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  for (const m of html.matchAll(/href="([^"]+)"/g)) {
    const u = m[1];
    if (/^(https?:|mailto:|tel:|\/\/|data:)/.test(u)) continue;
    if (u.startsWith('#')) { if (u.length > 1 && !ids.has(u.slice(1))) issues.push(`ancre cassée : ${u}`); continue; }
    const file = u.split('#')[0].split('?')[0];
    if (file && !map.has(file)) issues.push(`lien cassé : ${u}`);
  }
  return { ok: issues.length === 0, issues: [...new Set(issues)], images, words };
}

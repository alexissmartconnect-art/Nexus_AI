/**
 * « Service local pro » : site multi-pages de niveau professionnel pour une entreprise locale.
 *
 * Pipeline en deux temps (plan → construction) :
 *  1. le modèle (gratuit d'abord) rédige UNIQUEMENT un plan de contenu JSON court (activité, services, tarifs,
 *     avis, FAQ, zone, couleurs) — tâche fiable même pour un petit modèle gratuit ;
 *  2. ce module construit le site de façon déterministe : design system (jetons CSS clair/sombre), bibliothèque
 *     de sections, pages légales, formulaire PHP (Hostinger) avec repli mailto, schema.org LocalBusiness + FAQPage,
 *     balises SEO/Open Graph, sitemap.xml, robots.txt. Le rendu ne dépend donc plus de la qualité du HTML du modèle.
 * Le même constructeur sert le modèle intégré « Service local pro » (plan par défaut, sans IA).
 */
import type { WebProjectFile } from './webStudioTypes';
import { parseLooseJson } from '../../lib/looseJson';

import { EN_CHROME, LOT_B_CSS, LOT_B_JS, blogSection, bookingSection, fabs, normalizeBlog, parsePrice, quoteSection, rssFeed, safeAnalyticsSnippet, safeBookingUrl, serviceWorker, type BlogArticle, type SiteFeatures } from './localProLotB';
export type { SiteFeatures } from './localProLotB';
import { PROFILE_CSS, SITE_PROFILES, applyProfile, illustrationUrl, normalizeExtras, type PlanExtras, type SiteType } from './siteProfiles';
import { activeEffects, astroFiles, bodyClasses, effectSections, heroLayers, lotCCss, lotCJs, lottieJson } from './localProLotC';
export interface LocalProService { title: string; description: string; icon?: string; price?: string }
export interface LocalProPlan {
  businessName: string;
  tagline: string;
  /** Titre principal du hero ; la dernière expression est mise en valeur en italique. */
  heroTitle: string;
  heroAccent: string;
  heroSubtitle: string;
  activity: string;
  /** Type schema.org (ComputerStore, Plumber, Electrician, HairSalon, Restaurant, LocalBusiness…). */
  schemaType: string;
  city: string;
  postalCode: string;
  street: string;
  region: string;
  phone: string;
  email: string;
  siteUrl: string;
  hours: { days: string; hours: string }[];
  areaServed: string[];
  stats: { value: string; label: string }[];
  steps: { title: string; description: string }[];
  services: LocalProService[];
  pricing: { name: string; price: string; period?: string; features: string[]; featured?: boolean }[];
  testimonials: { name: string; role: string; quote: string; rating?: number }[];
  faq: { q: string; a: string }[];
  about: string;
  /** Couleur d'accent hexadécimale (#rrggbb). */
  accent: string;
  owner: string;
  legalForm: string;
  siret: string;
  host: string;
  /** Direction artistique (choisie par le modèle, complétée de façon déterministe). */
  design?: Partial<LocalProDesign>;
  /** Articles bruts proposés par le modèle (option Blog du lot B). */
  blog?: unknown;
  /** Type de site, galerie légendée, personnages / équipe / intervenants, style des illustrations. */
  extras?: PlanExtras;
  /** Photos fournies par l'utilisateur (chemins images/… inclus dans l'export), prioritaires sur le stock. */
  userImages?: { src: string; alt: string; width?: number; height?: number }[];
}

const ICONS: Record<string, string> = {
  wrench: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>',
  laptop: '<rect x="4" y="5" width="16" height="11" rx="2"/><path d="M2 19h20"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  wifi: '<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r="1"/>',
  data: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  home: '<path d="m3 11 9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>',
  phone: '<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2"/>',
  spark: '<path d="M12 2v6M12 16v6M2 12h6M16 12h6M5 5l3.5 3.5M15.5 15.5 19 19M5 19l3.5-3.5M15.5 8.5 19 5"/>',
  leaf: '<path d="M5 21c0-9 6-15 16-16-1 10-7 16-16 16zM5 21l8-8"/>',
  heart: '<path d="M12 21s-8-5-8-11a5 5 0 0 1 8-3 5 5 0 0 1 8 3c0 6-8 11-8 11z"/>',
};
const ICON_KEYS = Object.keys(ICONS);
const icon = (name: string | undefined, i: number) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[name && ICONS[name] ? name : ICON_KEYS[i % ICON_KEYS.length]]}</svg>`;

export const esc = (s: unknown) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const str = (v: unknown, d: string, max = 400) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : d);
const arr = <T>(v: unknown, map: (x: any) => T | null, d: T[], max = 8): T[] => {
  const out = Array.isArray(v) ? v.map((x) => { try { return map(x); } catch { return null; } }).filter((x): x is T => !!x) : [];
  return (out.length ? out : d).slice(0, max);
};

export const DEFAULT_LOCAL_PLAN: LocalProPlan = {
  businessName: 'Atelier Pixel',
  tagline: 'Dépannage informatique à domicile',
  heroTitle: 'Votre ordinateur en panne,',
  heroAccent: 'réparé aujourd’hui.',
  heroSubtitle: 'Dépannage, réparation et installation informatique pour particuliers et petites entreprises. Diagnostic gratuit, intervention en moins de 24 h.',
  activity: 'dépannage informatique',
  schemaType: 'ComputerStore',
  city: 'Lyon',
  postalCode: '69003',
  street: '12 rue Exemple',
  region: 'Auvergne-Rhône-Alpes',
  phone: '04 00 00 00 00',
  email: 'contact@exemple.fr',
  siteUrl: 'https://www.exemple.fr',
  hours: [{ days: 'Lundi – Vendredi', hours: '9 h – 19 h' }, { days: 'Samedi', hours: '9 h – 13 h' }],
  areaServed: ['Lyon', 'Villeurbanne', 'Vénissieux', 'Bron', 'Caluire-et-Cuire'],
  stats: [{ value: '24 h', label: 'Délai d’intervention' }, { value: '1 200+', label: 'Appareils réparés' }, { value: '4,9/5', label: 'Note moyenne' }, { value: '0 €', label: 'Diagnostic' }],
  steps: [
    { title: 'Appel', description: 'Vous décrivez la panne, on qualifie le problème en 5 minutes.' },
    { title: 'Diagnostic', description: 'Diagnostic gratuit et devis clair avant toute intervention.' },
    { title: 'Réparation', description: 'À domicile ou en atelier, avec pièces garanties.' },
    { title: 'Suivi', description: 'Conseils, sauvegarde et garantie 3 mois sur l’intervention.' },
  ],
  services: [
    { title: 'Réparation PC & Mac', description: 'Écran, clavier, batterie, carte mère : diagnostic et remplacement de pièces.', icon: 'laptop', price: 'dès 49 €' },
    { title: 'Suppression de virus', description: 'Nettoyage complet, protection et mise à jour du système.', icon: 'shield', price: 'dès 59 €' },
    { title: 'Récupération de données', description: 'Disque dur, SSD, clé USB : on récupère vos photos et documents.', icon: 'data', price: 'sur devis' },
    { title: 'Installation Wi-Fi & box', description: 'Réseau stable dans toute la maison, imprimantes et objets connectés.', icon: 'wifi', price: 'dès 39 €' },
    { title: 'Assistance à domicile', description: 'Prise en main, formation et accompagnement personnalisé.', icon: 'home', price: 'dès 35 €/h' },
    { title: 'Contrat entreprise', description: 'Maintenance préventive et intervention prioritaire pour les TPE.', icon: 'clock', price: 'sur devis' },
  ],
  pricing: [
    { name: 'Diagnostic', price: '0 €', period: '', features: ['Bilan complet de l’appareil', 'Devis écrit', 'Sans engagement'] },
    { name: 'Intervention', price: '49 €', period: 'TTC', features: ['Déplacement inclus (Lyon)', 'Réparation logicielle', 'Garantie 3 mois'], featured: true },
    { name: 'Sérénité', price: '19 €', period: '/ mois', features: ['Assistance illimitée à distance', 'Sauvegarde mensuelle', 'Priorité d’intervention'] },
  ],
  testimonials: [
    { name: 'Claire M.', role: 'Particulière, Lyon 6e', quote: 'Ordinateur réparé dans la journée, explications claires et prix respecté. Je recommande.', rating: 5 },
    { name: 'Karim B.', role: 'Gérant de boutique', quote: 'Réseau et caisse remis en route en une matinée. Réactif et professionnel.', rating: 5 },
    { name: 'Jeanne L.', role: 'Retraitée, Villeurbanne', quote: 'Patient et pédagogue, j’ai enfin compris comment sauvegarder mes photos.', rating: 5 },
  ],
  faq: [
    { q: 'Le diagnostic est-il vraiment gratuit ?', a: 'Oui. Vous recevez un devis écrit et vous décidez ensuite, sans engagement.' },
    { q: 'Intervenez-vous le week-end ?', a: 'Le samedi matin, et en urgence sur demande pour les professionnels.' },
    { q: 'Mes données sont-elles en sécurité ?', a: 'Nous ne consultons jamais vos fichiers personnels et effaçons toute copie temporaire.' },
    { q: 'Quels moyens de paiement acceptez-vous ?', a: 'Carte bancaire, virement et espèces. Facture remise systématiquement.' },
  ],
  about: 'Technicien passionné depuis plus de 10 ans, je mets mon expertise au service des particuliers et des petites entreprises de la région, avec un engagement simple : un prix annoncé, un travail garanti.',
  accent: '#ff4d2e',
  owner: 'Nom du responsable',
  legalForm: 'Entreprise individuelle',
  siret: '000 000 000 00000',
  host: 'Hostinger International Ltd., 61 Lordou Vironos, 6023 Larnaca, Chypre',
};

// ---------------------------------------------------------------------------
// Identité visuelle : direction artistique déterministe (même plan → même design, aperçu = export)
// ---------------------------------------------------------------------------
export const DESIGN_OPTIONS = {
  hero: ['split', 'centered', 'editorial', 'banner'],
  services: ['grid', 'list', 'bento'],
  fonts: ['inter-instrument', 'grotesk-fraunces', 'manrope-playfair', 'dmsans-dmserif', 'sora-lora', 'outfit-caveat'],
  shape: ['soft', 'sharp', 'pill', 'brutal'],
  palette: ['ink', 'warm', 'forest', 'navy', 'paper'],
  motif: ['grid', 'dots', 'blobs', 'lines', 'rings'],
  order: ['classic', 'trust-first', 'pricing-first'],
  reveal: ['rise', 'fade', 'scale', 'slide'],
  theme: ['dark', 'light'],
} as const;
export type LocalProDesign = { -readonly [K in keyof typeof DESIGN_OPTIONS]: (typeof DESIGN_OPTIONS)[K][number] };

export const FONT_PAIRS: Record<LocalProDesign['fonts'], { display: string; body: string; accent: string; href: string; accentItalic: boolean }> = {
  'inter-instrument': { display: '"Inter"', body: '"Inter"', accent: '"Instrument Serif"', accentItalic: true, href: 'family=Inter:wght@400;500;600;700;800&family=Instrument+Serif:ital@1' },
  'grotesk-fraunces': { display: '"Space Grotesk"', body: '"Inter"', accent: '"Fraunces"', accentItalic: true, href: 'family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600&family=Fraunces:ital,wght@1,400;1,600' },
  'manrope-playfair': { display: '"Playfair Display"', body: '"Manrope"', accent: '"Playfair Display"', accentItalic: true, href: 'family=Playfair+Display:ital,wght@0,600;0,700;1,500&family=Manrope:wght@400;500;600;700' },
  'dmsans-dmserif': { display: '"DM Serif Display"', body: '"DM Sans"', accent: '"DM Serif Display"', accentItalic: true, href: 'family=DM+Serif+Display:ital@0;1&family=DM+Sans:wght@400;500;600;700' },
  'sora-lora': { display: '"Sora"', body: '"Sora"', accent: '"Lora"', accentItalic: true, href: 'family=Sora:wght@400;500;600;700;800&family=Lora:ital,wght@1,500' },
  'outfit-caveat': { display: '"Outfit"', body: '"Outfit"', accent: '"Caveat"', accentItalic: false, href: 'family=Outfit:wght@400;500;600;700;800&family=Caveat:wght@600' },
};

/** Hachage FNV-1a 32 bits : stable entre navigateur et Node. */
export function hashString(v: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < v.length; i++) { h ^= v.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

/** Valide le choix du modèle ; chaque axe manquant ou invalide est tiré du hachage de l'identité de l'entreprise. */
export function resolveDesign(raw: any, seedKey: string): LocalProDesign {
  const r = raw && typeof raw === 'object' ? raw : {};
  const out: Record<string, string> = {};
  (Object.keys(DESIGN_OPTIONS) as (keyof LocalProDesign)[]).forEach((k) => {
    const opts = DESIGN_OPTIONS[k] as readonly string[];
    out[k] = opts.includes(r[k]) ? r[k] : opts[hashString(`${seedKey}#${k}`) % opts.length];
  });
  return out as unknown as LocalProDesign;
}
export const designSignature = (d: LocalProDesign) => (Object.keys(DESIGN_OPTIONS) as (keyof LocalProDesign)[]).map((k) => d[k]).join('/');
const D = (p: LocalProPlan) => p.design as LocalProDesign;

function bodyOpen(p: LocalProPlan): string {
  const d = D(p);
  return `<body class="hero-${d.hero} services-${d.services} shape-${d.shape} palette-${d.palette} motif-${d.motif} reveal-${d.reveal} fonts-${d.fonts}">`;
}

const SECTION_ORDERS: Record<LocalProDesign['order'], string[]> = {
  classic: ['services', 'methode', 'apropos', 'tarifs', 'avis', 'faq'],
  'trust-first': ['avis', 'services', 'apropos', 'methode', 'tarifs', 'faq'],
  'pricing-first': ['services', 'tarifs', 'methode', 'avis', 'apropos', 'faq'],
};

/** Normalise un plan venu d'un modèle : champs manquants → valeurs par défaut, longueurs bornées, couleur valide. */
export function normalizeLocalPlan(raw: any): LocalProPlan {
  const d = DEFAULT_LOCAL_PLAN;
  const r = raw && typeof raw === 'object' ? raw : {};
  const accent = /^#[0-9a-f]{6}$/i.test(String(r.accent || '').trim()) ? String(r.accent).trim() : d.accent;
  const city = str(r.city, d.city, 60);
  return {
    businessName: str(r.businessName, d.businessName, 60),
    tagline: str(r.tagline, d.tagline, 90),
    heroTitle: str(r.heroTitle, d.heroTitle, 90),
    heroAccent: str(r.heroAccent, d.heroAccent, 60),
    heroSubtitle: str(r.heroSubtitle, d.heroSubtitle, 260),
    activity: str(r.activity, d.activity, 80),
    schemaType: /^[A-Z][A-Za-z]{2,40}$/.test(String(r.schemaType || '')) ? String(r.schemaType) : 'LocalBusiness',
    city,
    postalCode: str(r.postalCode, d.postalCode, 10),
    street: str(r.street, d.street, 90),
    region: str(r.region, d.region, 60),
    phone: str(r.phone, d.phone, 30),
    email: str(r.email, d.email, 80),
    siteUrl: /^https:\/\/[\w.-]+/.test(String(r.siteUrl || '')) ? String(r.siteUrl).replace(/\/+$/, '') : d.siteUrl,
    hours: arr(r.hours, (x) => (x?.days && x?.hours ? { days: str(x.days, '', 40), hours: str(x.hours, '', 40) } : null), d.hours, 7),
    areaServed: arr(r.areaServed, (x) => (typeof x === 'string' && x.trim() ? x.trim().slice(0, 40) : null), [city], 12),
    stats: arr(r.stats, (x) => (x?.value && x?.label ? { value: str(x.value, '', 14), label: str(x.label, '', 40) } : null), d.stats, 4),
    steps: arr(r.steps, (x) => (x?.title ? { title: str(x.title, '', 40), description: str(x.description, '', 160) } : null), d.steps, 4),
    services: arr(r.services, (x) => (x?.title ? { title: str(x.title, '', 60), description: str(x.description, '', 200), icon: ICONS[x.icon] ? x.icon : undefined, price: x.price ? str(x.price, '', 30) : undefined } : null), d.services, 9),
    pricing: arr(r.pricing, (x) => (x?.name && x?.price ? { name: str(x.name, '', 40), price: str(x.price, '', 20), period: x.period ? str(x.period, '', 20) : '', features: arr(x.features, (f) => (typeof f === 'string' ? f.slice(0, 80) : null), [], 6), featured: !!x.featured } : null), d.pricing, 4),
    testimonials: arr(r.testimonials, (x) => (x?.quote && x?.name ? { name: str(x.name, '', 40), role: str(x.role, '', 60), quote: str(x.quote, '', 280), rating: Math.min(5, Math.max(1, Number(x.rating) || 5)) } : null), d.testimonials, 6),
    faq: arr(r.faq, (x) => (x?.q && x?.a ? { q: str(x.q, '', 140), a: str(x.a, '', 400) } : null), d.faq, 8),
    about: str(r.about, d.about, 600),
    accent,
    owner: str(r.owner, d.owner, 60),
    legalForm: str(r.legalForm, d.legalForm, 60),
    siret: str(r.siret, d.siret, 20),
    host: d.host,
    blog: Array.isArray(r.blog) ? r.blog.slice(0, 3) : undefined,
    extras: normalizeExtras(r.extras && typeof r.extras === 'object' ? { ...r, ...r.extras } : r, (r.siteType as SiteType) || 'local'),
    userImages: Array.isArray(r.userImages) ? r.userImages.filter((x: any) => typeof x?.src === 'string' && /^(images\/[\w.-]+|data:image\/)/.test(x.src)).slice(0, 12).map((x: any) => ({ src: x.src, alt: str(x.alt, 'Photo', 120), width: Number(x.width) || 1200, height: Number(x.height) || 800 })) : undefined,
    design: resolveDesign(r.design, `${str(r.businessName, d.businessName, 60)}|${str(r.activity, d.activity, 80)}|${city}`),
  };
}

const telHref = (p: string) => (/\d{6}/.test(p.replace(/\D/g, '')) ? 'tel:' + p.replace(/[^\d+]/g, '').replace(/^0/, '+33') : '#contact');
const mailHref = (e: string) => (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) ? 'mailto:' + esc(e) : '#contact');

/** Coordonnées non fournies : marqueurs explicites à compléter (jamais de numéro / e-mail inventé). */
export const CONTACT_PLACEHOLDERS = {
  phone: '[Téléphone à compléter]',
  email: '[E-mail à compléter]',
  street: '[Adresse à compléter]',
  postalCode: '',
  siret: '[SIRET à compléter]',
} as const;

const digits = (x: string) => x.replace(/\D/g, '').replace(/^33/, '0');
const fold = (x: string) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9@.]+/g, ' ').trim();

/**
 * Ne garde une coordonnée (téléphone, e-mail, adresse, code postal, SIRET) proposée par le modèle
 * QUE si elle figure dans ce que l'utilisateur a fourni (brief, PDF, photo décrite). Sinon : marqueur à compléter.
 */
export function groundContactDetails(plan: LocalProPlan, sourceText: string): LocalProPlan {
  const src = String(sourceText || '');
  const srcDigits = (src.match(/\+?\d[\d\s.\-()]{5,}\d/g) || []).map(digits);
  const srcFold = fold(src);
  const phoneOk = (() => { const d = digits(plan.phone || ''); return d.length >= 6 && srcDigits.some((x) => x.includes(d) || d.includes(x) && x.length >= 9); })();
  const emailOk = !!plan.email && src.toLowerCase().includes(plan.email.toLowerCase());
  const streetOk = !!plan.street && fold(plan.street).length > 3 && srcFold.includes(fold(plan.street));
  const cpOk = /^\d{5}$/.test(plan.postalCode || '') && new RegExp(`(^|\\D)${plan.postalCode}(\\D|$)`).test(src);
  const siretD = digits(plan.siret || '');
  const siretOk = siretD.length >= 9 && src.replace(/\D/g, '').includes(siretD);
  return {
    ...plan,
    phone: phoneOk ? plan.phone : CONTACT_PLACEHOLDERS.phone,
    email: emailOk ? plan.email : CONTACT_PLACEHOLDERS.email,
    street: streetOk ? plan.street : CONTACT_PLACEHOLDERS.street,
    postalCode: cpOk ? plan.postalCode : CONTACT_PLACEHOLDERS.postalCode,
    siret: siretOk ? plan.siret : CONTACT_PLACEHOLDERS.siret,
  };
}

function head(p: LocalProPlan, title: string, description: string, path: string, extra = ''): string {
  const url = p.siteUrl + '/' + (path === 'index.html' ? '' : path);
  return `<!DOCTYPE html>
<html lang="fr" data-theme="${D(p).theme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="index, follow">
<meta name="theme-color" content="${p.accent}">
<meta name="color-scheme" content="dark light">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website">
<meta property="og:locale" content="fr_FR">
<meta property="og:site_name" content="${esc(p.businessName)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="geo.placename" content="${esc(p.city)}">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?${FONT_PAIRS[D(p).fonts].href}&display=swap" rel="stylesheet">
<link rel="manifest" href="site.webmanifest">
<link rel="stylesheet" href="style.css">
<script>try{var t=localStorage.getItem('theme');if(t)document.documentElement.dataset.theme=t;}catch(e){}</script>
${extra}</head>`;
}

function header(p: LocalProPlan, onHome: boolean): string {
  const h = (id: string) => (onHome ? `#${id}` : `index.html#${id}`);
  const links = [['services', 'Services'], ['methode', 'Méthode'], ['tarifs', 'Tarifs'], ['avis', 'Avis'], ['faq', 'FAQ']];
  return `<a class="skip" href="#main">Aller au contenu</a>
<header class="site-header" id="top">
  <div class="container nav">
    <a class="brand" href="index.html" aria-label="${esc(p.businessName)}, accueil"><span class="brand-mark" aria-hidden="true">${esc(p.businessName.charAt(0))}</span>${esc(p.businessName)}<span class="dot">.</span></a>
    <nav aria-label="Navigation principale"><ul class="nav-links" id="nav-links">
      ${links.map(([id, l]) => `<li><a href="${h(id)}">${l}</a></li>`).join('')}
      <li class="nav-cta-mobile"><a class="btn btn-primary" href="${h('contact')}">Demander un devis</a></li>
    </ul></nav>
    <div class="nav-actions">
      <span class="status"><span class="pulse" aria-hidden="true"></span>Disponible</span>
      <button class="icon-btn" id="theme-toggle" type="button" aria-label="Basculer thème clair / sombre"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg></button>
      <a class="btn btn-light hide-sm" href="${h('contact')}">Me contacter</a>
      <button class="icon-btn menu-btn" id="menu-btn" type="button" aria-controls="nav-links" aria-expanded="false" aria-label="Ouvrir le menu"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
    </div>
  </div>
</header>`;
}

function footer(p: LocalProPlan): string {
  const year = new Date().getFullYear();
  return `<footer class="site-footer">
  <div class="container footer-grid">
    <div><a class="brand" href="index.html">${esc(p.businessName)}<span class="dot">.</span></a><p class="muted">${esc(p.tagline)} — ${esc(p.city)} et alentours.</p></div>
    <div><h2 class="footer-title">Contact</h2><ul class="footer-list"><li><a href="${telHref(p.phone)}">${esc(p.phone)}</a></li><li><a href="${mailHref(p.email)}">${esc(p.email)}</a></li><li>${esc(p.street)}, ${esc(p.postalCode)} ${esc(p.city)}</li></ul></div>
    <div><h2 class="footer-title">Horaires</h2><ul class="footer-list">${p.hours.map((h) => `<li>${esc(h.days)} : ${esc(h.hours)}</li>`).join('')}</ul></div>
    <div><h2 class="footer-title">Légal</h2><ul class="footer-list"><li><a href="mentions-legales.html">Mentions légales</a></li><li><a href="cgu.html">CGU</a></li><li><a href="confidentialite.html">Confidentialité</a></li></ul></div>
  </div>
  <div class="container footer-bottom"><span>© ${year} ${esc(p.businessName)}. Tous droits réservés.</span><a href="#top">Haut de page ↑</a></div>
</footer>
<script src="script.js" defer></script>
</body>
</html>`;
}

export function buildJsonLd(p: LocalProPlan): string {
  const graph = [
    {
      '@type': p.extras && p.extras.siteType !== 'local' ? p.schemaType : p.schemaType === 'LocalBusiness' ? 'LocalBusiness' : ['LocalBusiness', p.schemaType],
      '@id': `${p.siteUrl}/#business`,
      name: p.businessName,
      description: p.heroSubtitle,
      url: p.siteUrl,
      telephone: /\d{6}/.test(p.phone.replace(/\D/g, '')) ? p.phone : undefined,
      email: p.email.includes('@') ? p.email : undefined,
      address: { '@type': 'PostalAddress', streetAddress: p.street, postalCode: p.postalCode, addressLocality: p.city, addressRegion: p.region, addressCountry: 'FR' },
      areaServed: p.areaServed.map((name) => ({ '@type': 'City', name })),
      openingHours: p.hours.map((h) => `${h.days} ${h.hours}`),
      aggregateRating: p.testimonials.length ? { '@type': 'AggregateRating', ratingValue: (p.testimonials.reduce((s, t) => s + (t.rating || 5), 0) / p.testimonials.length).toFixed(1), reviewCount: p.testimonials.length } : undefined,
      hasOfferCatalog: { '@type': 'OfferCatalog', name: `Services ${p.businessName}`, itemListElement: p.services.map((s) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: s.title, description: s.description } })) },
    },
    { '@type': 'FAQPage', mainEntity: p.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
  ];
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
}


function sectionHtml(p: LocalProPlan): Record<string, string> {
  return {
    hero: `  <section class="hero" aria-labelledby="hero-title">
    <div class="hero-glow" aria-hidden="true"></div><div class="grid-bg" aria-hidden="true"></div>
    <div class="container hero-inner">
      <div class="hero-copy reveal">
        <p class="eyebrow"><span class="chip">${esc(p.city)}</span>${esc(p.tagline)}</p>
        <h1 id="hero-title">${esc(p.heroTitle)} <em>${esc(p.heroAccent)}</em></h1>
        <p class="lead">${esc(p.heroSubtitle)}</p>
        <div class="cta-row"><a class="btn btn-primary" href="#contact">Demander un devis gratuit <span aria-hidden="true">→</span></a><a class="btn btn-ghost" href="${telHref(p.phone)}">${icon('phone', 0)} ${esc(p.phone)}</a></div>
      </div>
      <aside class="hero-card reveal" aria-label="Disponibilité">
        <div class="card-top"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="mono">${esc(p.businessName.toLowerCase())} — prise en charge</span></div>
        <ul class="ticket">${p.steps.map((s, i) => `<li><span class="mono step-n">0${i + 1}</span><div><strong>${esc(s.title)}</strong><span>${esc(s.description)}</span></div></li>`).join('')}</ul>
        <div class="card-foot"><span class="pulse" aria-hidden="true"></span>Créneaux disponibles cette semaine</div>
      </aside>
    </div>
    <div class="container stats reveal">${p.stats.map((s) => `<div class="stat"><strong>${esc(s.value)}</strong><span class="mono">${esc(s.label)}</span></div>`).join('')}</div>
  </section>`,
    services: `  <section id="services" class="section" aria-labelledby="services-title">
    <div class="container">
      <div class="section-head reveal"><p class="kicker mono">Services</p><h2 id="services-title">Tout ce dont vous avez besoin, <em>au même endroit.</em></h2></div>
      <div class="cards">${p.services.map((s, i) => `<article class="card reveal"><div class="card-icon">${icon(s.icon, i)}</div><h3>${esc(s.title)}</h3><p>${esc(s.description)}</p>${s.price ? `<p class="price-tag mono">${esc(s.price)}</p>` : ''}</article>`).join('')}</div>
    </div>
  </section>`,
    methode: `  <section id="methode" class="section" aria-labelledby="methode-title">
    <div class="container">
      <div class="section-head reveal"><p class="kicker mono">Méthode</p><h2 id="methode-title">Simple, rapide, <em>transparent.</em></h2></div>
      <ol class="steps">${p.steps.map((s, i) => `<li class="reveal"><span class="step-num">${i + 1}</span><h3>${esc(s.title)}</h3><p>${esc(s.description)}</p></li>`).join('')}</ol>
    </div>
  </section>`,
    apropos: `  <section id="a-propos" class="section" aria-labelledby="about-title">
    <div class="container about reveal">
      <div><p class="kicker mono">À propos</p><h2 id="about-title">Un artisan de proximité, <em>engagé.</em></h2></div>
      <div><p class="lead">${esc(p.about)}</p><ul class="zone" aria-label="Zone d’intervention">${p.areaServed.map((z) => `<li>${esc(z)}</li>`).join('')}</ul></div>
    </div>
  </section>`,
    tarifs: `  <section id="tarifs" class="section" aria-labelledby="tarifs-title">
    <div class="container">
      <div class="section-head reveal"><p class="kicker mono">Tarifs</p><h2 id="tarifs-title">Des prix clairs, <em>annoncés à l’avance.</em></h2></div>
      <div class="pricing">${p.pricing.map((o) => `<article class="plan reveal${o.featured ? ' featured' : ''}">${o.featured ? '<span class="badge">Le plus choisi</span>' : ''}<h3>${esc(o.name)}</h3><p class="amount">${esc(o.price)} <small>${esc(o.period || '')}</small></p><ul>${o.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul><a class="btn ${o.featured ? 'btn-primary' : 'btn-ghost'}" href="#contact">Choisir</a></article>`).join('')}</div>
    </div>
  </section>`,
    avis: `  <section id="avis" class="section" aria-labelledby="avis-title">
    <div class="container">
      <div class="section-head reveal"><p class="kicker mono">Avis clients</p><h2 id="avis-title">Ils nous font <em>confiance.</em></h2></div>
      <div class="testimonials" tabindex="0" aria-label="Avis clients, faites défiler">${p.testimonials.map((t) => `<figure class="quote reveal"><div class="stars" aria-label="${t.rating || 5} sur 5">${'★'.repeat(t.rating || 5)}</div><blockquote>« ${esc(t.quote)} »</blockquote><figcaption><strong>${esc(t.name)}</strong><span>${esc(t.role)}</span></figcaption></figure>`).join('')}</div>
    </div>
  </section>`,
    faq: `  <section id="faq" class="section" aria-labelledby="faq-title">
    <div class="container narrow">
      <div class="section-head reveal"><p class="kicker mono">FAQ</p><h2 id="faq-title">Questions <em>fréquentes.</em></h2></div>
      <div class="faq">${p.faq.map((f) => `<details class="reveal"><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</div>
    </div>
  </section>`,
  };
}

function heroCopy(p: LocalProPlan, extraClass = ''): string {
  return `<div class="hero-copy reveal ${extraClass}">
        <p class="eyebrow"><span class="chip">${esc(p.city)}</span>${esc(p.tagline)}</p>
        <h1 id="hero-title">${esc(p.heroTitle)} <em>${esc(p.heroAccent)}</em></h1>
        <p class="lead">${esc(p.heroSubtitle)}</p>
        <div class="cta-row"><a class="btn btn-primary" href="#contact">Demander un devis gratuit <span aria-hidden="true">→</span></a><a class="btn btn-ghost" href="${telHref(p.phone)}">${icon('phone', 0)} ${esc(p.phone)}</a></div>
      </div>`;
}
const statsHtml = (p: LocalProPlan) => `<div class="container stats reveal">${p.stats.map((s) => `<div class="stat"><strong>${esc(s.value)}</strong><span class="mono">${esc(s.label)}</span></div>`).join('')}</div>`;
const motifHtml = '<div class="hero-glow" aria-hidden="true"></div><div class="motif" aria-hidden="true"></div>';

function heroHtml(p: LocalProPlan, fallback: string): string {
  const d = D(p);
  const avg = p.testimonials.length ? (p.testimonials.reduce((s, t) => s + (t.rating || 5), 0) / p.testimonials.length).toFixed(1).replace('.', ',') : '5,0';
  if (d.hero === 'centered') return `<section class="hero" aria-labelledby="hero-title">
    ${motifHtml}
    <div class="container hero-inner">${heroCopy(p)}</div>
    <ul class="container hero-chips reveal" aria-label="Étapes">${p.steps.map((s, i) => `<li><span class="mono">0${i + 1}</span>${esc(s.title)}</li>`).join('')}</ul>
    ${statsHtml(p)}
  </section>`;
  if (d.hero === 'editorial') return `<section class="hero" aria-labelledby="hero-title">
    ${motifHtml}
    <div class="container hero-inner">${heroCopy(p)}
      <aside class="hero-visual reveal" aria-label="En bref">
        <span class="visual-letter" aria-hidden="true">${esc(p.businessName.charAt(0))}</span>
        <div class="visual-badge"><strong>${esc(avg)}/5</strong><span>${p.testimonials.length} avis clients</span></div>
        <div class="visual-foot"><span class="pulse" aria-hidden="true"></span>${esc(p.areaServed.slice(0, 3).join(' · '))}</div>
      </aside>
    </div>
    ${statsHtml(p)}
  </section>`;
  if (d.hero === 'banner') return `<section class="hero" aria-labelledby="hero-title">
    <div class="banner">${motifHtml}<div class="container hero-inner">${heroCopy(p)}</div></div>
    <div class="container"><div class="stats stats-card reveal">${p.stats.map((s) => `<div class="stat"><strong>${esc(s.value)}</strong><span class="mono">${esc(s.label)}</span></div>`).join('')}</div></div>
  </section>`;
  return fallback.replace('<div class="grid-bg" aria-hidden="true"></div>', '<div class="motif" aria-hidden="true"></div>');
}

function servicesHtml(p: LocalProPlan, fallback: string): string {
  const d = D(p);
  if (d.services === 'grid') return fallback;
  const inner = d.services === 'list'
    ? `<ol class="svc-list">${p.services.map((s, i) => `<li class="reveal"><span class="svc-n">${String(i + 1).padStart(2, '0')}</span><div><h3>${esc(s.title)}</h3><p>${esc(s.description)}</p></div>${s.price ? `<span class="price-tag mono">${esc(s.price)}</span>` : ''}</li>`).join('')}</ol>`
    : `<div class="bento">${p.services.map((s, i) => `<article class="card reveal${i === 0 ? ' bento-main' : ''}"><div class="card-icon">${icon(s.icon, i)}</div><h3>${esc(s.title)}</h3><p>${esc(s.description)}</p>${s.price ? `<p class="price-tag mono">${esc(s.price)}</p>` : ''}</article>`).join('')}</div>`;
  return fallback.replace(/<div class="cards">[\s\S]*<\/div>\n    <\/div>\n  <\/section>$/, `${inner}\n    </div>\n  </section>`);
}


// ---------------------------------------------------------------------------
// Lot A : vraies images (Unsplash sans clé, repli picsum), galerie, carte, carrousel
// ---------------------------------------------------------------------------
// Chaque photo a été vérifiée visuellement (11/2026) : elle représente bien le métier, aucune n'est réutilisée dans un même site.
const PHOTO_SETS: { re: RegExp; ids: string[] }[] = [
  { re: /avocat|notaire|juridi|droit|huissier|comptab|courtier|fiscal/i, ids: ['1589829545856-d10d557cf95f', '1505664194779-8beaceb93744', '1450101499163-c8848c66ca85', '1521791055366-0d553872125f', '1593115057322-e94b77572f20', '1436450412740-6b988f486c6b', '1479142506502-19b3a3b7ff33', '1575505586569-646b2ca898fc'] }, // droit
  { re: /fleur|jardin|paysag|botan|plante|horticul/i, ids: ['1487530811176-3780de880c2d', '1561181286-d3fee7d55364', '1563241527-3004b7be0ffd', '1567696153798-9111f9cd3d0d', '1455659817273-f96807779a8a', '1508610048659-a06b669e3321', '1519378058457-4c29a0a2efac', '1490750967868-88aa4486c946', '1416879595882-3373a0480b5b'] }, // fleur
  { re: /garage|auto|mécan|mecan|carross|pneu|moto|vidange|contrôle technique/i, ids: ['1625047509168-a7026f36de04', '1615906655593-ad0386982a0f', '1530046339160-ce3e530c7d2f', '1619642751034-765dfdf7c58e', '1486262715619-67b85e0b08d3', '1599256872237-5dcc0fbe9668', '1607860108855-64acf2078ed9'] }, // auto
  { re: /plomb|sanitaire|chauffag|chaudi|fuite/i, ids: ['1607472586893-edb57bdc0e39', '1585704032915-c3400ca199e7', '1620626011761-996317b8d101', '1581244277943-fe4a9c777189', '1504148455328-c376907d081c', '1503387762-592deb58ef4e'] }, // plomb
  { re: /électric|electric|domotique|câbl|cabl/i, ids: ['1544724569-5f546fd6f2b5', '1621905252507-b35492cc74b4', '1555963966-b7ae5404b6ed', '1558618666-fcd25c85cd64', '1621905251189-08b45d6a269e', '1504917595217-d4dc5ebe6122'] }, // elec
  { re: /maçon|macon|menuis|couvreur|peintre|bâti|bati|rénov|renov|charpent|carrel|construct|serrur/i, ids: ['1504307651254-35680f356dfd', '1589939705384-5185137a7f0f', '1541888946425-d81bb19240f5', '1621905251189-08b45d6a269e', '1503387762-592deb58ef4e', '1504917595217-d4dc5ebe6122', '1572981779307-38b8cabb2407'] }, // bati
  { re: /coiff|esthét|esthet|beauté|beaute|institut|spa\b|ongl|barbier|maquill/i, ids: ['1562322140-8baeececf3df', '1560066984-138dadb4c035', '1595476108010-b4d1f102b1b1', '1521590832167-7bcbfaa6381f', '1633681926022-84c23e8cb2d6', '1487412947147-5cebf100ffc2', '1570172619644-dfd03ed5d881', '1600948836101-f9ffda59d250', '1516975080664-ed2fc6a32937', '1522337360788-8b13dee7a37e'] }, // beaute
  { re: /boulang|pâtiss|patiss|viennois/i, ids: ['1517433670267-08bbd4be890f', '1509440159596-0249088772ff', '1555507036-ab1f4038808a', '1608198093002-ad4e005484ec', '1549931319-a545dcf3bc73', '1568254183919-78a4f43a2877', '1486427944299-d1955d23e34d'] }, // boul
  { re: /restau|traiteur|cuisin|café|cafe|bistro|brasserie|pizz|bar\b/i, ids: ['1517248135467-4c7edcad34c4', '1414235077428-338989a2e8c0', '1555396273-367ea4eb4db5', '1504674900247-0877df9cc836', '1552566626-52f8b828add9', '1466978913421-dad2ebd01d17', '1565299624946-b28f40a0ae38', '1559339352-11d035aa65de'] }, // resto
  { re: /kiné|kine|ostéo|osteo|médec|medec|santé|sante|infirm|masseu|massage|physio|dentist|podolog/i, ids: ['1519823551278-64ac92734fb1', '1631217868264-e5b90bb7e133', '1544161515-4ab6ce6db874', '1666214280557-f1b5022eb634', '1597452485669-2c7bb5fef90d', '1576091160399-112ba8d25d1d'] }, // sante
  { re: /immobili|logement/i, ids: ['1560518883-ce09059eeffa', '1570129477492-45c003edd2be', '1564013799919-ab600027ffc6', '1568605114967-8130f3a36994', '1512917774080-9991f1c4c750', '1600596542815-ffad4c1539a9', '1600585154340-be6161a56a0c'] }, // immo
  { re: /photograph|vidéaste|videaste/i, ids: ['1471341971476-ae15ff5dd4ea', '1452587925148-ce544e77e70d', '1520390138845-fd2d229dd553', '1516035069371-29a1b244cc32', '1502920917128-1aa500764cbd', '1542038784456-1ea8e935640e'] }, // photo
  { re: /informati|ordinat|web|réseau|reseau|numérique|numerique|data|tech/i, ids: ['1498050108023-c5249f4df085', '1518770660439-4636190af475', '1591799264318-7e6ef8ddb7ea', '1597872200969-2b65d56bd16b', '1588508065123-287b28e013da', '1550751827-4bd374c3f58b', '1587202372775-e229f172b9d7', '1517245386807-bb43f82c33c4', '1531297484001-80022131f5a1'] }, // info
];
/** Repli neutre (boutique, Paris, signature, bureau) quand aucun métier ne correspond. */
const NEUTRAL_PHOTOS = ['1441986300917-64674bd600d8', '1502602898657-3e91760cbb34', '1555529669-e69e7aa0ba9a', '1450101499163-c8848c66ca85', '1498050108023-c5249f4df085', '1517245386807-bb43f82c33c4', '1503387762-592deb58ef4e'];
export interface SitePhoto { src: string; srcset: string; alt: string; width: number; height: number }
const unsplash = (id: string, w: number, h: number) => `https://images.unsplash.com/photo-${id}?w=${w}&h=${h}&fit=crop&fm=webp&q=70&auto=format`;
const picsum = (seed: string, w: number, h: number) => `https://picsum.photos/seed/${encodeURIComponent(seed)}/${w}/${h}.webp`;
/** Photos propres au métier (vérifiées), ou repli neutre. */
function tradePhotoIds(text: string): string[] {
  return PHOTO_SETS.find((x) => x.re.test(text))?.ids ?? NEUTRAL_PHOTOS;
}
/** Choisit des photos libres de droits (sans clé API) selon le métier, sans doublon ; complète par le repli neutre puis picsum. */
type PhotoSource = Pick<LocalProPlan, 'activity' | 'tagline' | 'businessName' | 'schemaType'> & Partial<Pick<LocalProPlan, 'extras' | 'userImages'>>;
/** Sujet illustré (créatif, fictif, produit numérique) ou métier sans photos vérifiées → illustrations générées (gratuites, sans clé). */
export function usesIllustrations(p: PhotoSource): boolean {
  const x = p.extras;
  if (!x?.imagePrompt) return false;
  return SITE_PROFILES[x.siteType].illustrated || !PHOTO_SETS.some((s) => s.re.test(`${p.activity} ${p.tagline} ${p.businessName} ${p.schemaType}`));
}
/** Le service d'illustration gratuit n'accepte qu'une requête à la fois par visiteur : peu de scènes distinctes, chargées en série par script.js. */
export const ILLUS_SCENES = 6;
const ILLUS_PLACEHOLDER = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 3 2%22/%3E';
/** Photos de l'utilisateur d'abord, puis illustrations générées ou photos libres de droits (sans clé API) selon le métier, sans doublon. */
export function pickPhotos(p: PhotoSource, count: number, w = 1200, h = 800): SitePhoto[] {
  const own: SitePhoto[] = (p.userImages ?? []).map((u) => ({ src: u.src, srcset: '', alt: u.alt, width: u.width || w, height: u.height || h }));
  const seed = p.businessName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'site';
  const illus = usesIllustrations(p);
  const ids = [...new Set([...tradePhotoIds(`${p.activity} ${p.tagline} ${p.businessName} ${p.schemaType}`), ...NEUTRAL_PHOTOS])];
  return Array.from({ length: count }, (_, i) => {
    if (i < own.length) return own[i];
    const j = i - own.length;
    if (illus) {
      const src = illustrationUrl(p.extras!.imagePrompt, j % ILLUS_SCENES, 1200, 800, seed);
      return { src, srcset: '', alt: `${p.activity || p.businessName} — illustration ${j + 1}`, width: w, height: h };
    }
    const id = ids[j] ?? null;
    const u = (ww: number) => (id ? unsplash(id, ww, Math.round((ww * h) / w)) : picsum(`${seed}-${j}`, ww, Math.round((ww * h) / w)));
    return { src: u(w), srcset: [480, 800, w].filter((x, k, a) => a.indexOf(x) === k).map((ww) => `${u(ww)} ${ww}w`).join(', '), alt: `${p.activity || p.businessName} — photo ${j + 1}`, width: w, height: h };
  });
}
const imgTag = (ph: SitePhoto, sizes: string, eager = false, cls = '') =>
  `<img${cls ? ` class="${cls}"` : ''} ${ph.src.startsWith('https://image.pollinations.ai/') ? `src="${ILLUS_PLACEHOLDER}" data-illus="${esc(ph.src)}"` : `src="${esc(ph.src)}"`}${ph.srcset ? ` srcset="${esc(ph.srcset)}" sizes="${sizes}"` : ''} width="${ph.width}" height="${ph.height}" alt="${esc(ph.alt)}" ${eager ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;

function galleryHtml(p: LocalProPlan, photos: SitePhoto[]): string {
  return `  <section id="galerie" class="section" aria-labelledby="galerie-title">
    <div class="container">
      <div class="section-head reveal"><p class="kicker mono">Galerie</p><h2 id="galerie-title">Nos réalisations <em>en images.</em></h2></div>
      <ul class="gallery">${photos.map((ph, i) => `<li class="reveal"><button type="button" class="gallery-item" data-index="${i}" aria-label="Agrandir la photo ${i + 1}">${imgTag(ph, '(max-width:760px) 50vw, 33vw')}</button></li>`).join('')}</ul>
    </div>
    <dialog class="lightbox" id="lightbox" aria-label="Visionneuse de photos">
      <button type="button" class="lb-close icon-btn" aria-label="Fermer">✕</button>
      <button type="button" class="lb-prev icon-btn" aria-label="Photo précédente">‹</button>
      <img class="lb-img" alt="" width="1200" height="800">
      <button type="button" class="lb-next icon-btn" aria-label="Photo suivante">›</button>
      <p class="lb-count mono" aria-live="polite"></p>
    </dialog>
  </section>`;
}
function mapHtml(p: LocalProPlan): string {
  const q = `${p.street}, ${p.postalCode} ${p.city}`;
  return `<div class="map-box reveal" id="map-box" data-q="${esc(q)}"><p class="muted">La carte OpenStreetMap n’est chargée que si vous la demandez.</p><button type="button" class="btn btn-ghost" id="map-load">Afficher la carte</button> <a class="muted" href="https://www.openstreetmap.org/search?query=${encodeURIComponent(q)}" target="_blank" rel="noopener">Ouvrir dans OpenStreetMap</a></div>`;
}
function addLotA(p: LocalProPlan, html: string): string {
  // Uniquement des photos du métier, jamais deux fois la même : héros, galerie (≤ 6), bandeau services, puis cartes s'il en reste.
  const trade = usesIllustrations(p) ? 20 : tradePhotoIds(`${p.activity} ${p.tagline} ${p.businessName} ${p.schemaType}`).length + (p.userImages?.length ?? 0);
  const nGal = Math.max(3, Math.min(6, trade - 1));
  const banner = trade >= nGal + 2;
  const cards = trade >= nGal + 2 + p.services.length;
  const photos = pickPhotos(p, 1 + nGal + (banner ? 1 : 0) + (cards ? p.services.length : 0));
  if (html.includes('<aside class="hero-visual')) {
    // Héros éditorial : la photo principale remplit le panneau visuel (jamais de bloc vide).
    html = html.replace(/(<aside class="hero-visual[^>]*>)/, `$1${imgTag(photos[0], '(max-width:960px) 100vw, 520px', true, 'visual-img')}<span class="visual-shade" aria-hidden="true"></span>`);
  } else {
    const hero = `<figure class="container hero-photo reveal">${imgTag(photos[0], '(max-width:1220px) 100vw, 1180px', true)}</figure>\n    `;
    html = html.replace(/<div class="container( stats|"><div class="stats)/, (m) => hero + m);
  }
  let k = 0;
  const first = 2 + nGal;
  if (cards) html = html.replace(/<article class="card reveal( bento-main)?">/g, (m) => (k < p.services.length ? `${m}${imgTag(photos[first + k++], '(max-width:760px) 100vw, 380px', false, 'card-photo')}` : m));
  if (banner) html = html.replace(/(<ol class="svc-list">)/, `<figure class="svc-photo reveal">${imgTag(photos[1 + nGal], '(max-width:1220px) 100vw, 1180px')}</figure>$1`);
  const gal = galleryHtml(p, photos.slice(1, 1 + nGal));
  return html.replace(/(<section id="services"[\s\S]*?<\/section>)/, `$1\n\n${gal}`);
}

function orderedSections(p: LocalProPlan): string {
  const all = sectionHtml(p);
  all.hero = heroHtml(p, all.hero);
  all.services = servicesHtml(p, all.services);
  const order = SECTION_ORDERS[D(p).order];
  return addLotA(p, [all.hero, ...order.map((k, i) => (i % 2 === 1 ? all[k].replace('class="section"', 'class="section alt"') : all[k]))].join('\n\n'));
}

function indexHtml(p: LocalProPlan): string {
  const title = `${p.businessName} — ${p.tagline} à ${p.city}`;
  const desc = p.heroSubtitle.slice(0, 158);
  return `${head(p, title, desc, 'index.html', `<script type="application/ld+json">${buildJsonLd(p)}</script>\n`)}
${bodyOpen(p)}
${header(p, true)}
<main id="main">
${orderedSections(p)}

  <section id="contact" class="section" aria-labelledby="contact-title">
    <div class="container contact reveal">
      <div>
        <p class="kicker mono">Contact</p><h2 id="contact-title">Parlons de <em>votre besoin.</em></h2>
        <p class="lead">Réponse sous 24 h ouvrées. Pour une urgence, appelez directement.</p>
        <ul class="contact-list"><li>${icon('phone', 0)}<a href="${telHref(p.phone)}">${esc(p.phone)}</a></li><li>${icon('spark', 0)}<a href="${mailHref(p.email)}">${esc(p.email)}</a></li><li>${icon('home', 0)}<span>${esc(p.street)}, ${esc(p.postalCode)} ${esc(p.city)}</span></li><li>${icon('clock', 0)}<span>${p.hours.map((h) => `${esc(h.days)} : ${esc(h.hours)}`).join(' · ')}</span></li></ul>
        ${mapHtml(p)}
      </div>
      <form class="form" id="contact-form" action="contact.php" method="post" novalidate data-mailto="${p.email.includes('@') ? esc(p.email) : ''}">
        <div class="field"><label for="f-name">Nom</label><input id="f-name" name="name" autocomplete="name" required></div>
        <div class="field"><label for="f-email">E-mail</label><input id="f-email" name="email" type="email" autocomplete="email" required></div>
        <div class="field"><label for="f-phone">Téléphone <span class="muted">(facultatif)</span></label><input id="f-phone" name="phone" type="tel" autocomplete="tel"></div>
        <div class="field"><label for="f-msg">Votre demande</label><textarea id="f-msg" name="message" rows="5" required></textarea></div>
        <div class="hp" aria-hidden="true"><label for="f-website">Site web</label><input id="f-website" name="website" tabindex="-1" autocomplete="off"></div>
        <input type="hidden" name="ts" id="f-ts" value="">
        <label class="consent"><input type="checkbox" name="consent" required> J’accepte que mes données soient utilisées pour répondre à ma demande (<a href="confidentialite.html">confidentialité</a>).</label>
        <button class="btn btn-primary" type="submit">Envoyer ma demande</button>
        <p class="form-status" role="status" aria-live="polite"></p>
      </form>
    </div>
  </section>
</main>
${footer(p)}`;
}

function legalPage(p: LocalProPlan, path: string, title: string, sections: [string, string][]): string {
  return `${head(p, `${title} — ${p.businessName}`, `${title} du site ${p.businessName}.`, path)}
${bodyOpen(p)}
${header(p, false)}
<main id="main" class="section legal"><div class="container narrow">
  <p class="kicker mono"><a href="index.html">Accueil</a> / ${esc(title)}</p>
  <h1>${esc(title)}</h1>
  <p class="muted">Dernière mise à jour : ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}. Document type à faire relire et compléter.</p>
  ${sections.map(([h, b]) => `<h2>${esc(h)}</h2><p>${esc(b)}</p>`).join('\n  ')}
</div></main>
${footer(p)}`;
}

function legalPages(p: LocalProPlan): Record<string, string> {
  const id = `${p.businessName}, ${p.legalForm}, ${p.street}, ${p.postalCode} ${p.city}. SIRET : ${p.siret}. Téléphone : ${p.phone}. E-mail : ${p.email}.`;
  return {
    'mentions-legales.html': legalPage(p, 'mentions-legales.html', 'Mentions légales', [
      ['Éditeur du site', id],
      ['Directeur de la publication', p.owner + '.'],
      ['Hébergement', p.host + '.'],
      ['Propriété intellectuelle', 'L’ensemble des contenus de ce site (textes, visuels, logo) est protégé. Toute reproduction sans autorisation écrite est interdite.'],
      ['Médiation de la consommation', 'Conformément aux articles L.611-1 et suivants du Code de la consommation, le client peut recourir gratuitement à un médiateur de la consommation (coordonnées à compléter).'],
    ]),
    'cgu.html': legalPage(p, 'cgu.html', 'Conditions générales d’utilisation', [
      ['Objet', `Les présentes conditions encadrent l’utilisation du site ${p.businessName}, accessible librement et gratuitement.`],
      ['Accès au site', 'L’éditeur s’efforce d’assurer l’accès au site 24 h/24 mais ne peut être tenu responsable d’une interruption, notamment pour maintenance.'],
      ['Devis et prestations', 'Les informations tarifaires sont indicatives. Seul le devis écrit accepté par le client engage les parties.'],
      ['Responsabilité', 'Les informations publiées sont fournies à titre indicatif et peuvent évoluer sans préavis.'],
      ['Droit applicable', 'Les présentes conditions sont soumises au droit français. Tout litige relève des tribunaux compétents.'],
    ]),
    'confidentialite.html': legalPage(p, 'confidentialite.html', 'Politique de confidentialité', [
      ['Responsable du traitement', id],
      ['Données collectées', 'Via le formulaire de contact : nom, e-mail, téléphone (facultatif) et message. Aucune donnée n’est collectée à votre insu.'],
      ['Finalité et base légale', 'Répondre à votre demande et établir un devis, sur la base de votre consentement et de mesures précontractuelles (art. 6 RGPD).'],
      ['Durée de conservation', 'Trois ans à compter du dernier contact, puis suppression.'],
      ['Cookies', 'Ce site n’utilise aucun cookie de suivi publicitaire. Seule votre préférence de thème clair/sombre est enregistrée localement dans votre navigateur.'],
      ['Vos droits', `Accès, rectification, effacement, opposition et portabilité : écrivez à ${p.email}. Vous pouvez saisir la CNIL (www.cnil.fr).`],
    ]),
  };
}

const CSS = (accent: string) => `/* Design system — jetons (sombre par défaut, clair via [data-theme="light"]) */
:root{--accent:${accent};--accent-soft:color-mix(in srgb,var(--accent) 16%,transparent);--bg:#0b0b0f;--bg-2:#111117;--surface:rgba(255,255,255,.03);--line:rgba(255,255,255,.09);--text:#f4f2ee;--muted:#a09fab;--subtle:#6e6d7a;--ok:#3ddc97;--radius:18px;--radius-sm:12px;--shadow:0 30px 80px -30px rgba(0,0,0,.6);--font:"Inter",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;--serif:"Instrument Serif",Georgia,serif;--mono:ui-monospace,SFMono-Regular,Menlo,monospace;--space:clamp(4.5rem,9vw,8rem);--ease:cubic-bezier(.2,.7,.2,1)}
[data-theme="light"]{--bg:#fbfaf7;--bg-2:#f2f0ea;--surface:rgba(10,10,20,.03);--line:rgba(10,10,20,.1);--text:#121218;--muted:#55545f;--subtle:#7a7985;--shadow:0 30px 80px -40px rgba(20,20,40,.25)}
*,*::before,*::after{box-sizing:border-box}
html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--text);font:400 1rem/1.65 var(--font);-webkit-font-smoothing:antialiased;transition:background .3s,color .3s}
img,svg{display:block;max-width:100%}
a{color:inherit}
em{font-family:var(--serif);font-style:italic;font-weight:400;color:var(--accent)}
h1,h2,h3{font-family:var(--display);line-height:1.08;letter-spacing:-.025em;margin:0 0 .6em}
h1{font-size:clamp(2.6rem,6.5vw,5.4rem);font-weight:700}
h2{font-size:clamp(2rem,4.2vw,3.4rem);font-weight:700}
h3{font-size:1.15rem;font-weight:600}
p{margin:0 0 1em}
.container{width:min(1180px,100% - 2.5rem);margin-inline:auto}
.narrow{width:min(820px,100% - 2.5rem)}
.mono{font-family:var(--mono);font-size:.74rem;letter-spacing:.08em;text-transform:uppercase}
.muted{color:var(--muted)}
.skip{position:absolute;left:-999px;top:0;background:var(--accent);color:#fff;padding:.6rem 1rem;z-index:100}.skip:focus{left:1rem}
:focus-visible{outline:2px solid var(--accent);outline-offset:3px;border-radius:6px}
.btn{display:inline-flex;align-items:center;gap:.5rem;padding:.85rem 1.35rem;border-radius:999px;font-weight:600;font-size:.95rem;text-decoration:none;border:1px solid transparent;cursor:pointer;transition:transform .2s var(--ease),box-shadow .2s,background .2s}
.btn:hover{transform:translateY(-2px)}
.btn-primary{background:var(--accent);color:#fff;box-shadow:0 12px 30px -10px var(--accent)}
.btn-ghost{border-color:var(--line);background:var(--surface);color:var(--text)}
.btn-light{background:var(--text);color:var(--bg)}
.btn svg{width:18px;height:18px}
.icon-btn{display:grid;place-items:center;width:40px;height:40px;border-radius:999px;border:1px solid var(--line);background:var(--surface);color:var(--text);cursor:pointer}
.site-header{position:fixed;inset:0 0 auto;z-index:50;backdrop-filter:blur(14px);background:color-mix(in srgb,var(--bg) 72%,transparent);border-bottom:1px solid transparent;transition:border-color .3s}
.site-header.scrolled{border-bottom-color:var(--line)}
.nav{display:flex;align-items:center;justify-content:space-between;height:72px;gap:1rem}
.brand{display:flex;align-items:center;gap:.6rem;font-weight:700;font-size:1.1rem;text-decoration:none;white-space:nowrap;min-width:0}
.brand-mark{display:grid;place-items:center;width:34px;height:34px;border-radius:10px;background:var(--accent);color:#fff;font-weight:800}
.dot{color:var(--accent)}
.nav-links{display:flex;gap:1.8rem;list-style:none;margin:0;padding:0}
.nav-links a{text-decoration:none;color:var(--muted);font-size:.92rem;transition:color .2s}.nav-links a:hover{color:var(--text)}
.nav-cta-mobile,.menu-btn{display:none}
.nav-actions{display:flex;align-items:center;gap:.6rem}
.status{display:flex;align-items:center;gap:.45rem;font-family:var(--mono);font-size:.68rem;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
.pulse{width:8px;height:8px;border-radius:50%;background:var(--ok);box-shadow:0 0 0 0 var(--ok);animation:pulse 2s infinite}
@keyframes pulse{70%{box-shadow:0 0 0 8px transparent}100%{box-shadow:0 0 0 0 transparent}}
.hero{position:relative;overflow:hidden;padding:calc(72px + clamp(3rem,8vw,6rem)) 0 3rem;isolation:isolate}
.hero-glow{position:absolute;inset:-20% -10% auto;height:80%;background:radial-gradient(50% 50% at 30% 40%,var(--accent-soft),transparent 70%);z-index:-1;filter:blur(20px)}
.grid-bg{position:absolute;inset:0;z-index:-2;background-image:linear-gradient(var(--line) 1px,transparent 1px),linear-gradient(90deg,var(--line) 1px,transparent 1px);background-size:64px 64px;mask-image:radial-gradient(ellipse at 40% 30%,#000 20%,transparent 70%);opacity:.5}
.hero-inner{display:grid;grid-template-columns:1.15fr .85fr;gap:clamp(2rem,5vw,4rem);align-items:center}
.eyebrow{display:inline-flex;align-items:center;gap:.6rem;padding:.35rem .9rem .35rem .35rem;border:1px solid var(--line);border-radius:999px;font-size:.82rem;color:var(--muted);background:var(--surface)}
.chip{background:var(--accent-soft);color:var(--accent);padding:.15rem .6rem;border-radius:999px;font-family:var(--mono);font-size:.68rem;text-transform:uppercase;letter-spacing:.1em}
.hero h1{margin-top:1.4rem}.hero h1 em{display:block}
.lead{font-size:clamp(1.02rem,1.4vw,1.18rem);color:var(--muted);max-width:56ch}
.cta-row{display:flex;flex-wrap:wrap;gap:.8rem;margin-top:2rem}
.hero-card{border:1px solid var(--line);border-radius:var(--radius);background:var(--bg-2);box-shadow:var(--shadow);overflow:hidden}
.card-top{display:flex;align-items:center;gap:1rem;padding:.9rem 1.1rem;border-bottom:1px solid var(--line);color:var(--subtle)}
.dots{display:flex;gap:6px}.dots i{width:10px;height:10px;border-radius:50%;background:var(--line)}
.ticket{list-style:none;margin:0;padding:.6rem 1.1rem}
.ticket li{display:flex;gap:1rem;padding:.85rem 0;border-bottom:1px dashed var(--line)}.ticket li:last-child{border:0}
.ticket strong{display:block;font-size:.95rem}.ticket span{color:var(--muted);font-size:.85rem}
.step-n{color:var(--accent);padding-top:.15rem}
.card-foot{display:flex;align-items:center;gap:.6rem;padding:.9rem 1.1rem;border-top:1px solid var(--line);font-size:.85rem;color:var(--muted)}
.stats{display:grid;grid-template-columns:repeat(4,1fr);margin-top:clamp(3rem,6vw,5rem);border-top:1px solid var(--line)}
.stat{padding:1.8rem 1.2rem 0;border-left:1px solid var(--line)}.stat:first-child{border-left:0;padding-left:0}
.stat strong{display:block;font-size:clamp(1.8rem,3.4vw,2.8rem);letter-spacing:-.03em}.stat span{color:var(--subtle)}
.section{padding:var(--space) 0}.section.alt{background:var(--bg-2)}
.section-head{max-width:760px;margin-bottom:3rem}
.kicker{color:var(--accent);margin-bottom:1rem}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:1rem}
.card{position:relative;padding:1.8rem;border:1px solid var(--line);border-radius:var(--radius);background:var(--surface);transition:transform .3s var(--ease),border-color .3s}
.card:hover{transform:translateY(-4px);border-color:color-mix(in srgb,var(--accent) 45%,var(--line))}
.card-icon{display:grid;place-items:center;width:46px;height:46px;border-radius:14px;background:var(--accent-soft);color:var(--accent);margin-bottom:1.2rem}
.card p{color:var(--muted);font-size:.95rem}
.price-tag{color:var(--text);margin:0}
.steps{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(4,1fr);gap:1rem;counter-reset:s}
.steps li{padding:1.6rem;border-top:2px solid var(--accent);background:var(--surface);border-radius:0 0 var(--radius-sm) var(--radius-sm)}
.step-num{font-family:var(--serif);font-style:italic;font-size:2.6rem;color:var(--accent);line-height:1}
.steps p{color:var(--muted);font-size:.93rem}
.about{display:grid;grid-template-columns:1fr 1.2fr;gap:3rem;align-items:start}
.zone{display:flex;flex-wrap:wrap;gap:.5rem;list-style:none;padding:0;margin:1.5rem 0 0}
.zone li{padding:.4rem .9rem;border:1px solid var(--line);border-radius:999px;font-size:.85rem;color:var(--muted)}
.pricing{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:1rem;align-items:stretch}
.plan{position:relative;display:flex;flex-direction:column;padding:2rem;border:1px solid var(--line);border-radius:var(--radius);background:var(--bg)}
.plan.featured{border-color:var(--accent);box-shadow:0 30px 60px -30px var(--accent)}
.badge{position:absolute;top:-12px;left:2rem;background:var(--accent);color:#fff;font-size:.72rem;font-weight:600;padding:.25rem .7rem;border-radius:999px}
.amount{font-size:2.6rem;font-weight:700;letter-spacing:-.03em;margin:.2rem 0 1rem}.amount small{font-size:.9rem;color:var(--muted);font-weight:400}
.plan ul{list-style:none;padding:0;margin:0 0 1.6rem;flex:1}.plan li{padding:.45rem 0 .45rem 1.6rem;position:relative;color:var(--muted);font-size:.94rem}
.plan li::before{content:"";position:absolute;left:0;top:.95rem;width:10px;height:6px;border-left:2px solid var(--ok);border-bottom:2px solid var(--ok);transform:rotate(-45deg)}
.plan .btn{justify-content:center}
.testimonials{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:1rem}
.quote{margin:0;padding:1.8rem;border:1px solid var(--line);border-radius:var(--radius);background:var(--surface)}
.stars{color:#ffb224;letter-spacing:.15em;margin-bottom:.8rem}
.quote blockquote{margin:0 0 1.2rem;font-size:1.05rem}
.quote figcaption strong{display:block}.quote figcaption span{color:var(--subtle);font-size:.85rem}
.faq details{border-bottom:1px solid var(--line);padding:1.2rem 0}
.faq summary{cursor:pointer;font-weight:600;font-size:1.05rem;list-style:none;display:flex;justify-content:space-between;gap:1rem}
.faq summary::-webkit-details-marker{display:none}
.faq summary::after{content:"+";color:var(--accent);font-size:1.4rem;line-height:1;transition:transform .3s}
.faq details[open] summary::after{transform:rotate(45deg)}
.faq details p{color:var(--muted);margin:.8rem 0 0}
.contact{display:grid;grid-template-columns:1fr 1fr;gap:3rem}
.contact-list{list-style:none;padding:0;margin:2rem 0 0;display:grid;gap:1rem}
.contact-list li{display:flex;gap:.8rem;align-items:center;color:var(--muted)}.contact-list svg{color:var(--accent);flex:none}
.form{display:grid;gap:1rem;padding:2rem;border:1px solid var(--line);border-radius:var(--radius);background:var(--bg-2)}
.field{display:grid;gap:.4rem}
label{font-size:.88rem;font-weight:500}
input,textarea{font:inherit;color:var(--text);background:var(--bg);border:1px solid var(--line);border-radius:var(--radius-sm);padding:.8rem 1rem;transition:border-color .2s}
input:focus,textarea:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
input[aria-invalid="true"],textarea[aria-invalid="true"]{border-color:#ff5d5d}
.consent{display:flex;gap:.6rem;align-items:flex-start;font-weight:400;color:var(--muted);font-size:.84rem}
.consent input{margin-top:.25rem}
.hp{position:absolute;left:-9999px}
.form-status{min-height:1.4em;margin:0;font-size:.9rem}.form-status.ok{color:var(--ok)}.form-status.err{color:#ff7a7a}
.site-footer{border-top:1px solid var(--line);padding:4rem 0 2rem}
.footer-grid{display:grid;grid-template-columns:1.4fr 1fr 1fr 1fr;gap:2rem}
.footer-title{font-size:.78rem;font-family:var(--mono);text-transform:uppercase;letter-spacing:.1em;color:var(--subtle);margin-bottom:1rem}
.footer-list{list-style:none;padding:0;margin:0;display:grid;gap:.5rem;font-size:.92rem;color:var(--muted)}
.footer-list a{text-decoration:none}.footer-list a:hover{color:var(--text)}
.footer-bottom{display:flex;justify-content:space-between;margin-top:3rem;padding-top:1.5rem;border-top:1px solid var(--line);font-size:.85rem;color:var(--subtle)}
.legal{padding-top:calc(72px + 4rem)}.legal h1{font-size:clamp(2.2rem,5vw,3.4rem)}.legal h2{font-size:1.35rem;margin-top:2.2rem}.legal p{color:var(--muted)}
.js .reveal{opacity:0;transform:translateY(24px);transition:opacity .8s var(--ease),transform .8s var(--ease)}
.js .reveal.in{opacity:1;transform:none}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important;scroll-behavior:auto!important}.reveal{opacity:1;transform:none}}
@media (max-width:960px){.hero-inner,.about,.contact{grid-template-columns:1fr}.steps{grid-template-columns:repeat(2,1fr)}.stats{grid-template-columns:repeat(2,1fr)}.stat:nth-child(3){border-left:0;padding-left:0}.footer-grid{grid-template-columns:1fr 1fr}}
@media (max-width:760px){.site-header .brand{font-size:.98rem}.menu-btn{display:grid}.hide-sm,.status{display:none}
.nav-links{position:fixed;inset:72px 0 auto;flex-direction:column;gap:0;padding:1rem 1.25rem 1.5rem;background:var(--bg);border-bottom:1px solid var(--line);transform:translateY(-130%);transition:transform .35s var(--ease)}
.nav-links.open{transform:none}.nav-links li a{display:block;padding:.9rem 0;font-size:1.05rem;border-bottom:1px solid var(--line)}
.nav-cta-mobile{display:block;margin-top:1rem}.nav-cta-mobile a{justify-content:center;border:0!important}
.steps,.footer-grid{grid-template-columns:1fr}.footer-bottom{flex-direction:column;gap:.6rem}}
`;


const LOT_A_CSS = `
/* Lot A — photos, galerie, visionneuse, carrousel d'avis, carte, apparition au défilement */
.hero-photo{margin-top:clamp(2rem,5vw,3.5rem);margin-bottom:0;padding:0}
.hero-photo img{width:100%;height:auto;aspect-ratio:3/2;max-height:520px;object-fit:cover;border-radius:var(--radius);box-shadow:var(--shadow)}
.card-photo{width:calc(100% + 3.6rem);max-width:none;margin:-1.8rem -1.8rem 1.2rem;height:auto;aspect-ratio:3/2;object-fit:cover;border-radius:var(--radius) var(--radius) 0 0}
.card{overflow:hidden}
.svc-photo{margin:0 0 2rem}.svc-photo img{width:100%;height:auto;aspect-ratio:3/1;object-fit:cover;border-radius:var(--radius)}
.gallery{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,1fr);gap:.8rem}
.gallery-item{display:block;width:100%;padding:0;border:0;background:none;cursor:zoom-in;border-radius:var(--radius-sm);overflow:hidden}
.gallery-item img{width:100%;height:auto;aspect-ratio:4/3;object-fit:cover;transition:transform .5s var(--ease)}
.gallery-item:hover img,.gallery-item:focus-visible img{transform:scale(1.05)}
.lightbox{border:0;padding:0;background:transparent;max-width:min(1100px,94vw);max-height:92vh;overflow:visible}
.lightbox::backdrop{background:rgba(0,0,0,.85);backdrop-filter:blur(4px)}
.lb-img{width:100%;height:auto;max-height:82vh;object-fit:contain;border-radius:var(--radius-sm)}
.lb-close,.lb-prev,.lb-next{position:absolute;z-index:2;background:rgba(0,0,0,.55);color:#fff;border-color:rgba(255,255,255,.25)}
.lb-close{top:-.6rem;right:-.6rem}.lb-prev{left:.6rem;top:50%;transform:translateY(-50%)}.lb-next{right:.6rem;top:50%;transform:translateY(-50%)}
.lb-count{text-align:center;color:#fff;margin:.6rem 0 0}
.testimonials{display:flex;gap:1rem;overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding:0 1rem;padding-bottom:1rem;overscroll-behavior-x:contain;scrollbar-width:thin}
.testimonials>.quote{flex:0 0 min(360px,85%);scroll-snap-align:start}
.map-box{margin-top:2rem;padding:1.2rem;border:1px dashed var(--line);border-radius:var(--radius-sm);display:flex;flex-wrap:wrap;gap:.8rem;align-items:center}
.map-box p{flex-basis:100%;margin:0}
.map-box iframe{width:100%;height:320px;border:0;border-radius:var(--radius-sm)}
@media (max-width:760px){.gallery{grid-template-columns:repeat(2,1fr)}}
@keyframes lp-reveal{from{opacity:0;transform:translateY(28px)}to{opacity:1;transform:none}}
@supports (animation-timeline: view()){@media (prefers-reduced-motion:no-preference){.reveal,.reveal.in{opacity:1;transform:none;transition:none;animation:lp-reveal linear both;animation-timeline:view();animation-range:entry 0% cover 28%}}}
@media (prefers-reduced-motion:reduce){.reveal,.reveal.in{opacity:1!important;transform:none!important;animation:none!important}.gallery-item img{transition:none}}
`;

const JS = `// Thème, menu mobile, en-tête, animations d'apparition et formulaire (JavaScript pur, sans dépendance)
(function () {
  // Image indisponible (illustration en file d'attente, réseau) : un nouvel essai, puis un fond décoratif plutôt qu'un trou.
  function fail(img) {
    if (!img.dataset.retry) { img.dataset.retry = '1'; setTimeout(function () { img.src = img.src.split('#')[0] + (img.src.indexOf('?') > -1 ? '&' : '?') + 'r=' + Date.now(); }, 2500 + Math.random() * 4000); return; }
    img.classList.add('img-missing');
  }
  document.addEventListener('error', function (e) { if (e.target && e.target.tagName === 'IMG' && !e.target.dataset.illus && !e.target.classList.contains('lb-img')) fail(e.target); }, true);
  // Illustrations générées : une requête à la fois (limite du service gratuit), chaque scène servant à plusieurs images.
  var urls = []; document.querySelectorAll('img[data-illus]').forEach(function (i) { if (urls.indexOf(i.dataset.illus) < 0) urls.push(i.dataset.illus); });
  (function next(k, tries) {
    if (k >= urls.length) return;
    var im = new Image();
    im.onload = function () { document.querySelectorAll('img[data-illus]').forEach(function (i) { if (i.dataset.illus === urls[k]) i.src = urls[k]; }); next(k + 1, 0); };
    im.onerror = function () { if (tries < 2) setTimeout(function () { next(k, tries + 1); }, 5000); else { document.querySelectorAll('img[data-illus]').forEach(function (i) { if (i.dataset.illus === urls[k]) i.classList.add('img-missing'); }); next(k + 1, 0); } };
    im.src = urls[k];
  })(0, 0);
  document.querySelectorAll('img').forEach(function (img) { if (img.complete && !img.naturalWidth) fail(img); });
})();
(function () {
  var root = document.documentElement;
  var toggle = document.getElementById('theme-toggle');
  if (toggle) toggle.addEventListener('click', function () {
    var next = root.dataset.theme === 'light' ? 'dark' : 'light';
    root.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch (e) {}
  });

  var menuBtn = document.getElementById('menu-btn');
  var links = document.getElementById('nav-links');
  if (menuBtn && links) {
    menuBtn.addEventListener('click', function () {
      var open = links.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', String(open));
    });
    links.addEventListener('click', function (e) {
      if (e.target.closest('a')) { links.classList.remove('open'); menuBtn.setAttribute('aria-expanded', 'false'); }
    });
  }

  var header = document.querySelector('.site-header');
  var onScroll = function () { if (header) header.classList.toggle('scrolled', window.scrollY > 8); };
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();

  var items = document.querySelectorAll('.reveal');
  // Contenu visible par défaut : il n'est masqué (classe js) que si ce script tourne, et tout réapparaît
  // au bout de 2,5 s si l'observateur ne se déclenche pas (aperçu en iframe, onglet en arrière-plan…).
  document.documentElement.classList.add('js');
  setTimeout(function () { items.forEach(function (el) { el.classList.add('in'); }); }, 2500);
  var cssScroll = window.CSS && CSS.supports && CSS.supports('animation-timeline: view()');
  if (cssScroll) items.forEach(function (el) { el.classList.add('in'); });
  else if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    items.forEach(function (el) { io.observe(el); });
  } else items.forEach(function (el) { el.classList.add('in'); });

  // Galerie + visionneuse (<dialog> natif, clavier : flèches, Échap)
  var lb = document.getElementById('lightbox');
  var shots = Array.prototype.slice.call(document.querySelectorAll('.gallery-item img'));
  if (lb && lb.showModal && shots.length) {
    var cur = 0, lbImg = lb.querySelector('.lb-img'), lbCount = lb.querySelector('.lb-count'), opener = null;
    var show = function (i) {
      cur = (i + shots.length) % shots.length;
      var s = shots[cur];
      lbImg.src = s.currentSrc || s.src; lbImg.alt = s.alt;
      lbCount.textContent = (cur + 1) + ' / ' + shots.length;
    };
    document.querySelectorAll('.gallery-item').forEach(function (b) {
      b.addEventListener('click', function () { opener = b; show(Number(b.dataset.index)); lb.showModal(); });
    });
    lb.querySelector('.lb-prev').addEventListener('click', function () { show(cur - 1); });
    lb.querySelector('.lb-next').addEventListener('click', function () { show(cur + 1); });
    lb.querySelector('.lb-close').addEventListener('click', function () { lb.close(); });
    lb.addEventListener('click', function (e) { if (e.target === lb) lb.close(); });
    lb.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft') show(cur - 1); else if (e.key === 'ArrowRight') show(cur + 1); });
    lb.addEventListener('close', function () { if (opener) opener.focus(); });
  }

  // Carte OpenStreetMap chargée uniquement au clic (aucun traceur avant)
  var mapBtn = document.getElementById('map-load');
  if (mapBtn) mapBtn.addEventListener('click', function () {
    var box = document.getElementById('map-box'), q = box.dataset.q;
    mapBtn.disabled = true; mapBtn.textContent = 'Chargement…';
    fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(q))
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j[0]) throw 0;
        var lat = +j[0].lat, lon = +j[0].lon, d = 0.006;
        box.innerHTML = '<iframe title="Plan d’accès" loading="lazy" width="600" height="320" src="https://www.openstreetmap.org/export/embed.html?bbox=' + (lon - d) + ',' + (lat - d) + ',' + (lon + d) + ',' + (lat + d) + '&layer=mapnik&marker=' + lat + ',' + lon + '"></iframe>';
      })
      .catch(function () { window.open('https://www.openstreetmap.org/search?query=' + encodeURIComponent(q), '_blank', 'noopener'); mapBtn.disabled = false; mapBtn.textContent = 'Afficher la carte'; });
  });

  var form = document.getElementById('contact-form');
  if (!form) return;
  var ts = document.getElementById('f-ts');
  if (ts) ts.value = String(Math.floor(Date.now() / 1000));
  var status = form.querySelector('.form-status');
  var say = function (msg, ok) { status.textContent = msg; status.className = 'form-status ' + (ok ? 'ok' : 'err'); };
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var bad = null;
    form.querySelectorAll('[required]').forEach(function (f) {
      var valid = f.type === 'checkbox' ? f.checked : f.value.trim() !== '' && (f.type !== 'email' || /^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(f.value));
      f.setAttribute('aria-invalid', String(!valid));
      if (!valid && !bad) bad = f;
    });
    if (bad) { say('Merci de compléter les champs indiqués.', false); bad.focus(); return; }
    var data = new FormData(form);
    var mailto = function () {
      var body = 'Nom : ' + data.get('name') + '\\nE-mail : ' + data.get('email') + '\\nTéléphone : ' + (data.get('phone') || '') + '\\n\\n' + data.get('message');
      window.location.href = 'mailto:' + form.dataset.mailto + '?subject=' + encodeURIComponent('Demande depuis le site') + '&body=' + encodeURIComponent(body);
      say('Votre logiciel de messagerie s’ouvre pour envoyer la demande.', true);
    };
    say('Envoi en cours…', true);
    fetch(form.action, { method: 'POST', body: data, headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (j) { if (j && j.ok) { form.reset(); say('Merci ! Votre demande a bien été envoyée. Réponse sous 24 h.', true); } else mailto(); })
      .catch(mailto);
  });
})();
`;

const PHP = (email: string) => `<?php
// Formulaire de contact (hébergement PHP type Hostinger). Envoi via mail() ; anti-spam : champ piège + délai minimal + limite de longueur.
header('Content-Type: application/json; charset=utf-8');
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); echo json_encode(['ok' => false]); exit; }
if (!empty($_POST['website'])) { echo json_encode(['ok' => true]); exit; }
// Délai minimal : un humain met plus de 3 s à remplir le formulaire (les robots non).
$ts = (int) ($_POST['ts'] ?? 0);
if ($ts <= 0 || time() - $ts < 3) { echo json_encode(['ok' => true]); exit; }
$name = trim(strip_tags($_POST['name'] ?? ''));
$email = filter_var(trim($_POST['email'] ?? ''), FILTER_VALIDATE_EMAIL);
$phone = trim(strip_tags($_POST['phone'] ?? ''));
$message = trim(strip_tags($_POST['message'] ?? ''));
if (!$name || !$email || !$message || mb_strlen($message) > 5000 || empty($_POST['consent'])) { http_response_code(422); echo json_encode(['ok' => false]); exit; }
$to = '${email.replace(/'/g, '')}';
$subject = '=?UTF-8?B?' . base64_encode('Nouvelle demande de ' . $name) . '?=';
$body = "Nom : $name\\nE-mail : $email\\nTéléphone : $phone\\n\\n$message";
$headers = "From: no-reply@" . preg_replace('/^www\\./', '', $_SERVER['HTTP_HOST'] ?? 'localhost') . "\\r\\nReply-To: $email\\r\\nContent-Type: text/plain; charset=UTF-8";
$sent = @mail($to, $subject, $body, $headers);
http_response_code($sent ? 200 : 500);
echo json_encode(['ok' => (bool) $sent]);
`;

/** Déplace une page dans un sous-dossier : les liens relatifs remontent d'un niveau. */
export function relocate(html: string, prefix = '../'): string {
  return html.replace(/(href|src)="(?!https?:|#|mailto:|tel:|data:|\/|\.\.\/)([^"]*)"/g, (_m, a, u) => `${a}="${prefix}${u}"`);
}

function blogPage(p: LocalProPlan, a: BlogArticle): string {
  const path = `blog/${a.slug}.html`;
  const ld = JSON.stringify({ '@context': 'https://schema.org', '@type': 'BlogPosting', headline: a.title, datePublished: a.date, author: { '@type': 'Organization', name: p.businessName }, mainEntityOfPage: `${p.siteUrl}/${path}` }).replace(/</g, '\\u003c');
  return `${head(p, `${a.title} — ${p.businessName}`, a.excerpt.slice(0, 158), path, `<script type="application/ld+json">${ld}</script>\n`)}
${bodyOpen(p)}
${header(p, false)}
<main id="main"><article class="article">
  <p class="kicker mono"><a href="index.html">Accueil</a> / <a href="index.html#actualites">Actualités</a></p>
  <h1>${esc(a.title)}</h1><p class="muted"><time datetime="${a.date}">${a.date.split('-').reverse().join('/')}</time></p>
  ${a.body.map((x) => `<p>${esc(x)}</p>`).join('\n  ')}
  <p><a class="btn btn-primary" href="index.html#contact">Demander un devis gratuit</a></p>
</article></main>
${footer(p)}`;
}

/** Applique les options du lot B à une page déjà rendue. */
function withFeatures(html: string, p: LocalProPlan, f: SiteFeatures, ctx: { lang: 'fr' | 'en'; frPath: string; swPath?: string }): string {
  const analytics = safeAnalyticsSnippet(f.analyticsSnippet);
  if (analytics) html = html.replace('</head>', `${analytics}\n</head>`);
  if (f.pwa && ctx.swPath) html = html.replace(/<html lang="(\w+)"/, `<html lang="$1" data-sw="${ctx.swPath}"`);
  if (f.multilingual && ctx.frPath === 'index.html') {
    const alt = `<link rel="alternate" hreflang="fr" href="${esc(p.siteUrl)}/">\n<link rel="alternate" hreflang="en" href="${esc(p.siteUrl)}/en/">\n<link rel="alternate" hreflang="x-default" href="${esc(p.siteUrl)}/">\n`;
    html = html.replace('</head>', `${alt}</head>`);
    const sw = ctx.lang === 'fr' ? '<a class="lang-switch" href="en/" hreflang="en" lang="en" aria-label="English version">EN</a>' : '<a class="lang-switch" href="index.html" hreflang="fr" lang="fr" aria-label="Version française">FR</a>';
    html = html.replace('<button class="icon-btn" id="theme-toggle"', `${sw}\n      <button class="icon-btn" id="theme-toggle"`);
  }
  if (f.whatsapp && /\d{6}/.test(p.phone.replace(/\D/g, ''))) html = html.replace('<script src="script.js" defer></script>', `${fabs(p, telHref(p.phone))}\n<script src="script.js" defer></script>`);
  return html;
}

function homeFeatures(html: string, p: LocalProPlan, f: SiteFeatures, posts: BlogArticle[]): string {
  const blocks: string[] = [];
  const booking = safeBookingUrl(f.bookingUrl);
  if (booking) blocks.push(bookingSection(booking));
  if (f.quote) blocks.push(quoteSection(p));
  if (f.blog) blocks.push(blogSection(posts));
  const fx = activeEffects(f.effects);
  const fxSec = effectSections(p, fx);
  if (fxSec) blocks.unshift(fxSec);
  const layers = heroLayers(fx);
  if (layers) html = html.replace('<div class="hero-glow" aria-hidden="true"></div>', `<div class="hero-glow" aria-hidden="true"></div>${layers}`);
  const bc = bodyClasses(fx);
  if (bc) html = html.replace(/<body class="/, `<body class="${bc} `);
  if (lotCJs(fx)) html = html.replace('<script src="script.js" defer></script>', '<script src="script.js" defer></script>\n<script src="effects.js" defer></script>');
  if (blocks.filter(Boolean).length) html = html.replace('  <section id="contact"', `${blocks.filter(Boolean).join('\n\n')}\n\n  <section id="contact"`);
  if (f.serviceFilters) {
    const cat = (i: number) => (parsePrice(p.services[i]?.price) === null ? 'devis' : 'fixe');
    let k = 0;
    html = html.replace(/(<section id="services"[\s\S]*?<\/section>)/, (sec) => {
      sec = sec.replace(/<(article class="card reveal(?: bento-main)?"|li class="reveal")>/g, (m, t) => (k < p.services.length ? `<${t} data-cat="${cat(k++)}">` : m));
      const bar = '<div class="filters" role="group" aria-label="Filtrer les services"><button type="button" data-filter="all" aria-pressed="true">Tous</button><button type="button" data-filter="fixe" aria-pressed="false">Prix annoncé</button><button type="button" data-filter="devis" aria-pressed="false">Sur devis</button></div>';
      return sec.replace(/(<\/h2><\/div>)/, `$1${bar}`);
    });
  }
  return html;
}

/** Construit tous les fichiers du site à partir d'un plan (déterministe, sans IA). `en` = traduction anglaise (option multilingue). */
export function buildLocalProSite(planInput: Partial<LocalProPlan> | LocalProPlan, features: SiteFeatures = {}, en?: Partial<LocalProPlan>): WebProjectFile[] {
  const p = normalizeLocalPlan(planInput);
  const f = features;
  const posts = f.blog ? normalizeBlog(p.blog, p) : [];
  const pages = ['index.html', 'mentions-legales.html', 'cgu.html', 'confidentialite.html'];
  const multi = !!(f.multilingual && en);
  const sw = (depth: string) => (f.pwa ? `${depth}sw.js` : undefined);
  const files: Record<string, string> = {
    'index.html': withFeatures(homeFeatures(p.extras ? applyProfile(indexHtml(p), p, p.extras) : indexHtml(p), p, f, posts), p, f, { lang: 'fr', frPath: 'index.html', swPath: sw('') }),
    ...Object.fromEntries(Object.entries(legalPages(p)).map(([k, v]) => [k, withFeatures(v, p, f, { lang: 'fr', frPath: k, swPath: sw('') })])),
    'style.css': CSS(p.accent) + identityCss(p) + LOT_A_CSS + PROFILE_CSS + (Object.entries(f).some(([k, v]) => k !== 'effects' && !!v) ? LOT_B_CSS : '') + lotCCss(activeEffects(f.effects)),
    'site.webmanifest': JSON.stringify({ name: p.businessName, short_name: p.businessName.slice(0, 12), description: p.heroSubtitle, lang: 'fr', start_url: './', display: 'standalone', background_color: D(p).theme === 'dark' ? '#0b0b0f' : '#fbfaf7', theme_color: p.accent, icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml' }] }, null, 2),
    'llms.txt': llmsTxt(p),
    'script.js': JS + (f.quote || f.serviceFilters || f.pwa || safeBookingUrl(f.bookingUrl) ? LOT_B_JS : ''),
    'contact.php': PHP(p.email),
    'favicon.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${p.accent}"/><text x="50%" y="56%" text-anchor="middle" dominant-baseline="middle" font-family="Arial,sans-serif" font-weight="800" font-size="36" fill="#fff">${esc(p.businessName.charAt(0))}</text></svg>`,
    'robots.txt': `User-agent: *\nAllow: /\nSitemap: ${p.siteUrl}/sitemap.xml\n`,
  };
  for (const a of posts) {
    const path = `blog/${a.slug}.html`;
    files[path] = relocate(withFeatures(blogPage(p, a), p, f, { lang: 'fr', frPath: path, swPath: sw('') }));
    pages.push(path);
  }
  if (posts.length) files['rss.xml'] = rssFeed(p, posts);
  if (multi) {
    const pe = normalizeLocalPlan({ ...planInput, ...en, design: p.design, accent: p.accent, businessName: p.businessName, phone: p.phone, email: p.email, siteUrl: p.siteUrl });
    let html = withFeatures(homeFeatures(indexHtml(pe), pe, { ...f, blog: false }, []), pe, f, { lang: 'en', frPath: 'index.html', swPath: sw('') });
    for (const [a, b] of EN_CHROME) html = html.split(a).join(b);
    html = html.replace('<html lang="fr"', '<html lang="en"').replace('og:locale" content="fr_FR"', 'og:locale" content="en_GB"').replace(`<link rel="canonical" href="${esc(p.siteUrl)}/">`, `<link rel="canonical" href="${esc(p.siteUrl)}/en/">`).replace(`og:url" content="${esc(p.siteUrl)}/"`, `og:url" content="${esc(p.siteUrl)}/en/"`);
    files['en/index.html'] = relocate(html);
    pages.push('en/');
  }
  const fx = activeEffects(f.effects);
  const fxJs = lotCJs(fx);
  if (fxJs) files['effects.js'] = fxJs;
  if (fx.lottie) files['fx/anim.json'] = lottieJson(p.accent);
  if (f.pwa) files['sw.js'] = serviceWorker(pages.filter((x) => x.endsWith('.html')), String(hashString(JSON.stringify(p))));
  files['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${pages.map((pg) => `  <url><loc>${esc(p.siteUrl)}/${pg === 'index.html' ? '' : pg}</loc>${multi && (pg === 'index.html' || pg === 'en/') ? `<xhtml:link rel="alternate" hreflang="fr" href="${esc(p.siteUrl)}/"/><xhtml:link rel="alternate" hreflang="en" href="${esc(p.siteUrl)}/en/"/>` : ''}</url>`).join('\n')}\n</urlset>\n`;
  if (fx.astroExport) Object.assign(files, astroFiles(files, p.businessName));
  return Object.entries(files).map(([path, content]) => ({ path, content, size: new Blob([content]).size, isModified: true }));
}

// ---------------------------------------------------------------------------
// Étape IA : plan de contenu JSON
// ---------------------------------------------------------------------------

/** Demande = entreprise locale de service (artisan, dépanneur, commerce de proximité…) → pipeline « Service local pro ». */
export function isLocalBusinessRequest(prompt: string): boolean {
  return /dépann|depann|réparat|reparat|plomb|électric|electric|serrur|artisan|garage|coiffeu|esthétic|institut|cabinet|avocat|notaire|dentist|médecin|medecin|kiné|kine|ostéo|osteo|vétérin|veterin|coach|nettoyage|ménage|menage|jardin|paysag|peintre|maçon|macon|menuis|couvreur|chauffag|climatis|déménag|demenag|taxi|auto-école|auto-ecole|boulanger|fleuriste|traiteur|pressing|informatique|photograph|agence immobili|courtier|comptab|artisan|local|quartier|à domicile|a domicile/i.test(prompt);
}

export const LOCAL_PLAN_SYSTEM_PROMPT = `Tu es directeur artistique et rédacteur web senior pour des entreprises locales françaises.
Tu rédiges le CONTENU d'un site vitrine professionnel (le code est produit ailleurs).
COORDONNÉES : n'invente JAMAIS de téléphone, d'e-mail, d'adresse postale, de code postal ni de SIRET. Reprends-les uniquement s'ils figurent dans la demande ou les informations fournies ; sinon laisse ces champs vides ("").
Réponds UNIQUEMENT avec un objet JSON valide (pas de markdown, pas de texte autour) respectant exactement ce schéma :
{"businessName":"nom court et crédible","tagline":"activité en 4-6 mots","heroTitle":"promesse forte, 3-6 mots, finit par une virgule","heroAccent":"chute courte 2-3 mots","heroSubtitle":"1-2 phrases concrètes (bénéfice, délai, zone)","activity":"activité","schemaType":"type schema.org précis (ex. ComputerStore, Plumber, Electrician, Locksmith, HairSalon, AutoRepair, Dentist, Attorney, HomeAndConstructionBusiness, LocalBusiness)","city":"","postalCode":"","street":"uniquement si fournie, sinon vide","region":"","phone":"uniquement si fourni, sinon vide","email":"uniquement si fourni, sinon vide","siteUrl":"https://www.nomdomaine.fr","hours":[{"days":"","hours":""}],"areaServed":["5 à 8 communes proches réelles"],"stats":[{"value":"","label":""}] (exactement 4),"steps":[{"title":"1 mot","description":"1 phrase"}] (exactement 4),"services":[{"title":"","description":"1-2 phrases concrètes","icon":"un parmi wrench|laptop|shield|wifi|data|home|clock|star|phone|spark|leaf|heart","price":"dès XX €"}] (6),"pricing":[{"name":"","price":"","period":"","features":["3-4 points"],"featured":false}] (3, celle du milieu featured:true),"testimonials":[{"name":"Prénom N.","role":"profil, quartier","quote":"avis précis et naturel","rating":5}] (3),"faq":[{"q":"","a":""}] (5 questions réelles de clients),"about":"2-3 phrases","accent":"#rrggbb couleur d'accent adaptée au métier, contrastée sur fond sombre et clair","owner":"Prénom Nom","legalForm":"","siret":"uniquement si fourni, sinon vide","design":{"fonts":"inter-instrument|grotesk-fraunces|manrope-playfair|dmsans-dmserif|sora-lora|outfit-caveat","shape":"soft|sharp|pill|brutal","palette":"ink|warm|forest|navy|paper","theme":"dark|light"}}
Pour "design", choisis UNE valeur par axe qui exprime la personnalité du métier (ex. avocat : manrope-playfair, sharp, navy ; fleuriste : outfit-caveat, pill, paper ; garage : grotesk-fraunces, brutal, ink, dark ; dépanneur tech : sora-lora, soft, ink, dark). La mise en page (hero, sections, motif, animations) est choisie automatiquement. Évite le choix par défaut : chaque site doit avoir une identité propre.
Règles : français naturel et précis, aucun lorem ipsum, aucune promesse illégale, prix réalistes pour la ville, ton professionnel et chaleureux. Si la demande ne précise pas de ville, choisis une ville française plausible.`;

/** Extrait le premier objet JSON d'une réponse de modèle (tolère ```json …``` et le texte parasite). */
export function parsePlanJson(text: string): any {
  // Tolérant : les modèles gratuits renvoient souvent un JSON presque valide (« "label="98" », virgule finale, tronqué).
  let raw: any;
  try {
    raw = parseLooseJson(text);
  } catch {
    throw new Error('Plan JSON introuvable dans la réponse du modèle.');
  }
  if (Array.isArray(raw)) raw = raw.find((x) => x && typeof x === 'object' && x.businessName) ?? raw[0];
  if (raw && typeof raw === 'object' && !raw.businessName && raw.plan && typeof raw.plan === 'object') raw = raw.plan;
  if (!raw || typeof raw !== 'object' || !raw.businessName || !Array.isArray(raw.services)) throw new Error('Plan JSON incomplet.');
  return raw;
}

function llmsTxt(p: LocalProPlan): string {
  return `# ${p.businessName}

> ${p.tagline} à ${p.city}. ${p.heroSubtitle}

## Coordonnées
- Adresse : ${p.street}, ${p.postalCode} ${p.city}
- Téléphone : ${p.phone}
- E-mail : ${p.email}
- Horaires : ${p.hours.map((h) => `${h.days} ${h.hours}`).join(' ; ')}
- Zone d’intervention : ${p.areaServed.join(', ')}

## Services
${p.services.map((s) => `- ${s.title}${s.price ? ` (${s.price})` : ''} : ${s.description}`).join('\n')}

## Pages
- [Accueil](${p.siteUrl}/)
- [Mentions légales](${p.siteUrl}/mentions-legales.html)
- [Confidentialité](${p.siteUrl}/confidentialite.html)
`;
}

const PALETTES: Record<LocalProDesign['palette'], { dark: string; light: string }> = {
  ink: { dark: '', light: '' },
  warm: { dark: '--bg:#14100c;--bg-2:#1c1611;--text:#f6efe6;--muted:#b9ab9a;--subtle:#8a7c6c', light: '--bg:#fbf6ee;--bg-2:#f3eadc;--text:#2a1f16;--muted:#6b5a48;--subtle:#8f7d69' },
  forest: { dark: '--bg:#0a120e;--bg-2:#0f1a14;--text:#eef5ef;--muted:#9fb3a6;--subtle:#71877a', light: '--bg:#f6faf5;--bg-2:#e9f2e8;--text:#122017;--muted:#4b6253;--subtle:#6f8576' },
  navy: { dark: '--bg:#070b16;--bg-2:#0c1222;--text:#eef2fb;--muted:#9aa6c2;--subtle:#6c7896', light: '--bg:#f7f9fd;--bg-2:#eaf0fa;--text:#0d1630;--muted:#4c5878;--subtle:#707b98' },
  paper: { dark: '--bg:#111111;--bg-2:#191919;--text:#f2f2f0;--muted:#a8a8a4;--subtle:#7a7a76', light: '--bg:#ffffff;--bg-2:#f5f5f3;--text:#111111;--muted:#555555;--subtle:#777777' },
};
const SHAPES: Record<LocalProDesign['shape'], string> = {
  soft: '--radius:18px;--radius-sm:12px;--btn-radius:999px;--border-w:1px',
  sharp: '--radius:4px;--radius-sm:2px;--btn-radius:4px;--border-w:1px',
  pill: '--radius:28px;--radius-sm:18px;--btn-radius:999px;--border-w:1px',
  brutal: '--radius:0px;--radius-sm:0px;--btn-radius:0px;--border-w:2px',
};
const MOTIFS: Record<LocalProDesign['motif'], string> = {
  grid: 'background-image:linear-gradient(var(--line) 1px,transparent 1px),linear-gradient(90deg,var(--line) 1px,transparent 1px);background-size:64px 64px',
  dots: 'background-image:radial-gradient(var(--line) 1.5px,transparent 1.6px);background-size:22px 22px',
  blobs: 'background:radial-gradient(28% 34% at 82% 22%,var(--accent-soft),transparent 70%),radial-gradient(22% 28% at 12% 78%,var(--accent-soft),transparent 70%)',
  lines: 'background-image:repeating-linear-gradient(135deg,var(--line) 0 1px,transparent 1px 18px)',
  rings: 'background-image:repeating-radial-gradient(circle at 85% 15%,transparent 0 38px,var(--line) 38px 39px)',
};
const REVEALS: Record<LocalProDesign['reveal'], string> = {
  rise: 'transform:translateY(24px)',
  fade: 'transform:none',
  scale: 'transform:scale(.96)',
  slide: 'transform:translateX(-28px)',
};

/** Couche d'identité : polices, palette, formes, motif, apparition et variantes de mise en page. */
function identityCss(p: LocalProPlan): string {
  const d = D(p);
  const f = FONT_PAIRS[d.fonts];
  const pal = PALETTES[d.palette];
  const hex = p.accent.slice(1);
  const lum = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const L = 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2];
  const onAccent = L > 0.4 ? '#111111' : '#ffffff';
  // Accent clair : version assombrie pour le texte sur fond clair (contraste AA).
  const textAccentLight = L > 0.18 ? 'color-mix(in srgb,var(--accent) 55%,#000)' : 'var(--accent)';
  return `
/* Identité — ${designSignature(d)} */
:root{--on-accent:${onAccent}}
.btn-primary,.badge,.brand-mark{color:var(--on-accent)}
[data-theme="light"] em,[data-theme="light"] .kicker,[data-theme="light"] .step-n,[data-theme="light"] .svc-n,[data-theme="light"] .hero-chips .mono{color:${textAccentLight}}
:root{--display:${f.display},var(--font);--font:${f.body},ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;--serif:${f.accent},Georgia,serif;${SHAPES[d.shape]}}
${pal.dark ? `[data-theme="dark"]{${pal.dark}}` : ''}
${pal.light ? `[data-theme="light"]{${pal.light}}` : ''}
em{font-style:${f.accentItalic ? 'italic' : 'normal'}}
${d.fonts === 'outfit-caveat' ? 'em{font-size:1.12em}' : ''}
.btn{border-radius:var(--btn-radius)}
.card,.plan,.quote,.form,.hero-card,.steps li,.hero-visual,.stats-card{border-width:var(--border-w)}
${d.shape === 'brutal' ? '.card,.plan,.quote,.form,.hero-card,.hero-visual,.stats-card{box-shadow:6px 6px 0 var(--text)}.btn-primary{box-shadow:4px 4px 0 var(--text)}.card:hover{transform:translate(-3px,-3px);box-shadow:9px 9px 0 var(--accent)}' : ''}
${d.shape === 'sharp' ? '.section-head h2{text-transform:none;letter-spacing:-.035em}.kicker{border-left:3px solid var(--accent);padding-left:.6rem}' : ''}
.motif{position:absolute;inset:0;z-index:-2;${MOTIFS[d.motif]};mask-image:radial-gradient(ellipse at 50% 30%,#000 25%,transparent 75%);opacity:.7;pointer-events:none}
.js .reveal{${REVEALS[d.reveal]}}
.js .reveal.in{transform:none}
.card .card-icon{transition:transform .35s var(--ease)}.card:hover .card-icon{transform:rotate(-6deg) scale(1.08)}
.btn-primary:hover{filter:brightness(1.08)}
/* Hero centré */
.hero-centered .hero-inner{grid-template-columns:1fr;text-align:center;justify-items:center}
.hero-centered .lead{margin-inline:auto}.hero-centered .cta-row{justify-content:center}
.hero-chips{display:flex;flex-wrap:wrap;justify-content:center;gap:.6rem;list-style:none;padding:0;margin-top:2.5rem}
.hero-chips li{display:flex;gap:.5rem;align-items:center;padding:.5rem 1rem;border:var(--border-w) solid var(--line);border-radius:var(--btn-radius);background:var(--surface);font-weight:500}
.hero-chips .mono{color:var(--accent)}
/* Hero éditorial */
.hero-editorial h1{font-size:clamp(2.8rem,7.5vw,6.4rem)}
.hero-visual{position:relative;aspect-ratio:4/5;border-radius:var(--radius);border:var(--border-w) solid var(--line);overflow:hidden;background:linear-gradient(160deg,var(--accent),color-mix(in srgb,var(--accent) 35%,var(--bg)));color:#fff;box-shadow:var(--shadow)}
.visual-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.visual-shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.35),transparent 40%,rgba(0,0,0,.45))}.visual-badge,.visual-foot{z-index:1}.hero-visual:has(.visual-img) .visual-letter{display:none}
.visual-letter{position:absolute;right:-.08em;bottom:-.25em;font-family:var(--serif);font-style:italic;font-size:clamp(14rem,26vw,22rem);line-height:1;opacity:.22}
.visual-badge{position:absolute;left:1.4rem;top:1.4rem;padding:1rem 1.2rem;border-radius:var(--radius-sm);background:rgba(0,0,0,.28);backdrop-filter:blur(8px)}
.visual-badge strong{display:block;font-size:2rem;line-height:1}.visual-badge span{font-size:.85rem;opacity:.85}
.visual-foot{position:absolute;left:1.4rem;bottom:1.4rem;display:flex;gap:.6rem;align-items:center;font-size:.9rem}
/* Hero bandeau */
.hero-banner .hero{padding-top:72px}
.banner{position:relative;isolation:isolate;overflow:hidden;background:linear-gradient(135deg,var(--accent),color-mix(in srgb,var(--accent) 55%,#000));color:#fff;padding:clamp(4rem,9vw,7rem) 0 clamp(6rem,10vw,8rem);clip-path:polygon(0 0,100% 0,100% 88%,0 100%)}
.banner .hero-inner{grid-template-columns:1fr}.banner .lead,.banner .eyebrow{color:rgba(255,255,255,.88)}.banner em{color:#fff}
.banner .chip{background:rgba(255,255,255,.2);color:#fff}.banner .eyebrow{border-color:rgba(255,255,255,.3);background:rgba(255,255,255,.08)}
.banner .btn-primary{background:#fff;color:#111;box-shadow:none}.banner .btn-ghost{color:#fff;border-color:rgba(255,255,255,.4);background:transparent}
.banner .motif{--line:rgba(255,255,255,.18)}
.stats-card{margin-top:-4rem;position:relative;background:var(--bg);border:var(--border-w) solid var(--line);border-radius:var(--radius);padding:1.6rem 1.8rem 1.8rem;box-shadow:var(--shadow)}
/* Services en liste */
.svc-list{list-style:none;padding:0;margin:0;border-top:var(--border-w) solid var(--line)}
.svc-list li{display:grid;grid-template-columns:auto 1fr auto;gap:1.5rem;align-items:baseline;padding:1.6rem 0;border-bottom:var(--border-w) solid var(--line);transition:padding .3s var(--ease)}
.svc-list li:hover{padding-left:.8rem}
.svc-n{font-family:var(--serif);font-style:italic;font-size:2rem;color:var(--accent);line-height:1}
.svc-list h3{font-size:1.4rem;margin-bottom:.3rem}.svc-list p{color:var(--muted);margin:0;max-width:60ch}
/* Services bento */
.bento{display:grid;grid-template-columns:repeat(3,1fr);gap:1rem}
.bento-main{grid-column:span 2;grid-row:span 2;background:linear-gradient(150deg,var(--accent-soft),var(--surface))}
.bento-main h3{font-size:clamp(1.5rem,2.6vw,2.2rem)}.bento-main p{font-size:1.05rem}
@media (max-width:960px){.bento{grid-template-columns:1fr 1fr}.hero-visual{aspect-ratio:16/10}}
@media (max-width:760px){.bento{grid-template-columns:1fr}.bento-main{grid-column:auto;grid-row:auto}.svc-list li{grid-template-columns:auto 1fr}.svc-list .price-tag{grid-column:2}.stats-card{margin-top:-3rem;padding:1.2rem}}
`;
}

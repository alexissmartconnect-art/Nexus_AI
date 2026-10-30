// Thème clair global : extrait de src/ toutes les classes de couleur "sombres" codées en dur
// (bg-black, bg-zinc-900, bg-[#0a0d14], text-white, border-white/10…) et produit une feuille
// qui les remappe vers des équivalents clairs lisibles sous `html.light`.
// Couvre menus, modales, toasts, studios, portails : tout ce qui porte ces classes, partout.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const GENERATED_CSS = 'src/styles/light-theme.generated.css';
const NEUTRALS = 'black|white|zinc|slate|gray|neutral|stone';
const TOKEN_RE = new RegExp(
  String.raw`(?<![\w:-])((?:hover|focus|focus-within|group-hover|active|placeholder):)?(bg|from|via|to|border|border-[trblxy]|text|divide|placeholder|ring|outline)-(?:(${NEUTRALS})(?:-(\d{2,3}))?|\[(#[0-9a-fA-F]{3,8})\])(?:\/(\d{1,3}))?(?![\w\-\[])`,
  'g',
);

function walk(dir, out = []) {
  for (const e of readdirSync(dir)) {
    const f = join(dir, e);
    if (statSync(f).isDirectory()) walk(f, out);
    else if (/\.(tsx?|jsx?)$/.test(e)) out.push(f);
  }
  return out;
}

function hexLum(hex) {
  let h = hex.slice(1);
  if (h.length === 3 || h.length === 4) h = h.slice(0, 3).split('').map((c) => c + c).join('');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Luminosité approximative 0..1 d'une couleur de token. */
export function tokenLum(color, shade, hex) {
  if (hex) return hexLum(hex);
  if (color === 'black') return 0;
  if (color === 'white') return 1;
  return 1 - (Number(shade ?? 500) / 1000);
}

/** Règle claire pour un token, ou null s'il est déjà lisible en clair. */
export function lightRule(m) {
  const [, variant, prop, color, shade, hex, alphaStr] = m;
  const lum = tokenLum(color, shade, hex);
  const a = alphaStr ? Number(alphaStr) / 100 : 1;
  const dark = lum < 0.35;
  const lightTone = lum > 0.65;
  const isWhite = color === 'white';
  let decl = null;
  if (prop === 'bg') {
    if (isWhite && alphaStr) decl = `background-color: rgba(15, 23, 42, ${Math.min(0.12, +(a * 0.8).toFixed(3))})`;
    else if (dark) {
      if (color === 'black' && alphaStr) decl = a >= 0.5 ? `background-color: rgba(255, 255, 255, ${Math.max(0.8, a).toFixed(2)})__BACKDROP__` : `background-color: rgba(15, 23, 42, ${+(a * 0.15).toFixed(3)})`;
      else {
        const base = lum < 0.06 ? '248, 250, 252' : lum < 0.12 ? '255, 255, 255' : lum < 0.22 ? '241, 245, 249' : '226, 232, 240';
        decl = `background-color: rgba(${base}, ${alphaStr ? Math.max(0.7, a) : 1})`;
      }
    }
  } else if (prop === 'from' || prop === 'via' || prop === 'to') {
    if (dark) decl = `--tw-gradient-${prop}: ${lum < 0.12 ? '#f8fafc' : '#eef2f7'}`;
  } else if (prop.startsWith('border') || prop === 'divide' || prop === 'outline') {
    let c = null;
    if (isWhite && alphaStr) c = `rgba(15, 23, 42, ${Math.min(0.22, Math.max(0.08, +(a * 1.4).toFixed(3)))})`;
    else if (dark) c = alphaStr ? 'rgba(148, 163, 184, 0.45)' : '#e2e8f0';
    if (c) decl = prop === 'divide' ? `__DIVIDE__${c}` : prop === 'outline' ? `outline-color: ${c}` : `border-color: ${c}`;
  } else if (prop === 'ring') {
    if (isWhite && alphaStr) decl = `--tw-ring-color: rgba(15, 23, 42, ${Math.min(0.2, +(a * 1.4).toFixed(3))})`;
    else if (dark) decl = '--tw-ring-color: #cbd5e1';
  } else if (prop === 'text' || prop === 'placeholder') {
    if (lightTone || isWhite) {
      const c = isWhite
        ? (alphaStr ? `rgba(15, 23, 42, ${Math.max(0.55, a).toFixed(2)})` : '#0f172a')
        : lum > 0.85 ? '#0f172a' : lum > 0.75 ? '#1e293b' : '#334155';
      decl = prop === 'placeholder' ? `__PH__${c}` : `color: ${c}`;
    } else if (lum >= 0.45 && lum <= 0.65 && color && !hex) {
      decl = 'color: #475569'; // gris moyens (400/500) : un cran plus contrasté sur fond clair
    }
  }
  if (!decl) return null;
  const token = m[0];
  const sel = `html.light [class~="${token}"]`;
  // Texte blanc sur bouton coloré (bg-amber-500, dégradé…) : on le garde blanc.
  const keepOnColor = prop === 'text' && isWhite
    ? ':not([class*="bg-red-"]):not([class*="bg-orange-"]):not([class*="bg-amber-"]):not([class*="bg-yellow-"]):not([class*="bg-lime-"]):not([class*="bg-green-"]):not([class*="bg-emerald-"]):not([class*="bg-teal-"]):not([class*="bg-cyan-"]):not([class*="bg-sky-"]):not([class*="bg-blue-"]):not([class*="bg-indigo-"]):not([class*="bg-violet-"]):not([class*="bg-purple-"]):not([class*="bg-fuchsia-"]):not([class*="bg-pink-"]):not([class*="bg-rose-"]):not([class*="bg-gradient"]):not([class*="bg-linear"]):not([class*="from-"])'
    : '';
  let full;
  if (variant === 'hover:') full = `${sel}${keepOnColor}:hover`;
  else if (variant === 'focus:') full = `${sel}${keepOnColor}:focus`;
  else if (variant === 'focus-within:') full = `${sel}:focus-within`;
  else if (variant === 'active:') full = `${sel}:active`;
  else if (variant === 'group-hover:') full = `html.light .group:hover [class~="${token}"]${keepOnColor}`;
  else if (variant === 'placeholder:') full = `${sel}::placeholder`;
  else full = `${sel}${keepOnColor}`;
  if (decl.startsWith('__DIVIDE__')) return `${full} > :not(:last-child) { border-color: ${decl.slice(10)}; }`;
  if (decl.endsWith('__BACKDROP__')) {
    // Opaque-ish → panneau clair ; mais un voile plein écran (inset-0) reste un voile qui assombrit.
    return `${full} { ${decl.slice(0, -12)}; }\n${full}[class~="inset-0"] { background-color: rgba(15, 23, 42, 0.35); }`;
  }
  if (decl.startsWith('__PH__')) return `${sel}::placeholder { color: ${decl.slice(6)}; }`;
  return `${full} { ${decl}; }`;
}

/** Tous les tokens couleur présents dans src/, avec leur règle claire (null = rien à faire). */
const CHROMA = 'red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const CHROMA_RE = new RegExp(String.raw`(?<![\w:-])((?:hover|group-hover):)?(text|bg|border|from|via|to)-(${CHROMA})-(\d{2,3})(?:\/(\d{1,3}))?(?![\w\-\[])`, 'g');

/** Accents colorés : texte pâle (≤400) → 700 ; fonds/bords très sombres (≥800) → teintes claires. */
export function chromaRule(m) {
  const [token, variant, prop, color, shadeStr, alphaStr] = m;
  const shade = Number(shadeStr);
  let decl = null;
  if (prop === 'text' && shade <= 400) decl = `color: var(--color-${color}-700)`;
  else if (prop === 'bg' && shade >= 800) decl = `background-color: color-mix(in oklab, var(--color-${color}-100) ${alphaStr ? Math.max(60, Number(alphaStr)) : 100}%, transparent)`;
  else if (prop === 'border' && shade >= 800) decl = `border-color: var(--color-${color}-200)`;
  else if ((prop === 'from' || prop === 'via' || prop === 'to') && shade >= 800) decl = `--tw-gradient-${prop}: var(--color-${color}-100)`;
  if (!decl) return null;
  const sel = `[class~="${token}"]`;
  if (variant === 'hover:') return `html.light ${sel}:hover { ${decl}; }`;
  if (variant === 'group-hover:') return `html.light .group:hover ${sel} { ${decl}; }`;
  return `html.light ${sel} { ${decl}; }`;
}

export function collectTokens(root) {
  const map = new Map();
  for (const f of walk(join(root, 'src'))) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(TOKEN_RE)) if (!map.has(m[0])) map.set(m[0], lightRule(m));
    for (const m of src.matchAll(CHROMA_RE)) if (!map.has(m[0])) map.set(m[0], chromaRule(m));
  }
  return new Map([...map.entries()].sort(([a], [b]) => a.localeCompare(b)));
}

export function renderCss(tokens) {
  const rules = [...tokens.values()].filter(Boolean);
  return `/* GÉNÉRÉ par scripts/gen-light-theme.mjs — ne pas éditer à la main. */\n/* ${rules.length} classes sombres remappées pour le thème clair. */\n${rules.join('\n')}\n`;
}

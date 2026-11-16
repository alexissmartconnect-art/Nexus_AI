/**
 * Scripts injectés DANS la page du Chromium (`Runtime.evaluate`).
 *
 * Ils sont écrits comme de vraies fonctions puis sérialisées : le code exécuté est donc identique
 * à celui relu ici, et un test vérifie qu'il est syntaxiquement valide. Aucun accès à des variables
 * du serveur : seuls `document`, `window` et `location` de la page sont utilisés.
 */

export interface BrowserElement {
  ref: number;
  tag: string;
  role: string;
  name: string;
  href?: string;
  type?: string;
  value?: string;
  disabled?: boolean;
  checked?: boolean;
}

export interface BrowserSnapshot {
  url: string;
  title: string;
  text: string;
  elements: BrowserElement[];
  scroll: { y: number; maxY: number };
  viewport: { width: number; height: number };
  capturedAt: string;
}

export const MAX_SNAPSHOT_ELEMENTS = 120;
export const MAX_SNAPSHOT_TEXT = 8000;

/** Instantané lisible : titre, texte visible, éléments interactifs numérotés (data-nexus-ref). */
export function pageSnapshotFn(): string {
  const MAX_ELEMENTS = 120;
  const MAX_TEXT = 8000;
  const MAX_NAME = 120;
  const doc = document;
  const clean = (value: unknown): string => String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
  // `innerText` respecte la mise en page ; `textContent` sert de repli (moteurs qui ne l'exposent pas).
  const textOf = (el: Element | null): string => {
    if (!el) return '';
    const rendered = (el as HTMLElement).innerText;
    if (typeof rendered === 'string' && rendered.trim()) return rendered;
    return el.textContent || '';
  };
  const hiddenByAncestor = (el: Element): boolean => {
    let node: Element | null = el;
    for (let depth = 0; node && depth < 8; depth += 1) {
      if ((node as HTMLElement).hidden) return true;
      const style = window.getComputedStyle(node);
      if (style && (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse')) return true;
      node = node.parentElement;
    }
    return false;
  };
  const isVisible = (el: Element): boolean => {
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return false;
    const style = window.getComputedStyle(el);
    if (!style) return false;
    if (Number(style.opacity) < 0.05) return false;
    if (hiddenByAncestor(el)) return false;
    return rect.bottom >= -4 && rect.top <= (window.innerHeight || 0) + 4000;
  };
  const selector = [
    'a[href]',
    'button',
    'input:not([type="hidden"])',
    'textarea',
    'select',
    'summary',
    '[role="button"]',
    '[role="link"]',
    '[role="tab"]',
    '[role="checkbox"]',
    '[role="menuitem"]',
    '[role="option"]',
    '[role="searchbox"]',
    '[contenteditable="true"]',
    '[onclick]',
  ].join(',');

  try {
    const previous = doc.querySelectorAll('[data-nexus-ref]');
    for (let i = 0; i < previous.length; i += 1) previous[i].removeAttribute('data-nexus-ref');

    const nodes = doc.querySelectorAll(selector);
    const elements: BrowserElement[] = [];
    let ref = 0;
    for (let i = 0; i < nodes.length && elements.length < MAX_ELEMENTS; i += 1) {
      const el = nodes[i];
      if (!(el instanceof HTMLElement)) continue;
      if (!isVisible(el)) continue;
      ref += 1;
      el.setAttribute('data-nexus-ref', String(ref));
      const tag = el.tagName.toLowerCase();
      const role = el.getAttribute('role') || (tag === 'a' ? 'link' : tag === 'button' ? 'button' : tag === 'input' ? (el.getAttribute('type') || 'input') : tag);
      const name = clean(
        el.getAttribute('aria-label') ||
          el.getAttribute('placeholder') ||
          textOf(el) ||
          el.getAttribute('title') ||
          (el as HTMLInputElement).value ||
          el.getAttribute('name') ||
          el.getAttribute('alt') ||
          '',
      );
      const item: BrowserElement = { ref, tag, role, name };
      if (el instanceof HTMLAnchorElement && el.href) item.href = el.href.slice(0, 400);
      if (el instanceof HTMLInputElement) {
        item.type = el.type;
        if (el.type === 'checkbox' || el.type === 'radio') item.checked = el.checked;
        if (el.value) item.value = el.value.slice(0, 100);
      }
      if (el instanceof HTMLTextAreaElement && el.value) item.value = el.value.slice(0, 100);
      if ((el as HTMLButtonElement).disabled) item.disabled = true;
      elements.push(item);
    }

    const body = doc.body;
    const text = textOf(body).replace(/\n{3,}/g, '\n\n').trim();
    const docEl = doc.documentElement;
    const result: BrowserSnapshot = {
      url: location.href,
      title: doc.title || '',
      text: text.slice(0, MAX_TEXT),
      elements,
      scroll: {
        y: Math.round(window.scrollY || 0),
        maxY: Math.max(0, Math.round((docEl ? docEl.scrollHeight : 0) - (window.innerHeight || 0))),
      },
      viewport: { width: window.innerWidth || 0, height: window.innerHeight || 0 },
      capturedAt: new Date().toISOString(),
    };
    return JSON.stringify(result);
  } catch (err) {
    return JSON.stringify({ error: String(err && (err as Error).message ? (err as Error).message : err).slice(0, 200) });
  }
}

/** Centre d'un élément ciblé par sa référence, après l'avoir amené dans la vue. */
export function elementCenterFn(ref: number): string {
  const el = document.querySelector('[data-nexus-ref="' + String(Math.trunc(ref)) + '"]');
  if (!el) return '';
  try { el.scrollIntoView({ block: 'center', inline: 'center' }); } catch { /* déjà visible */ }
  const rect = el.getBoundingClientRect();
  if (!rect || rect.width < 1 || rect.height < 1) return '';
  return JSON.stringify({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, width: rect.width, height: rect.height });
}

/** Prépare un champ : focus + sélection du contenu existant (sans l'effacer si `clear` est faux). */
export function focusFieldFn(ref: number, clear: boolean): string {
  const el = document.querySelector('[data-nexus-ref="' + String(Math.trunc(ref)) + '"]') as HTMLElement | null;
  if (!el) return 'missing';
  try { el.scrollIntoView({ block: 'center', inline: 'center' }); } catch { /* déjà visible */ }
  el.focus();
  if (clear) {
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
      if (descriptor && descriptor.set) descriptor.set.call(el, '');
      else el.value = '';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (el.isContentEditable) {
      el.textContent = '';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  const selection = window.getSelection();
  if (selection && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
    try { el.select(); } catch { /* champ non sélectionnable */ }
  }
  return 'ok';
}

/** Fait défiler la page (positif = vers le bas). Renvoie la position atteinte. */
export function scrollFn(dy: number, dx: number): string {
  const deltaX = Number.isFinite(dx) ? Math.trunc(dx) : 0;
  const deltaY = Number.isFinite(dy) ? Math.trunc(dy) : 0;
  window.scrollBy(deltaX, deltaY);
  return JSON.stringify({ x: Math.round(window.scrollX || 0), y: Math.round(window.scrollY || 0) });
}

/** Vrai si le sélecteur correspond à au moins un élément. */
export function existsFn(selector: string): string {
  try { return document.querySelector(selector) ? 'yes' : 'no'; } catch { return 'invalid'; }
}

/** Texte brut de la page uniquement (utilisé pour extraire un contenu long). */
export function pageTextFn(limit: number): string {
  const body = document.body;
  if (!body) return '';
  const rendered = (body as HTMLElement).innerText;
  const raw = typeof rendered === 'string' && rendered.trim() ? rendered : body.textContent || '';
  const text = raw.replace(/\n{3,}/g, '\n\n').trim();
  return text.slice(0, Math.max(100, Math.min(20000, Math.trunc(limit) || 8000)));
}

/**
 * Préambule des expressions évaluées dans la page.
 *
 * Les bundlers (esbuild, tsx) enveloppent les fonctions nommées dans un helper `__name(...)`
 * quand `keepNames` est actif : la fonction sérialisée contiendrait alors des appels à `__name`,
 * absent du contexte de la page. On fournit donc ce helper localement — le code exécuté reste
 * exactement celui qui est testé ici.
 */
export const PAGE_PRELUDE = 'const __name = (value) => value;';

/** Enveloppe une expression pour qu'elle s'exécute seule dans la page, helper compris. */
export function pageExpression(expression: string): string {
  return `(() => { ${PAGE_PRELUDE} return (${expression}); })()`;
}

/** Sérialise une fonction de page avec ses arguments JSON (nombre, chaîne, booléen). */
export function callPage(fn: (...args: never[]) => unknown, ...args: Array<string | number | boolean>): string {
  return pageExpression(`(${fn.toString()}).apply(null, ${JSON.stringify(args)})`);
}

/** Expression prête à évaluer : instantané complet. */
export const SNAPSHOT_EXPRESSION = pageExpression(`(${pageSnapshotFn.toString()})()`);

/** Choisit une option d'un <select> et déclenche les événements attendus par la page. */
export function selectOptionFn(ref: number, value: string): string {
  const el = document.querySelector('[data-nexus-ref="' + String(Math.trunc(ref)) + '"]') as HTMLSelectElement | null;
  if (!(el instanceof HTMLSelectElement)) return 'missing';
  const wanted = String(value == null ? '' : value);
  let matched = false;
  for (let i = 0; i < el.options.length; i += 1) {
    const option = el.options[i];
    if (option.value === wanted || option.text.trim() === wanted) {
      el.selectedIndex = i;
      matched = true;
      break;
    }
  }
  if (!matched) return 'not-found';
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return 'ok';
}

/* -------------------------------------------------------------------------- */
/*  Extraction structurée                                                     */
/* -------------------------------------------------------------------------- */

export type ExtractionKind = 'text' | 'links' | 'tables' | 'forms' | 'headings';

const EXTRACTION_KINDS: readonly ExtractionKind[] = ['text', 'links', 'tables', 'forms', 'headings'];

export function isExtractionKind(value: unknown): value is ExtractionKind {
  return typeof value === 'string' && (EXTRACTION_KINDS as readonly string[]).includes(value);
}

export interface ExtractedLink { text: string; href: string }
export interface ExtractedTable { caption?: string; headers: string[]; rows: string[][]; truncated?: boolean }
export interface ExtractedField { name?: string; type: string; label?: string; placeholder?: string; required?: boolean }
export interface ExtractedForm { action?: string; method?: string; fields: ExtractedField[] }
export interface ExtractedHeading { level: number; text: string }

export interface ExtractionResult {
  url: string;
  title: string;
  kind: ExtractionKind;
  text?: string;
  links?: ExtractedLink[];
  tables?: ExtractedTable[];
  forms?: ExtractedForm[];
  headings?: ExtractedHeading[];
  truncated?: boolean;
  capturedAt: string;
}

/**
 * Extrait une structure de la page (liens, tableaux, formulaires, titres, texte).
 * Aucune valeur de champ n'est lue : on ne capture jamais un mot de passe ou une saisie.
 */
export function extractPageFn(kind: string, limit: number): string {
  const max = Math.max(1, Math.min(200, Math.trunc(Number(limit) || 50)));
  const flat = (el: Element | null): string => {
    if (!el) return '';
    const rendered = (el as HTMLElement).innerText;
    const raw = typeof rendered === 'string' && rendered.trim() ? rendered : el.textContent || '';
    return raw.replace(/\s+/g, ' ').trim();
  };
  const absolute = (href: string): string => {
    try { return new URL(href, location.href).toString(); } catch { return ''; }
  };
  const out: ExtractionResult = {
    url: location.href,
    title: document.title || '',
    kind: kind as ExtractionKind,
    capturedAt: new Date().toISOString(),
  };

  try {
    if (kind === 'links') {
      const seen = new Set<string>();
      const links: ExtractedLink[] = [];
      const nodes = document.querySelectorAll('a[href]');
      for (let i = 0; i < nodes.length && links.length < max; i += 1) {
        const anchor = nodes[i] as HTMLAnchorElement;
        const href = absolute(anchor.getAttribute('href') || '');
        if (!/^https?:/i.test(href) || seen.has(href)) continue;
        seen.add(href);
        const label = flat(anchor) || anchor.getAttribute('aria-label') || anchor.getAttribute('title') || '';
        links.push({ text: label.slice(0, 160), href: href.slice(0, 600) });
      }
      out.links = links;
      out.truncated = links.length >= max;
    } else if (kind === 'tables') {
      const tables: ExtractedTable[] = [];
      const nodes = document.querySelectorAll('table');
      for (let t = 0; t < nodes.length && tables.length < 10; t += 1) {
        const table = nodes[t];
        const caption = flat(table.querySelector('caption')).slice(0, 200);
        const rows: string[][] = [];
        const trs = table.querySelectorAll('tr');
        let headers: string[] = [];
        for (let r = 0; r < trs.length && rows.length < max; r += 1) {
          const cells = trs[r].querySelectorAll('th,td');
          const values: string[] = [];
          for (let c = 0; c < cells.length && values.length < 15; c += 1) values.push(flat(cells[c]).slice(0, 200));
          if (r === 0 && trs[r].querySelectorAll('th').length > 0) { headers = values; continue; }
          if (values.some((v) => v)) rows.push(values);
        }
        tables.push({ ...(caption ? { caption } : {}), headers, rows, ...(rows.length >= max ? { truncated: true } : {}) });
      }
      out.tables = tables;
      out.truncated = tables.length >= 10;
    } else if (kind === 'forms') {
      const describe = (field: Element): ExtractedField => {
        const input = field as HTMLInputElement;
        const wrapper = field.closest('label');
        const labelId = field.getAttribute('aria-labelledby');
        const labelled = labelId ? document.getElementById(labelId) : null;
        const label = flat(wrapper) || flat(labelled) || field.getAttribute('aria-label') || '';
        return {
          ...(input.name ? { name: String(input.name).slice(0, 80) } : {}),
          type: String(input.type || field.tagName.toLowerCase()).slice(0, 30),
          ...(label ? { label: label.slice(0, 120) } : {}),
          ...(input.placeholder ? { placeholder: String(input.placeholder).slice(0, 120) } : {}),
          ...(input.required ? { required: true } : {}),
        };
      };
      const forms: ExtractedForm[] = [];
      const nodes = document.querySelectorAll('form');
      for (let f = 0; f < nodes.length && forms.length < 10; f += 1) {
        const form = nodes[f] as HTMLFormElement;
        const fields = form.querySelectorAll('input:not([type="hidden"]),select,textarea,button[type="submit"]');
        const list: ExtractedField[] = [];
        for (let i = 0; i < fields.length && list.length < 40; i += 1) list.push(describe(fields[i]));
        forms.push({
          ...(form.getAttribute('action') ? { action: absolute(form.getAttribute('action') || '').slice(0, 300) } : {}),
          method: String(form.getAttribute('method') || 'get').toUpperCase().slice(0, 10),
          fields: list,
        });
      }
      if (forms.length === 0) {
        const fields = document.querySelectorAll('input:not([type="hidden"]),select,textarea');
        if (fields.length > 0) {
          const list: ExtractedField[] = [];
          for (let i = 0; i < fields.length && list.length < 40; i += 1) list.push(describe(fields[i]));
          forms.push({ method: 'GET', fields: list });
        }
      }
      out.forms = forms;
    } else if (kind === 'headings') {
      const headings: ExtractedHeading[] = [];
      const nodes = document.querySelectorAll('h1,h2,h3');
      for (let i = 0; i < nodes.length && headings.length < max; i += 1) {
        const text = flat(nodes[i]).slice(0, 200);
        if (text) headings.push({ level: Number(nodes[i].tagName.slice(1)) || 1, text });
      }
      out.headings = headings;
      out.truncated = headings.length >= max;
    } else {
      const body = document.body;
      const rendered = body ? (body as HTMLElement).innerText : '';
      const raw = body && typeof rendered === 'string' && rendered.trim() ? rendered : body ? body.textContent || '' : '';
      const maxChars = Math.min(20000, Math.max(1000, max * 150));
      const text = raw.replace(/\n{3,}/g, '\n\n').trim();
      out.text = text.slice(0, maxChars);
      out.truncated = text.length > maxChars;
    }
    return JSON.stringify(out);
  } catch (err) {
    return JSON.stringify({ error: String(err && (err as Error).message ? (err as Error).message : err).slice(0, 200) });
  }
}

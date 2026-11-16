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
  /** Boîte englobante dans le viewport (px) : sert aux repères dessinés sur la capture. */
  box?: { x: number; y: number; w: number; h: number };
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
      // Jamais la valeur d'un champ protégé (mot de passe, fichier, paiement, code à usage unique),
      // ni comme libellé de repli : le libellé vient alors du nom du champ.
      const inputType = String(el.getAttribute('type') || '').toLowerCase();
      const autocomplete = String(el.getAttribute('autocomplete') || '').toLowerCase();
      const identity = `${el.getAttribute('name') || ''} ${el.getAttribute('id') || ''}`.toLowerCase();
      const protectedField = inputType === 'password'
        || inputType === 'file'
        || autocomplete.indexOf('cc-') === 0
        || autocomplete === 'one-time-code'
        || /cvv|cvc|iban|bic|otp|2fa|code de securite/.test(identity);
      const rawValue = protectedField ? '' : ((el as HTMLInputElement).value || '');
      const name = clean(
        el.getAttribute('aria-label') ||
          el.getAttribute('placeholder') ||
          textOf(el) ||
          el.getAttribute('title') ||
          rawValue ||
          el.getAttribute('name') ||
          el.getAttribute('alt') ||
          '',
      );
      const item: BrowserElement = { ref, tag, role, name };
      const rect = el.getBoundingClientRect();
      if (rect && Number.isFinite(rect.width) && Number.isFinite(rect.height) && rect.width > 0 && rect.height > 0) {
        item.box = { x: Math.round(rect.left), y: Math.round(rect.top), w: Math.round(rect.width), h: Math.round(rect.height) };
      }
      if (el instanceof HTMLAnchorElement && el.href) item.href = el.href.slice(0, 400);
      if (el instanceof HTMLInputElement) {
        item.type = el.type;
        if (el.type === 'checkbox' || el.type === 'radio') item.checked = el.checked;
        if (el.value && !protectedField) item.value = el.value.slice(0, 100);
      }
      if (el instanceof HTMLTextAreaElement && el.value && !protectedField) item.value = el.value.slice(0, 100);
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
    // Séquences de références partagées avec les scripts de formulaire (jamais de collision).
    (window as unknown as { __nexusRefSeq?: number }).__nexusRefSeq = ref;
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

/* -------------------------------------------------------------------------- */
/*  Formulaires : description, remplissage et détection d'envoi               */
/* -------------------------------------------------------------------------- */

/**
 * Décrit les formulaires visibles : champs (référence, libellé, type, obligatoire, déjà rempli),
 * options des listes et contrôles d'envoi. Ne lit JAMAIS la valeur d'un champ : seulement sa
 * longueur et l'état coché. Les champs sensibles sont signalés, pas exploités.
 */
export function surveyFormsFn(): string {
  const MAX_FORMS = 10;
  const MAX_FIELDS = 40;
  const MAX_SUBMITS = 6;
  const book = window as unknown as { __nexusRefSeq?: number };
  let seq = Number(book.__nexusRefSeq) || 0;

  const visible = (el: Element): boolean => {
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return false;
    let node: Element | null = el;
    for (let depth = 0; node && depth < 8; depth += 1) {
      if ((node as HTMLElement).hidden) return false;
      const style = window.getComputedStyle(node);
      if (style && (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse')) return false;
      node = node.parentElement;
    }
    return true;
  };
  const flat = (el: Element | null): string => {
    if (!el) return '';
    const rendered = (el as HTMLElement).innerText;
    const raw = typeof rendered === 'string' && rendered.trim() ? rendered : el.textContent || '';
    return raw.replace(/\s+/g, ' ').trim();
  };
  const ensureRef = (el: Element): number => {
    const existing = el.getAttribute('data-nexus-ref');
    if (existing && Number(existing) > 0) return Number(existing);
    seq += 1;
    el.setAttribute('data-nexus-ref', String(seq));
    return seq;
  };
  const labelOf = (el: Element): string => {
    const wrapper = el.closest('label');
    const labelledBy = el.getAttribute('aria-labelledby');
    const explicit = labelledBy ? document.getElementById(labelledBy) : null;
    const forId = el.getAttribute('id');
    const explicitFor = forId ? document.querySelector('label[for="' + forId.replace(/"/g, '') + '"]') : null;
    return (flat(wrapper) || flat(explicit) || flat(explicitFor) || el.getAttribute('aria-label') || '').slice(0, 120);
  };
  const sensitiveOf = (el: Element, label: string): 'password' | 'payment' | 'file' | '' => {
    const type = String(el.getAttribute('type') || '').toLowerCase();
    if (type === 'password') return 'password';
    if (type === 'file') return 'file';
    const autocomplete = String(el.getAttribute('autocomplete') || '').toLowerCase();
    if (autocomplete.indexOf('cc-') === 0 || autocomplete === 'one-time-code') return 'payment';
    const name = `${el.getAttribute('name') || ''} ${el.getAttribute('id') || ''} ${label}`.toLowerCase();
    if (/cvv|cvc|card|credit|iban|bic|sepa|expir|otp|2fa|code de securite|mot de passe|password/.test(name)) return 'payment';
    return '';
  };
  const kindOf = (el: Element): string => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'textarea') return 'textarea';
    if (tag === 'select') return 'select';
    const type = String(el.getAttribute('type') || 'text').toLowerCase();
    if (type === 'checkbox' || type === 'radio') return type;
    if (type === 'password' || type === 'file') return type;
    if (['email', 'tel', 'url', 'number', 'date', 'search'].indexOf(type) >= 0) return type;
    return 'text';
  };
  const describeField = (el: Element): Record<string, unknown> => {
    const input = el as HTMLInputElement;
    const label = labelOf(el);
    const kind = kindOf(el);
    const sensitive = sensitiveOf(el, label);
    const out: Record<string, unknown> = {
      ref: ensureRef(el),
      kind,
      type: String(el.getAttribute('type') || el.tagName.toLowerCase()).slice(0, 20),
      label,
      required: input.required === true || el.getAttribute('aria-required') === 'true',
      filled: kind === 'checkbox' || kind === 'radio' ? input.checked === true : String(input.value || '').length > 0,
    };
    if (el.getAttribute('name')) out.name = String(el.getAttribute('name')).slice(0, 80);
    if (el.getAttribute('id')) out.id = String(el.getAttribute('id')).slice(0, 80);
    if (el.getAttribute('placeholder')) out.placeholder = String(el.getAttribute('placeholder')).slice(0, 120);
    if (el.getAttribute('autocomplete')) out.autocomplete = String(el.getAttribute('autocomplete')).slice(0, 40);
    if (String(input.value || '').length > 0) out.valueLength = String(input.value).length;
    if (sensitive) out.sensitive = sensitive;
    if (kind === 'select') {
      const select = el as HTMLSelectElement;
      const options: string[] = [];
      for (let i = 0; i < select.options.length && options.length < 50; i += 1) {
        const option = select.options[i];
        const text = (option.text || '').trim();
        if (text) options.push(text.slice(0, 60));
      }
      out.options = options;
    }
    return out;
  };
  const submitLabel = (el: Element): string => {
    const value = el.getAttribute('value');
    return (flat(el) || el.getAttribute('aria-label') || (value && value !== 'Submit' ? value : '') || '').slice(0, 120);
  };
  const isRisky = (label: string): boolean => /envoyer|envoyez|valider|soumettre|submit|send|payer|paiement|commander|acheter|reserver|réserver|confirmer|confirm|pay|buy|order|checkout|inscrire|postuler/i.test(label);
  const isStep = (label: string): boolean => /suivant|suivante|continuer|continue|next|etape|étape/i.test(label);

  const forms: Array<Record<string, unknown>> = [];
  const formNodes = document.querySelectorAll('form');
  for (let i = 0; i < formNodes.length && forms.length < MAX_FORMS; i += 1) {
    const form = formNodes[i] as HTMLFormElement;
    const fields: Array<Record<string, unknown>> = [];
    const nodes = form.querySelectorAll('input,select,textarea');
    for (let n = 0; n < nodes.length && fields.length < MAX_FIELDS; n += 1) {
      const el = nodes[n];
      const type = String(el.getAttribute('type') || '').toLowerCase();
      if (type === 'hidden' || type === 'submit' || type === 'button' || type === 'reset' || type === 'image') continue;
      if (!visible(el)) continue;
      fields.push(describeField(el));
    }
    const submits: Array<Record<string, unknown>> = [];
    const controls = form.querySelectorAll('button, [role="button"], input[type="submit"], input[type="image"]');
    for (let c = 0; c < controls.length && submits.length < MAX_SUBMITS; c += 1) {
      const el = controls[c];
      if (!visible(el)) continue;
      const type = String(el.getAttribute('type') || '').toLowerCase();
      if (el.tagName.toLowerCase() === 'button' && type && type !== 'submit') continue;
      const label = submitLabel(el);
      submits.push({ ref: ensureRef(el), label, risky: isRisky(label), step: isStep(label) });
    }
    if (fields.length === 0 && submits.length === 0) continue;
    forms.push({
      index: forms.length,
      ...(form.getAttribute('name') ? { name: String(form.getAttribute('name')).slice(0, 80) } : {}),
      ...(form.getAttribute('action') ? { action: String(form.getAttribute('action')).slice(0, 300) } : {}),
      method: String(form.getAttribute('method') || 'get').toUpperCase().slice(0, 10),
      fields,
      submit: submits,
      hasFileInput: fields.some((field) => field.sensitive === 'file' || field.kind === 'file'),
    });
  }

  // Champs hors formulaire (interfaces SPA) : regroupés dans un formulaire implicite.
  const orphans: Array<Record<string, unknown>> = [];
  const allFields = document.querySelectorAll('input,select,textarea');
  for (let n = 0; n < allFields.length && orphans.length < MAX_FIELDS; n += 1) {
    const el = allFields[n];
    if (el.closest('form')) continue;
    const type = String(el.getAttribute('type') || '').toLowerCase();
    if (type === 'hidden' || type === 'submit' || type === 'button' || type === 'reset' || type === 'image') continue;
    if (!visible(el)) continue;
    orphans.push(describeField(el));
  }
  if (orphans.length > 0) {
    const submits: Array<Record<string, unknown>> = [];
    const buttons = document.querySelectorAll('button, [role="button"], input[type="submit"]');
    for (let b = 0; b < buttons.length && submits.length < MAX_SUBMITS; b += 1) {
      const el = buttons[b];
      if (el.closest('form') || !visible(el)) continue;
      const label = submitLabel(el);
      if (!isRisky(label) && !isStep(label)) continue;
      submits.push({ ref: ensureRef(el), label, risky: isRisky(label), step: isStep(label) });
    }
    forms.push({ index: forms.length, orphan: true, method: 'GET', fields: orphans, submit: submits, hasFileInput: orphans.some((field) => field.sensitive === 'file') });
  }

  book.__nexusRefSeq = seq;
  return JSON.stringify({ url: location.href, title: document.title || '', forms, capturedAt: new Date().toISOString() });
}

/**
 * Analyse d'un contrôle d'envoi. Fonction sérialisée dans la page : elle ne doit dépendre
 * d'aucune variable du serveur, uniquement du DOM.
 */
export function submitElementInfo(el: Element | null): Record<string, unknown> {
  if (!el) return { submit: false };
  const tag = el.tagName.toLowerCase();
  const type = String(el.getAttribute('type') || '').toLowerCase();
  const form = el.closest('form');
  const renderedLabel = (el as HTMLElement).innerText || el.textContent || el.getAttribute('aria-label') || el.getAttribute('value') || '';
  const labelText = String(renderedLabel).replace(/\s+/g, ' ').trim().slice(0, 120);
  const isSubmitControl = (tag === 'button' && (type === '' || type === 'submit')) || (tag === 'input' && (type === 'submit' || type === 'image'));
  const risky = /envoyer|envoyez|valider|soumettre|submit|send|payer|paiement|commander|acheter|reserver|réserver|confirmer|confirm|pay|buy|order|checkout|inscrire|postuler/i.test(labelText);
  const step = /suivant|suivante|continuer|continue|next|etape|étape/i.test(labelText);
  const formIndex = form ? Array.prototype.indexOf.call(document.querySelectorAll('form'), form) : -1;
  // Hors formulaire (SPA) : seul un libellé explicitement engageant est considéré comme un envoi.
  const submit = form ? isSubmitControl : risky;
  return {
    submit,
    label: labelText || (form ? 'contrôle du formulaire' : 'élément de la page'),
    formIndex,
    ...(form && form.getAttribute('action') ? { formAction: String(form.getAttribute('action')).slice(0, 300) } : {}),
    risky,
    step,
  };
}

/** Expression : contrôle référencé → analyse d'envoi. */
export function submitTargetExpression(ref: number): string {
  return pageExpression(
    `(() => { const analyze = (${submitElementInfo.toString()}); return JSON.stringify(analyze(document.querySelector('[data-nexus-ref="${Math.trunc(ref)}"]'))); })()`,
  );
}

/** Expression : clic aux coordonnées → analyse d'envoi de l'élément réellement touché. */
export function submitAtPointExpression(x: number, y: number): string {
  return pageExpression(
    `(() => { const analyze = (${submitElementInfo.toString()}); const hit = document.elementFromPoint(${Math.trunc(x)}, ${Math.trunc(y)});` +
    ` const el = hit ? hit.closest('button, input, a, [role="button"]') || hit : null; return JSON.stringify(analyze(el)); })()`,
  );
}

/** Expression : Entrée clavier dans un champ (ou dans le champ actif si ref = 0). */
export function enterSubmitExpression(ref: number): string {
  return pageExpression(
    `(() => {
      const active = ${Math.trunc(ref) ? `document.querySelector('[data-nexus-ref="${Math.trunc(ref)}"]')` : 'document.activeElement'};
      if (!active) return JSON.stringify({ submit: false });
      const tag = active.tagName.toLowerCase();
      if (tag === 'textarea' || active.isContentEditable) return JSON.stringify({ submit: false, label: 'saisie multiligne' });
      const form = active.closest('form');
      if (!form) return JSON.stringify({ submit: false, label: 'hors formulaire' });
      const formIndex = Array.prototype.indexOf.call(document.querySelectorAll('form'), form);
      const name = String(active.getAttribute('placeholder') || active.getAttribute('aria-label') || active.getAttribute('name') || 'le champ actif').slice(0, 80);
      return JSON.stringify({ submit: true, label: 'Entrée dans « ' + name + ' »', formIndex, formAction: String(form.getAttribute('action') || ''), risky: false, step: false, viaEnter: true });
    })()`,
  );
}

/** Expression : un champ est-il protégé (mot de passe, paiement, fichier) ? */
export function fieldContextExpression(ref: number): string {
  return pageExpression(
    `(() => {
      const el = document.querySelector('[data-nexus-ref="${Math.trunc(ref)}"]');
      if (!el) return JSON.stringify({ found: false });
      const labelEl = el.closest('label');
      const label = ((labelEl && labelEl.innerText) || el.getAttribute('aria-label') || '').toString().trim().slice(0, 120);
      const type = String(el.getAttribute('type') || '').toLowerCase();
      const autocomplete = String(el.getAttribute('autocomplete') || '').toLowerCase();
      const name = (String(el.getAttribute('name') || '') + ' ' + String(el.getAttribute('id') || '') + ' ' + label).toLowerCase();
      let sensitive = '';
      if (type === 'password') sensitive = 'password';
      else if (type === 'file') sensitive = 'file';
      else if (autocomplete.indexOf('cc-') === 0 || /cvv|cvc|card|credit|iban|bic|sepa|expir|otp|2fa|mot de passe|password/.test(name)) sensitive = 'payment';
      return JSON.stringify({ found: true, sensitive, label: label, type: type, tag: el.tagName.toLowerCase() });
    })()`,
  );
}

/** Expression : centre cliquable d'une case à cocher, ou état déjà conforme. */
export function setCheckedExpression(ref: number, desired: boolean): string {
  return pageExpression(
    `(() => {
      const el = document.querySelector('[data-nexus-ref="${Math.trunc(ref)}"]');
      if (!el) return 'missing';
      if (typeof el.checked !== 'boolean') return 'not-checkable';
      if (el.checked === ${desired ? 'true' : 'false'}) return 'unchanged';
      try { el.scrollIntoView({ block: 'center', inline: 'center' }); } catch (e) { /* déjà visible */ }
      const rect = el.getBoundingClientRect();
      if (!rect || rect.width < 1 || rect.height < 1) return 'missing';
      return JSON.stringify({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    })()`,
  );
}

/** Expression : description complète des formulaires de la page. */
export const SURVEY_FORMS_EXPRESSION = pageExpression(`(${surveyFormsFn.toString()})()`);

/** Expression : applique une valeur à un champ texte (setter natif + événements). */
export function setTextValueExpression(ref: number, value: string): string {
  return pageExpression(
    `(() => {
      const el = document.querySelector('[data-nexus-ref="${Math.trunc(ref)}"]');
      if (!el) return 'missing';
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
        if (descriptor && descriptor.set) descriptor.set.call(el, ${JSON.stringify(String(value))});
        else el.value = ${JSON.stringify(String(value))};
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return 'ok';
      }
      if (el.isContentEditable) {
        el.textContent = ${JSON.stringify(String(value))};
        el.dispatchEvent(new Event('input', { bubbles: true }));
        return 'ok';
      }
      return 'not-editable';
    })()`,
  );
}

/** Expression : état coché réel d'un contrôle ('' si introuvable). */
export function checkedStateExpression(ref: number): string {
  return pageExpression(
    `(() => {
      const el = document.querySelector('[data-nexus-ref="${Math.trunc(ref)}"]');
      if (!el) return 'missing';
      if (typeof el.checked !== 'boolean') return 'not-checkable';
      return el.checked ? 'true' : 'false';
    })()`,
  );
}

/** Expression : bouton radio du même groupe dont le libellé correspond → centre cliquable. */
export function radioChoiceExpression(ref: number, label: string): string {
  return pageExpression(
    `(() => {
      const el = document.querySelector('[data-nexus-ref="${Math.trunc(ref)}"]');
      if (!el) return 'missing';
      const wanted = ${JSON.stringify(String(label))}.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().trim();
      const group = el.getAttribute('name');
      const candidates = Array.prototype.slice.call(group ? document.querySelectorAll('input[type="radio"][name="' + String(group).replace(/"/g, '') + '"]') : [el]);
      const labelOf = (node) => {
        const own = node.closest('label');
        const ownText = own ? (own.innerText || own.textContent || '') : '';
        const text = ownText || node.getAttribute('aria-label') || '';
        return String(text).normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().trim();
      };
      let chosen = null;
      for (let i = 0; i < candidates.length && !chosen; i += 1) {
        const text = labelOf(candidates[i]);
        if (text && (text === wanted || text.indexOf(wanted) >= 0 || wanted.indexOf(text) >= 0)) chosen = candidates[i];
      }
      if (!chosen) return 'not-found';
      try { chosen.scrollIntoView({ block: 'center', inline: 'center' }); } catch (e) { /* déjà visible */ }
      const rect = chosen.getBoundingClientRect();
      if (!rect || rect.width < 1 || rect.height < 1) return 'not-visible';
      return JSON.stringify({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    })()`,
  );
}

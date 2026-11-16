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

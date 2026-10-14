import { findToolByShortcutKey } from './toolsCatalog';

/** Garde-fous partagés, y compris événements provenant d'un Shadow DOM. */
export function shouldIgnoreToolKey(event: KeyboardEvent): boolean {
  return event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229
    || Boolean(event.getModifierState?.('AltGraph'));
}

export function keyboardTarget(event: KeyboardEvent): Element | null {
  const target = event.composedPath?.()[0] ?? event.target;
  if (target && typeof (target as Element).closest === 'function') return target as Element;
  // Les événements synthétiques peuvent cibler window/document.
  return typeof document === 'undefined' ? null : document.activeElement;
}

export function isEditableTarget(target: Element | null): boolean {
  if (!target) return false;
  if (target.closest('input, textarea, select, [role="textbox"], [role="searchbox"], [role="combobox"]')) return true;
  const editable = target.closest('[contenteditable]');
  return Boolean(editable && editable.getAttribute('contenteditable') !== 'false');
}

/** Respecter Entrée/Espace/flèches sur les boutons, liens, favoris et sélecteurs. */
export function isInteractiveTarget(target: Element | null): boolean {
  return isEditableTarget(target) || Boolean(target?.closest('button, a[href], [role="button"], [role="slider"], [role="menuitem"]'));
}

export function hasToolKeyModifier(event: KeyboardEvent): boolean {
  return event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
}

export type GlobalToolShortcut =
  | { kind: 'palette' | 'hub' | 'radial' | 'theme' }
  | { kind: 'tool'; toolId: string };

export function resolveGlobalToolShortcut(event: KeyboardEvent): GlobalToolShortcut | undefined {
  if (shouldIgnoreToolKey(event) || isEditableTarget(keyboardTarget(event))) return;
  const key = event.key.toLowerCase(); // Disposition logique FR ; pas de repli physique KeyX.
  if (!event.altKey && !event.shiftKey && event.ctrlKey !== event.metaKey && key === 'k') return { kind: 'palette' };
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (key === 'o') return { kind: 'hub' };
  if (key === 'r') return { kind: 'radial' };
  if (key === 't') return { kind: 'theme' };
  const tool = findToolByShortcutKey(event.key);
  if (tool) return { kind: 'tool', toolId: tool.id };
}

/** Flèches/Entrée autorisées dans la recherche de la surface, pas ailleurs. */
export function canNavigateToolResults(event: KeyboardEvent, searchInput: Element | null): boolean {
  const target = keyboardTarget(event);
  return !shouldIgnoreToolKey(event) && !hasToolKeyModifier(event)
    && (target === searchInput || !isInteractiveTarget(target));
}

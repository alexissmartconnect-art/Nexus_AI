/**
 * Aperçus HTML générés (iframe srcdoc) : bac à sable SANS « allow-same-origin ».
 *
 * Avec allow-scripts + allow-same-origin, le code d'un aperçu s'exécute avec l'origine de l'application :
 * il peut lire localStorage, les jetons Firebase, appeler /api/* avec la session de l'utilisateur ou même retirer
 * son propre attribut sandbox. Sans allow-same-origin, l'aperçu a une origine opaque : tout cela est impossible.
 * La communication avec l'application passe uniquement par postMessage (l'émetteur est contrôlé par
 * `isMessageFromFrame`).
 */

/** Aperçu de bloc de code dans le chat. */
export const PREVIEW_SANDBOX_CHAT = 'allow-scripts allow-modals';
/** Aperçus des studios web (formulaires et fenêtres contextuelles autorisés). */
export const PREVIEW_SANDBOX_STUDIO = 'allow-scripts allow-forms allow-modals allow-popups';

const FORBIDDEN_TOKENS = ['allow-same-origin', 'allow-top-navigation', 'allow-top-navigation-by-user-activation', 'allow-popups-to-escape-sandbox'];

/** Vrai si la valeur de l'attribut sandbox ne redonne aucun accès à l'origine ou à la page parente. */
export function isIsolatedSandbox(value: string): boolean {
  const tokens = value.split(/\s+/).filter(Boolean);
  return tokens.length > 0 && !tokens.some((t) => FORBIDDEN_TOKENS.includes(t));
}

/**
 * Sans allow-same-origin, window.localStorage / sessionStorage lèvent une SecurityError : les sites générés qui s'en
 * servent (panier, thème, état) planteraient. Ce script, à placer le plus tôt possible, les remplace par un stockage
 * en mémoire propre à l'aperçu (rien n'est partagé avec l'application).
 */
export const PREVIEW_STORAGE_SHIM = `<script data-nexus-storage-shim="true">
(function () {
  function memoryStorage() {
    var data = {};
    return {
      get length() { return Object.keys(data).length; },
      key: function (i) { var k = Object.keys(data)[i]; return k === undefined ? null : k; },
      getItem: function (k) { k = String(k); return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
      setItem: function (k, v) { data[String(k)] = String(v); },
      removeItem: function (k) { delete data[String(k)]; },
      clear: function () { data = {}; }
    };
  }
  ['localStorage', 'sessionStorage'].forEach(function (name) {
    var usable = true;
    try { var s = window[name]; s.getItem('__t'); } catch (e) { usable = false; }
    if (usable) return;
    try { Object.defineProperty(window, name, { value: memoryStorage(), configurable: true }); } catch (e) {}
  });
})();
</script>`;

/** Insère le shim au tout début du <head> (ou du document). Idempotent. */
export function withPreviewStorageShim(html: string): string {
  if (!html || html.includes('data-nexus-storage-shim')) return html;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => `${m}${PREVIEW_STORAGE_SHIM}`);
  if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, (m) => `${m}${PREVIEW_STORAGE_SHIM}`);
  return `${PREVIEW_STORAGE_SHIM}${html}`;
}

/** Les messages d'un aperçu sandbox ont l'origine « null » : seul l'objet window émetteur prouve leur provenance. */
export function isMessageFromFrame(event: { source?: unknown }, frame: { contentWindow?: unknown } | null | undefined): boolean {
  return !!frame && !!frame.contentWindow && event.source === frame.contentWindow;
}

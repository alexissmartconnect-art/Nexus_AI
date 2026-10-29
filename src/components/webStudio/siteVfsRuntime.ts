/**
 * Runtime « système de fichiers virtuel » exécuté DANS l'iframe d'aperçu (sandbox SANS allow-same-origin).
 *
 * Protocole (postMessage, vérifié des deux côtés) :
 *   iframe -> parent : { type:'NX_VFS_READY', session }
 *   parent -> iframe : { type:'NX_VFS_INIT', session, html, pagePath, webRoot, paths, blobs, css }
 *   iframe -> parent : { type:'NX_VFS_LOADED', session } | { type:'NX_VFS_ERROR', session, message }
 *   iframe -> parent : { type:'STUDIO_NAVIGATE_PAGE', targetPage } (clic sur un lien interne)
 *
 * Les Blob sont reçus par postMessage puis recréés ici avec URL.createObjectURL : une blob: créée par le parent
 * n'est pas chargeable depuis ce document (origine opaque). Un shim redirige ensuite fetch/XHR et les setters
 * src/href/poster/srcset vers ces blob: pour que le code du site (Next.js, GSAP, lecteurs vidéo…) fonctionne.
 */

const RUNTIME_SOURCE = String.raw`
(function () {
  var SESSION = __SESSION__;
  var parentWin = window.parent;
  function post(m) { try { m.session = SESSION; parentWin.postMessage(m, '*'); } catch (e) {} }
  function onInit(e) {
    var d = e.data;
    if (e.source !== parentWin || !d || d.type !== 'NX_VFS_INIT' || d.session !== SESSION) return;
    window.removeEventListener('message', onInit);
    try { boot(d); } catch (err) { post({ type: 'NX_VFS_ERROR', message: String(err && err.message || err) }); }
  }
  window.addEventListener('message', onInit);
  post({ type: 'NX_VFS_READY' });

  function boot(d) {
    var TOKEN_RE = /nxvfs:\/([^"'\s)<>,;#?\\]*)/g;
    var webRoot = d.webRoot || '';
    var pagePath = d.pagePath || '';
    var pageDir = pagePath.lastIndexOf('/') === -1 ? '' : pagePath.slice(0, pagePath.lastIndexOf('/') + 1);
    var canonical = {}; // chemin minuscule -> chemin canonique
    var i;
    for (i = 0; i < d.paths.length; i++) canonical[d.paths[i].toLowerCase()] = d.paths[i];
    var urls = {};
    var cssBusy = {};
    var blobs = d.blobs || {};
    var css = d.css || {};
    Object.keys(blobs).forEach(function (p) { urls[p] = URL.createObjectURL(blobs[p]); });

    function dec(s) { try { return decodeURIComponent(s); } catch (e) { return s; } }
    function urlFor(p) {
      if (urls[p]) return urls[p];
      if (css[p] !== undefined && !cssBusy[p]) {
        cssBusy[p] = true;
        var text = sub(css[p]);
        urls[p] = URL.createObjectURL(new Blob([text], { type: 'text/css' }));
        return urls[p];
      }
      return null;
    }
    function sub(str) {
      return str.replace(TOKEN_RE, function (m, enc) {
        var p = enc.split('/').map(dec).join('/');
        return urlFor(p) || m;
      });
    }
    // Résolution runtime (miroir de SiteIndex.resolve)
    function norm(path) {
      var out = [], parts = path.split('/');
      for (var k = 0; k < parts.length; k++) {
        var s = parts[k];
        if (s === '' || s === '.') continue;
        if (s === '..') { if (!out.length) return null; out.pop(); continue; }
        out.push(s);
      }
      return out.join('/');
    }
    function find(p) { return canonical[p.toLowerCase()]; }
    function resolveFile(raw, fromDir) {
      if (typeof raw !== 'string') return null;
      var u = raw.trim();
      if (!u || /^(#|data:|blob:|javascript:|mailto:|tel:|about:)/i.test(u)) return null;
      var baseOrigin = '';
      try { baseOrigin = new URL(document.baseURI).origin; } catch (e) {}
      if (baseOrigin && baseOrigin !== 'null' && u.indexOf(baseOrigin + '/') === 0) u = u.slice(baseOrigin.length);
      if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(u)) return null;
      u = dec(u.split('#')[0].split('?')[0]);
      var absolute = u.charAt(0) === '/';
      var bases = absolute ? [webRoot, webRoot + 'public/', ''] : [fromDir]; // public/ est servi à la racine (Vite)
      for (var b = 0; b < bases.length; b++) {
        var joined = norm(absolute ? bases[b] + u.slice(1) : bases[b] + u);
        if (joined === null) continue;
        var slash = u === '' || u.slice(-1) === '/';
        var last = joined.split('/').pop() || '';
        var cands = slash ? [joined ? joined + '/index.html' : 'index.html']
          : (/\.[a-z0-9]{1,8}$/i.test(last) ? [joined] : [joined, joined + '.html', joined + '/index.html']);
        for (var c = 0; c < cands.length; c++) { var hit = find(cands[c]); if (hit) return hit; }
      }
      return null;
    }
    function hashOf(u) { var h = typeof u === 'string' ? u.indexOf('#') : -1; return h === -1 ? '' : u.slice(h); }
    function mapUrl(u) {
      if (typeof u !== 'string') return u;
      var hit = resolveFile(u, pageDir);
      if (!hit) return u;
      var b = urlFor(hit);
      return b ? b + hashOf(u) : u;
    }
    function mapSrcset(v) {
      return String(v).split(/,\s+|,(?=\S+\s+\d)/).map(function (part) {
        var m = part.trim().match(/^(\S+)(\s+.*)?$/);
        return m ? mapUrl(m[1]) + (m[2] || '') : part;
      }).join(', ');
    }

    // ---- Shim dynamique ----
    var ATTR_TAGS = /^(IMG|SOURCE|VIDEO|AUDIO|SCRIPT|LINK|IFRAME|TRACK|EMBED|INPUT|IMAGE|USE|OBJECT)$/;
    var origSetAttr = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
      try {
        var n = String(name).toLowerCase();
        if (ATTR_TAGS.test(String(this.tagName).toUpperCase())) {
          if (n === 'src' || n === 'href' || n === 'poster' || n === 'data') value = mapUrl(String(value));
          else if (n === 'srcset') value = mapSrcset(value);
        }
      } catch (e) {}
      return origSetAttr.call(this, name, value);
    };
    function patchSetter(proto, prop, mapper) {
      if (!proto) return;
      var desc = Object.getOwnPropertyDescriptor(proto, prop);
      if (!desc || !desc.set) return;
      Object.defineProperty(proto, prop, {
        configurable: true, enumerable: desc.enumerable, get: desc.get,
        set: function (v) { desc.set.call(this, typeof v === 'string' ? mapper(v) : v); }
      });
    }
    [['HTMLImageElement','src'],['HTMLImageElement','srcset'],['HTMLScriptElement','src'],['HTMLMediaElement','src'],
     ['HTMLSourceElement','src'],['HTMLSourceElement','srcset'],['HTMLLinkElement','href'],['HTMLIFrameElement','src'],
     ['HTMLVideoElement','poster'],['HTMLTrackElement','src'],['HTMLEmbedElement','src'],['HTMLInputElement','src']
    ].forEach(function (pair) { patchSetter(window[pair[0]] && window[pair[0]].prototype, pair[1], pair[1] === 'srcset' ? mapSrcset : mapUrl); });

    // Dans un iframe sandbox sans origine, location.origin vaut "null" et location.href "about:srcdoc" :
    // new URL(src, location.origin) lèverait « Invalid base URL ». On se rabat sur l'URL de base du document.
    try {
      var NativeURL = window.URL;
      var PatchedURL = function (u, b) {
        if (typeof b === 'string' && (b === 'null' || b.indexOf('about:') === 0)) b = document.baseURI;
        else if (b && typeof b === 'object' && typeof b.href === 'string' && b.href.indexOf('about:') === 0) b = document.baseURI;
        return b === undefined ? new NativeURL(u) : new NativeURL(u, b);
      };
      PatchedURL.prototype = NativeURL.prototype;
      PatchedURL.createObjectURL = NativeURL.createObjectURL.bind(NativeURL);
      PatchedURL.revokeObjectURL = NativeURL.revokeObjectURL.bind(NativeURL);
      if (NativeURL.canParse) PatchedURL.canParse = NativeURL.canParse.bind(NativeURL);
      window.URL = PatchedURL;
    } catch (e) {}
    if (window.fetch) {
      var origFetch = window.fetch;
      // Une ressource locale absente de l'archive (ex. /api/*.php) ne doit jamais atteindre le serveur du studio.
      var isLocalMiss = function (original, mapped) {
        if (typeof original !== 'string' || mapped !== original) return false;
        if (/^(blob:|data:)/i.test(original)) return false;
        var o = original;
        try { var bo = new URL(document.baseURI).origin; if (bo && o.indexOf(bo + '/') === 0) o = o.slice(bo.length); } catch (e) {}
        return !/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(o);
      };
      window.fetch = function (input, init) {
        var original = typeof input === 'string' ? input : input instanceof URL ? input.href : null;
        if (original !== null) {
          input = mapUrl(original);
          if (isLocalMiss(original, input)) {
            return Promise.resolve(new Response('Fichier absent de l\'archive importée', { status: 404, statusText: 'Not Found' }));
          }
        }
        return origFetch.call(this, input, init);
      };
    }
    if (window.XMLHttpRequest) {
      var origOpen = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function (method, url) {
        var args = Array.prototype.slice.call(arguments);
        if (typeof url === 'string') args[1] = mapUrl(url);
        return origOpen.apply(this, args);
      };
    }
    var OrigAudio = window.Audio;
    if (OrigAudio) {
      window.Audio = function (src) { var a = document.createElement('audio'); if (src !== undefined) a.src = src; return a; };
      window.Audio.prototype = OrigAudio.prototype;
    }
    ['pushState', 'replaceState'].forEach(function (k) {
      var orig = history[k];
      history[k] = function () { try { return orig.apply(history, arguments); } catch (e) {} };
    });

    // ---- Document ----
    var html = sub(d.html);
    document.open();
    document.write(html);
    document.close();

    // ---- Navigation interne (capture : avant les routeurs du site) ----
    window.addEventListener('click', function (ev) {
      if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
      var el = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
      if (!el || el.hasAttribute('download')) return;
      var t = el.getAttribute('target');
      if (t && t !== '_self') return;
      var href = el.getAttribute('href') || '';
      if (!href || /^(javascript:|mailto:|tel:)/i.test(href)) return;
      var hash = hashOf(href);
      if (href.charAt(0) === '#') return; // gérée par la télémétrie (ancre locale)
      var hit = resolveFile(href, pageDir);
      if (!hit) return; // externe : laissé à la télémétrie du studio
      ev.preventDefault(); ev.stopImmediatePropagation();
      if (/\.html?$/i.test(hit)) {
        if (hit === pagePath) {
          var anchor = hash && document.getElementById(decodeURIComponent(hash.slice(1)));
          if (anchor && anchor.scrollIntoView) anchor.scrollIntoView({ behavior: 'smooth' }); else window.scrollTo({ top: 0, behavior: 'smooth' });
        } else post({ type: 'STUDIO_NAVIGATE_PAGE', targetPage: hit });
      }
    }, true);
    window.addEventListener('load', function () { post({ type: 'NX_VFS_LOADED' }); });
    if (document.readyState === 'complete') post({ type: 'NX_VFS_LOADED' });
  }
})();
`;

/** Document minimal servi en srcDoc : il n'attend que NX_VFS_INIT du parent. */
export function buildVfsBootstrapSrcdoc(session: string): string {
  const script = RUNTIME_SOURCE.replace('__SESSION__', () => JSON.stringify(session)).replace(/<\/script/gi, '<\\/script');
  return (
    '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>html,body{margin:0;height:100%;background:#090b14;color:#9aa3b2;font:13px system-ui,sans-serif}</style>' +
    '</head><body><script>' +
    script +
    '</script></body></html>'
  );
}

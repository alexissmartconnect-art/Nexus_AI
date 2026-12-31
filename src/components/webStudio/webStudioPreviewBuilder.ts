import { validateWebSources } from '../../lib/webSourceValidation';
import { WebProjectFile } from './webStudioTypes';
import { normalizeProjectPath } from './webStudioParser';
import { EXPORT_ONLY_DIR_RE, LIBRARIES, libraryForSpecifier, previewScriptsFor } from '../../lib/appBuilder/registry';

/** Globale UMD de chaque import CDN (dérivée du registre unique). */
const CDN_GLOBALS: Record<string, string> = Object.fromEntries(
  LIBRARIES.filter((l) => l.preview === 'cdn' && l.global).flatMap((l) =>
    l.specifiers.map((s) => [s, s === 'date-fns/locale' ? `${l.global}.locale` : (l.global as string)]),
  ),
);

/**
 * Moteur d'aperçu HONNÊTE du Web Studio.
 *
 * Principe : l'iframe srcdoc rend TOUJOURS les vrais fichiers du projet :
 *  - Projets HTML/CSS/JS  -> bundle CSS/JS injecté, références locales neutralisées ;
 *  - Projets React/TSX   -> mini-bundler navigateur (Babel standalone + registre de
 *    modules) qui exécute réellement App/main et les composants générés ;
 *  - Aucun composant "démo" n'est jamais substitué au contenu de l'utilisateur
 *    (charte Zero-Mock : pas de faux succès, pas de contenu simulé).
 */

type ModuleFile = { path: string; content: string };

const MODULE_EXT_RE = /\.(tsx|jsx|ts|js|mjs)$/i;
const NON_MODULE_RE =
  /(^|\/)(vite\.config|tailwind\.config|postcss\.config|babel\.config|next\.config|jest\.config|playwright\.config|webpack\.config|rollup\.config|eslint\.config|tsconfig)[^/]*\.(ts|js|mjs|cjs|json)$/i;
const TYPE_DECL_RE = /\.d\.ts$/i;
const TEST_FILE_RE = /\.(test|spec)\.(ts|js|tsx|jsx)$/i;

function isPreviewModule(path: string): boolean {
  return (
    MODULE_EXT_RE.test(path) &&
    !NON_MODULE_RE.test(path) &&
    !TYPE_DECL_RE.test(path) &&
    !TEST_FILE_RE.test(path) &&
    !/(^|\/)(tests?|__tests__|__mocks__|node_modules)\//i.test(path) &&
    !EXPORT_ONLY_DIR_RE.test(path)
  );
}

function toBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  if (typeof btoa !== 'undefined') return btoa(bin);
  const Buf = (globalThis as any).Buffer;
  return Buf ? Buf.from(bytes).toString('base64') : '';
}

/** Supprime les références locales <link>/<script src> qui échoueraient dans un srcdoc. */
export function stripLocalAssetRefs(html: string, filePaths: Set<string>): string {
  let out = html.replace(/<link\b[^>]*>/gi, (tag) => {
    const href = (tag.match(/\bhref=["']([^"']+)["']/i) || [])[1] || '';
    if (!href) return tag;
    if (/^(https?:)?\/\//i.test(href) || href.startsWith('data:') || href.startsWith('#')) return tag;
    const clean = normalizeProjectPath(href.split('?')[0].split('#')[0]);
    return filePaths.has(clean) || /\.(css|js)$/i.test(clean) ? '' : tag;
  });
  out = out.replace(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>\s*<\/script>/gi, (tag) => {
    const src = (tag.match(/\bsrc=["']([^"']+)["']/i) || [])[1] || '';
    if (!src) return tag;
    if (/^(https?:)?\/\//i.test(src) || src.startsWith('data:')) return tag;
    const clean = normalizeProjectPath(src.split('?')[0].split('#')[0]);
    return filePaths.has(clean) || /\.(css|js)$/i.test(clean) ? '' : tag;
  });
  return out;
}

/** Fusionne HTML + CSS + JS du projet en un document autonome (rendu des vrais fichiers). */
export function buildPreviewHtml(files: WebProjectFile[]): string {
  const normalized: ModuleFile[] = files.map((f) => ({ path: normalizeProjectPath(f.path), content: f.content }));
  const filePaths = new Set(normalized.map((f) => f.path));

  const indexFile =
    normalized.find((f) => /(^|\/)index\.html?$/i.test(f.path)) ||
    normalized.find((f) => /\.html?$/i.test(f.path));

  let htmlContent = indexFile
    ? indexFile.content
    : '<!DOCTYPE html><html lang="fr"><body style="font-family:sans-serif;padding:2rem;text-align:center"><h1>Aucun fichier index.html trouvé</h1><p>Le projet ne contient pas de page HTML exploitable.</p></body></html>';

  htmlContent = stripLocalAssetRefs(htmlContent, filePaths);

  const cssBundle = normalized
    .filter((f) => f.path.endsWith('.css'))
    .map((f) => `/* --- ${f.path} --- */\n${rewriteRelativeCssUrls(f.content, f.path)}`)
    .join('\n\n');
  const jsBundle = normalized
    .filter((f) => f.path.endsWith('.js'))
    .map((f) => `/* --- ${f.path} --- */\n${f.content}`)
    .join('\n\n');

  if (cssBundle.trim()) {
    const styleTag = `<style data-injected-css="true">\n${cssBundle}\n</style>`;
    htmlContent = htmlContent.includes('</head>')
      ? htmlContent.replace('</head>', `${styleTag}\n</head>`)
      : `${styleTag}\n${htmlContent}`;
  }
  if (jsBundle.trim()) {
    const scriptTag = `<script data-injected-js="true">\n${jsBundle}\n</script>`;
    htmlContent = htmlContent.includes('</body>')
      ? htmlContent.replace('</body>', `${scriptTag}\n</body>`)
      : `${htmlContent}\n${scriptTag}`;
  }
  return htmlContent;
}

// ---------------------------------------------------------------------------
// Mini-bundler React (rendu des .tsx/.jsx réels dans l'iframe)
// ---------------------------------------------------------------------------

function resolveModulePath(fromPath: string, spec: string, modulePaths: Set<string>): string | null {
  if (!spec.startsWith('.') && !spec.startsWith('/')) return null;
  const fromParts = fromPath.split('/');
  fromParts.pop();
  const specParts = spec.replace(/^\//, '').split('/');
  const stack = spec.startsWith('/') ? [] : [...fromParts];
  for (const part of specParts) {
    if (part === '.' || part === '') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }
  const base = stack.join('/');
  const candidates = [
    base,
    `${base}.tsx`,
    `${base}.ts`,
    `${base}.jsx`,
    `${base}.js`,
    `${base}.mjs`,
    `${base}/index.tsx`,
    `${base}/index.ts`,
    `${base}/index.jsx`,
    `${base}/index.js`,
  ];
  for (const c of candidates) if (modulePaths.has(c)) return c;
  return null;
}

interface ImportBinding {
  defaultName?: string;
  namespaceName?: string;
  named: { imported: string; local: string }[];
  sideEffectOnly: boolean;
  isTypeOnly: boolean;
}

function parseImportClause(clause: string): ImportBinding {
  const binding: ImportBinding = { named: [], sideEffectOnly: false, isTypeOnly: false };
  let c = clause.trim();
  if (!c) {
    binding.sideEffectOnly = true;
    return binding;
  }
  if (/^type\s/.test(c)) {
    binding.isTypeOnly = true;
    return binding;
  }
  // default + named / default + namespace / default only
  const namedMatch = c.match(/\{([\s\S]*?)\}/);
  const nsMatch = c.match(/\*\s*as\s+([A-Za-z0-9_$]+)/);
  const beforeNamed = c.split('{')[0].replace(/,\s*$/, '').trim();
  const beforeNs = c.split(/\*\s*as/)[0].replace(/,\s*$/, '').trim();

  if (namedMatch) {
    for (const part of namedMatch[1].split(',')) {
      const p = part.trim();
      if (!p || p.startsWith('type ')) continue;
      const [imported, local] = p.split(/\s+as\s+/).map((s) => s.trim());
      if (imported) binding.named.push({ imported, local: local || imported });
    }
  }
  if (nsMatch) binding.namespaceName = nsMatch[1];
  const defaultCandidate = namedMatch ? beforeNamed : nsMatch ? beforeNs : c;
  if (defaultCandidate && /^[A-Za-z0-9_$]+$/.test(defaultCandidate) && !/^type$/.test(defaultCandidate)) {
    binding.defaultName = defaultCandidate;
  }
  return binding;
}

function emitImportBindings(
  binding: ImportBinding,
  sourceLabel: string,
  resolved: string | null,
  assetPath: string | null = null
): string[] {
  const lines: string[] = [];
  if (binding.isTypeOnly) return lines;
  const mod = resolved ? `__mods[${JSON.stringify(resolved)}]` : null;

  // Import d'un fichier statique (image, police, média) : Vite renvoie son URL. On renvoie le chemin
  // du fichier dans le projet, relatif à la racine du site (résolu ensuite par le runtime VFS ou le serveur).
  if (!resolved && assetPath) {
    if (binding.defaultName) lines.push(`const ${binding.defaultName} = ${JSON.stringify(assetPath)};`);
    if (binding.namespaceName) lines.push(`const ${binding.namespaceName} = { default: ${JSON.stringify(assetPath)} };`);
    return lines;
  }

  if (resolved && mod) {
    if (binding.defaultName) lines.push(`const ${binding.defaultName} = ${mod}.default;`);
    if (binding.namespaceName) lines.push(`const ${binding.namespaceName} = ${mod};`);
    for (const { imported, local } of binding.named) {
      lines.push(`const ${local} = ${mod}.${imported};`);
    }
    return lines;
  }

  // Shims des dépendances externes (mêmes API que les librairies réelles)
  const spec = sourceLabel;
  const names: string[] = [];
  if (binding.defaultName) names.push(binding.defaultName);
  if (binding.namespaceName) names.push(`*${binding.namespaceName}`);
  for (const { imported, local } of binding.named) names.push(imported === local ? imported : `${imported}=>${local}`);

  const bind = (expr: string, local: string) => lines.push(`const ${local} = ${expr};`);

  if (spec === 'react') {
    if (binding.defaultName) bind('window.React', binding.defaultName);
    if (binding.namespaceName) bind('window.React', binding.namespaceName);
    for (const { imported, local } of binding.named) bind(`window.React.${imported}`, local);
  } else if (spec === 'react-dom' || spec === 'react-dom/client') {
    if (binding.defaultName) bind('window.ReactDOM', binding.defaultName);
    if (binding.namespaceName) bind('window.ReactDOM', binding.namespaceName);
    for (const { imported, local } of binding.named) {
      if (imported === 'createRoot') {
        lines.push(`const ${local} = (el) => ({ render: (node) => window.ReactDOM.createRoot(el).render(node) });`);
      } else {
        bind(`window.ReactDOM.${imported}`, local);
      }
    }
    if (!binding.defaultName && !binding.namespaceName && binding.named.length === 0) {
      lines.push('/* react-dom importé pour ses effets de bord */');
    }
  } else if (spec === 'lucide-react') {
    if (binding.defaultName) bind('__lucideAll', binding.defaultName);
    for (const { imported, local } of binding.named) bind(`__icon(${JSON.stringify(imported)})`, local);
    if (binding.namespaceName) bind('__lucideAll', binding.namespaceName);
  } else if (spec === 'motion/react' || spec === 'framer-motion' || spec === 'motion') {
    for (const { imported, local } of binding.named) {
      if (imported === 'motion' || imported === 'm') bind('__motionShim', local);
      else if (imported === 'AnimatePresence' || imported === 'LazyMotion' || imported === 'MotionConfig') bind('__animatePresenceShim', local);
      else bind(`__motionHook(${JSON.stringify(imported)})`, local);
    }
    if (binding.defaultName) bind('__motionShim', binding.defaultName);
    if (binding.namespaceName) bind('__motionShim', binding.namespaceName);
  } else if (spec === 'gsap' || spec.startsWith('gsap/')) {
    if (binding.defaultName) bind('__gsapShim', binding.defaultName);
    if (binding.namespaceName) bind('__gsapShim', binding.namespaceName);
    for (const { imported, local } of binding.named) {
      if (imported === 'gsap') bind('__gsapShim', local);
      else bind(`(__gsapShim[${JSON.stringify(imported)}] || __gsapShim)`, local);
    }
  } else if (spec === 'lenis' || spec === '@studio-freight/lenis' || spec === 'lenis/react') {
    if (binding.defaultName) bind('__LenisShim', binding.defaultName);
    if (binding.namespaceName) bind('({ default: __LenisShim, Lenis: __LenisShim, ReactLenis: __animatePresenceShim })', binding.namespaceName);
    for (const { imported, local } of binding.named) {
      if (imported === 'ReactLenis') bind('__animatePresenceShim', local);
      else if (imported === 'useLenis') bind('(function(){ return null; })', local);
      else bind('__LenisShim', local);
    }
  } else if (spec === 'zustand' || spec === 'zustand/vanilla') {
    // Implémentation complète embarquée (même API que zustand 5 : create, createStore, useStore).
    if (binding.defaultName) bind('__zustand.create', binding.defaultName);
    if (binding.namespaceName) bind('__zustand', binding.namespaceName);
    for (const { imported, local } of binding.named) bind(`__libMember("zustand", __zustand, ${JSON.stringify(imported)})`, local);
  } else if (libraryForSpecifier(spec)?.preview === 'cdn') {
    // Bibliothèque UMD officielle chargée par la coque d'aperçu (voir registre appBuilder).
    const lib = `__lib(${JSON.stringify(spec)})`;
    const isRouter = spec === 'react-router-dom' || spec === 'react-router';
    if (binding.defaultName) bind(`(${lib}.default || ${lib})`, binding.defaultName);
    if (binding.namespaceName) bind(lib, binding.namespaceName);
    for (const { imported, local } of binding.named) {
      // Un srcdoc ne peut pas modifier son adresse : les routeurs navigateur fonctionnent en mémoire dans l'aperçu.
      const member = isRouter && (imported === 'BrowserRouter' || imported === 'HashRouter') ? 'MemoryRouter' : imported;
      bind(`__libMember(${JSON.stringify(spec)}, ${lib}, ${JSON.stringify(member)})`, local);
    }
  } else if (spec === 'canvas-confetti') {
    if (binding.defaultName) bind('(window.confetti || function(){})', binding.defaultName);
    if (binding.namespaceName) bind('({ default: window.confetti || function(){} })', binding.namespaceName);
    for (const { imported, local } of binding.named) bind(`(window.confetti || function(){})`, local);
  } else {
    // Dépendance externe non shimable : placeholder explicite + warning console.
    if (binding.defaultName) bind(`__missingExport(${JSON.stringify(spec)}, "default")`, binding.defaultName);
    if (binding.namespaceName) bind(`__missingExport(${JSON.stringify(spec)}, "*")`, binding.namespaceName);
    for (const { imported, local } of binding.named) {
      bind(`__missingExport(${JSON.stringify(spec)}, ${JSON.stringify(imported)})`, local);
    }
    if (binding.sideEffectOnly) {
      lines.push(`console.warn('[Aperçu] Import non disponible dans l\'aperçu : ${spec.replace(/'/g, '')}');`);
    }
  }
  return lines;
}

const STATIC_ASSET_RE = /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp|woff2?|ttf|otf|eot|mp4|webm|ogg|mp3|wav|m4a|pdf|txt)$/i;

/** Chemin projet d'un import d'asset (`./assets/logo.png`, `/logo.svg`), ou null si ce n'en est pas un. */
export function resolveAssetImport(fromPath: string, spec: string, rootDir = ''): string | null {
  const clean = spec.split('?')[0];
  if (!STATIC_ASSET_RE.test(clean) || !(clean.startsWith('.') || clean.startsWith('/'))) return null;
  // URL publique servie depuis la racine du site (comme Vite) : public/ est servi à la racine.
  const toUrl = (projectPath: string) => {
    let rel = rootDir && projectPath.startsWith(rootDir) ? projectPath.slice(rootDir.length) : projectPath;
    rel = rel.replace(/^public\//, '');
    return '/' + rel;
  };
  if (clean.startsWith('/')) return '/' + clean.replace(/^\/+/, '');
  const stack = fromPath.split('/');
  stack.pop();
  for (const part of clean.split('/')) {
    if (part === '.' || part === '') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }
  return toUrl(stack.join('/'));
}

function rewriteModule(code: string, modulePath: string, modulePaths: Set<string>, rootDir = ''): { code: string; deps: string[] } {
  const deps: string[] = [];

  // 1. Imports
  let body = code.replace(
    /import\s+([\s\S]*?)\s+from\s*['"]([^'"]+)['"];?[^\S\n]*(?:\n|$)/g,
    (_full, clause: string, spec: string) => {
      const resolved = resolveModulePath(modulePath, spec, modulePaths);
      if (resolved && !deps.includes(resolved)) deps.push(resolved);
      const binding = parseImportClause(clause);
      const lines = emitImportBindings(binding, spec, resolved, resolved ? null : resolveAssetImport(modulePath, spec, rootDir));
      return lines.length ? lines.join('\n') + '\n' : '';
    }
  );
  // Imports sans `from` (effets de bord) : import './index.css';
  body = body.replace(/import\s*['"]([^'"]+)['"];?[^\S\n]*(?:\n|$)/g, (_full, spec: string) => {
    const resolved = resolveModulePath(modulePath, spec, modulePaths);
    if (resolved && !deps.includes(resolved)) deps.push(resolved);
    return '';
  });

  const exportNames: string[] = [];
  let defaultAssign: string | null = null;

  // 2. `export default function/class` (nommés ou anonymes)
  body = body.replace(
    /export\s+default\s+(async\s+function\*?|function\*?|class)(\s+[A-Za-z0-9_$]+)?/g,
    (_f, decl: string, name?: string) => {
      const cleanName = (name || '').trim();
      if (cleanName) {
        defaultAssign = cleanName;
        return `${decl}${name}`;
      }
      defaultAssign = '__default_export';
      if (decl === 'class') return 'class __default_export';
      if (decl.startsWith('async function')) return `async function${decl.includes('*') ? '*' : ''} __default_export`;
      return `function${decl.includes('*') ? '*' : ''} __default_export`;
    }
  );

  // 3. `export default <expression>;` (identifiant, arrow, appel, JSX) :
  //    on ne garde que le préfixe -> `const __default_export = <expression>` (multi-lignes OK).
  body = body.replace(/export\s+default\s+/g, () => {
    if (defaultAssign === null) defaultAssign = '__default_export';
    return 'const __default_export = ';
  });

  // 4. `export function/class/enum NAME`
  body = body.replace(/export\s+(async\s+)?function(\*?)\s+([A-Za-z0-9_$]+)/g, (_f, a: string, s: string, name: string) => {
    exportNames.push(name);
    return `${a || ''}function${s} ${name}`;
  });
  body = body.replace(/export\s+(abstract\s+)?class\s+([A-Za-z0-9_$]+)/g, (_f, abs: string, name: string) => {
    exportNames.push(name);
    return `${abs || ''}class ${name}`;
  });
  body = body.replace(/export\s+(const\s+)?enum\s+([A-Za-z0-9_$]+)/g, (_f, c: string, name: string) => {
    exportNames.push(name);
    return `${c || ''}enum ${name}`;
  });

  // 5. `export const/let/var NAME (: TypeAnnotation)? =`
  body = body.replace(
    /export\s+(const|let|var)\s+([A-Za-z0-9_$]+)(\s*:\s*[^=;\n]+)?\s*=/g,
    (_f, kw: string, name: string, typeAnn?: string) => {
      exportNames.push(name);
      return `${kw} ${name}${typeAnn || ''} =`;
    }
  );

  // 6. `export type { ... }` (éliminé) + `export { A, type T, B as C }` et `export { A } from './x'`
  body = body.replace(/export\s+type\s*\{[\s\S]*?\}(?:\s*from\s*['"][^'"]+['"])?;?[^\S\n]*(?:\n|$)/g, '');
  body = body.replace(/export\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"];?[^\S\n]*(?:\n|$)/g, (_f, list: string, spec: string) => {
    const resolved = resolveModulePath(modulePath, spec, modulePaths);
    if (resolved && !deps.includes(resolved)) deps.push(resolved);
    const lines: string[] = [];
    for (const part of list.split(',')) {
      const p = part.trim();
      if (!p || /^type\s+/.test(p)) continue;
      const [imported, local] = p.split(/\s+as\s+/).map((s) => s.trim());
      const expName = local || imported;
      if (resolved) {
        lines.push(`__exports[${JSON.stringify(expName)}] = __mods[${JSON.stringify(resolved)}].${imported};`);
      } else {
        lines.push(`__exports[${JSON.stringify(expName)}] = __missingExport(${JSON.stringify(spec)}, ${JSON.stringify(imported)});`);
      }
    }
    return lines.length ? lines.join('\n') + '\n' : '';
  });
  body = body.replace(/export\s*\{([\s\S]*?)\};?[^\S\n]*(?:\n|$)/g, (_f, list: string) => {
    const lines: string[] = [];
    for (const part of list.split(',')) {
      const p = part.trim();
      if (!p || /^type\s+/.test(p)) continue;
      const [local, exported] = p.split(/\s+as\s+/).map((s) => s.trim());
      lines.push(`__exports[${JSON.stringify(exported || local)}] = ${local};`);
    }
    return lines.length ? lines.join('\n') + '\n' : '';
  });

  // 7. `export * from './x';`
  body = body.replace(/export\s*\*\s*from\s*['"]([^'"]+)['"];?[^\S\n]*(?:\n|$)/g, (_f, spec: string) => {
    const resolved = resolveModulePath(modulePath, spec, modulePaths);
    if (resolved && !deps.includes(resolved)) deps.push(resolved);
    return resolved ? `Object.assign(__exports, __mods[${JSON.stringify(resolved)}]);\n` : '';
  });

  // 8. `export interface / export type / export declare` -> simple déclaration (Babel typescript l'élimine)
  body = body.replace(/export\s+(declare\s+)?(interface|type)\s+/g, '$1$2 ');
  body = body.replace(/export\s+declare\s+/g, 'declare ');

  // Registrations de fin
  const tailLines: string[] = [];
  if (defaultAssign) tailLines.push(`__exports.default = ${defaultAssign};`);
  for (const n of exportNames) tailLines.push(`__exports.${n} = ${n};`);

  return { code: body + '\n' + tailLines.join('\n') + '\n', deps };
}

function buildModuleRegistry(modules: ModuleFile[], entryPath: string, rootDir = ''): string {
  const moduleMap = new Map(modules.map((m) => [m.path, m]));
  const modulePaths = new Set(moduleMap.keys());

  // Ordre DFS (les dépendances avant les dépendants)
  const ordered: string[] = [];
  const visited = new Set<string>();
  const visit = (p: string) => {
    if (visited.has(p)) return;
    visited.add(p);
    const mod = moduleMap.get(p);
    if (!mod) return;
    const { deps } = rewriteModule(mod.content, p, modulePaths, rootDir);
    for (const d of deps) visit(d);
    ordered.push(p);
  };
  // Calculer l'ordre via un premier passage de parse (détection des deps)
  // puis un second pour émettre le code final dans le bon ordre.
  visit(entryPath);
  for (const p of modulePaths) visit(p);

  const chunks: string[] = [];
  for (const p of ordered) {
    const mod = moduleMap.get(p)!;
    const { code } = rewriteModule(mod.content, p, modulePaths, rootDir);
    chunks.push(`__mods[${JSON.stringify(p)}] = (() => {\n  const __exports = {};\n${code}\n  return __exports;\n})();`);
  }
  return chunks.join('\n\n');
}

function pickEntryPath(modules: ModuleFile[]): { entry: string; selfBoot: boolean } | null {
  const paths = modules.map((m) => m.path);
  const selfBootCandidates = [
    'src/main.tsx',
    'src/main.jsx',
    'src/main.ts',
    'src/main.js',
    'main.tsx',
    'main.jsx',
    'src/index.tsx',
    'src/index.jsx',
  ];
  for (const c of selfBootCandidates) {
    if (paths.includes(c)) return { entry: c, selfBoot: true };
  }
  const appCandidates = [
    'src/App.tsx',
    'src/App.jsx',
    'src/App.ts',
    'src/App.js',
    'App.tsx',
    'App.jsx',
    'App.ts',
    'App.js',
  ];
  for (const c of appCandidates) {
    if (paths.includes(c)) return { entry: c, selfBoot: false };
  }
  // Premier module avec export default
  for (const m of modules) {
    if (isPreviewModule(m.path) && /export\s+default\s+/.test(m.content)) {
      return { entry: m.path, selfBoot: false };
    }
  }
  return null;
}

const RUNTIME_PRELUDE = `
var __mods = {};
function __mdef(m) { return m && m.default !== undefined ? m.default : m; }
function __icon(name) {
  return function LucideIcon(props) {
    props = props || {};
    var icons = (window.lucide && window.lucide.icons) || {};
    var node = icons[name] || (window.lucide && window.lucide[name]);
    if (node && node.iconNode) node = node.iconNode;
    if (!node || !Array.isArray(node)) {
      return React.createElement('span', { className: props.className, 'aria-hidden': 'true', style: { display: 'inline-block', width: props.size || 24, height: props.size || 24 } });
    }
    var children = node.map(function (entry, i) {
      return React.createElement(entry[0], Object.assign({}, entry[1], { key: i }));
    });
    return React.createElement('svg', {
      xmlns: 'http://www.w3.org/2000/svg', width: props.size || 24, height: props.size || 24,
      viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2,
      strokeLinecap: 'round', strokeLinejoin: 'round', className: props.className
    }, children);
  };
}
var __lucideAll = new Proxy({}, { get: function (_t, name) { return __icon(String(name)); } });
var __motionShim = new Proxy({}, {
  get: function (_t, tag) {
    var C = React.forwardRef(function (props, ref) {
      props = props || {};
      console.warn('[Aperçu limité] motion : rendu statique uniquement. Aucune vidéo MP4 générée.');
      var rest = {};
      for (var k in props) {
        if (['initial', 'animate', 'exit', 'transition', 'whileHover', 'whileTap', 'whileInView', 'whileFocus', 'whileDrag', 'viewport', 'variants', 'layout', 'layoutId', 'drag', 'dragConstraints', 'dragElastic', 'dragMomentum', 'onAnimationComplete', 'onDrag', 'onDragStart', 'onDragEnd'].indexOf(k) === -1) rest[k] = props[k];
      }
      rest.ref = ref;
      return React.createElement(String(tag), rest);
    });
    C.displayName = 'motion.' + String(tag);
    return C;
  }
});
function __animatePresenceShim(props) { return React.createElement(React.Fragment, null, props && props.children); }
function __makeMotionValue(init) {
  var v = init !== undefined ? init : 0;
  return {
    get: function () { return v; },
    getVelocity: function () { return 0; },
    set: function (nv) { v = nv; },
    on: function () { return function () {}; },
    onChange: function () { return function () {}; },
    clearListeners: function () {},
    destroy: function () {},
    stop: function () {},
    isAnimating: function () { return false; },
    current: v
  };
}
function __motionHook(name) {
  if (name === 'useScroll' || name === 'useViewportScroll') {
    return function () {
      return {
        scrollX: __makeMotionValue(0),
        scrollY: __makeMotionValue(0),
        scrollXProgress: __makeMotionValue(0),
        scrollYProgress: __makeMotionValue(0)
      };
    };
  }
  if (name === 'useTransform' || name === 'useSpring' || name === 'useVelocity' || name === 'useMotionValue' || name === 'useMotionTemplate') {
    return function (val) { return __makeMotionValue(typeof val === 'number' || typeof val === 'string' ? val : 0); };
  }
  if (name === 'useInView') return function () { return true; };
  if (name === 'useReducedMotion') return function () { return false; };
  if (name === 'useAnimation' || name === 'useAnimationControls') {
    return function () { return { start: function () { return Promise.resolve(); }, stop: function () {}, set: function () {}, mount: function () { return function () {}; } }; };
  }
  if (name === 'useDragControls') {
    return function () { return { start: function () {} }; };
  }
  if (name === 'useCycle') {
    return function () {
      var args = Array.prototype.slice.call(arguments);
      return [args[0], function () {}];
    };
  }
  return __stubExport(name);
}
var __gsapTimeline = function () {
  var tl = {
    to: function () { return tl; },
    from: function () { return tl; },
    fromTo: function () { return tl; },
    set: function () { return tl; },
    add: function () { return tl; },
    play: function () { return tl; },
    pause: function () { return tl; },
    reverse: function () { return tl; },
    kill: function () {},
    revert: function () {}
  };
  return tl;
};
var __gsapShim = {
  to: function () { return __gsapTimeline(); },
  from: function () { return __gsapTimeline(); },
  fromTo: function () { return __gsapTimeline(); },
  set: function () { return __gsapTimeline(); },
  timeline: __gsapTimeline,
  registerPlugin: function () {},
  context: function (fn) { if (typeof fn === 'function') { try { fn(); } catch (_e) {} } return { revert: function () {}, add: function () {} }; },
  matchMedia: function () { return { add: function () {}, revert: function () {} }; },
  quickTo: function () { return function () {}; },
  quickSetter: function () { return function () {}; },
  utils: { toArray: function (x) { return Array.isArray(x) ? x : []; }, clamp: function (min, max, v) { return Math.min(max, Math.max(min, v)); } }
};
function __LenisShim() {
  this.raf = function () {};
  this.on = function () { return function () {}; };
  this.off = function () {};
  this.scrollTo = function () {};
  this.start = function () {};
  this.stop = function () {};
  this.destroy = function () {};
}
function __stubExport(name) {
  throw new Error('Animation non prise en charge dans cet aperçu : ' + name);
}
var __zustand = (function () {
  function createStore(init) {
    if (!init) return createStore;
    var state; var initial; var listeners = new Set();
    var setState = function (partial, replace) {
      var next = typeof partial === 'function' ? partial(state) : partial;
      if (!Object.is(next, state)) {
        var prev = state;
        state = (replace != null ? replace : (typeof next !== 'object' || next === null)) ? next : Object.assign({}, state, next);
        listeners.forEach(function (l) { l(state, prev); });
      }
    };
    var getState = function () { return state; };
    var getInitialState = function () { return initial; };
    var subscribe = function (l) { listeners.add(l); return function () { listeners.delete(l); }; };
    var api = { setState: setState, getState: getState, getInitialState: getInitialState, subscribe: subscribe };
    initial = state = init(setState, getState, api);
    return api;
  }
  function useStore(api, selector) {
    var sel = selector || function (s) { return s; };
    return React.useSyncExternalStore(api.subscribe, function () { return sel(api.getState()); }, function () { return sel(api.getInitialState()); });
  }
  function create(init) {
    if (!init) return create;
    var api = typeof init === 'function' ? createStore(init) : init;
    var hook = function (selector) { return useStore(api, selector); };
    Object.assign(hook, api);
    return hook;
  }
  return { create: create, createStore: createStore, useStore: useStore, default: create };
})();
var __LIB_GLOBALS = ${JSON.stringify(CDN_GLOBALS)};
function __lib(spec) {
  var path = __LIB_GLOBALS[spec]; var v = window;
  if (path) path.split('.').forEach(function (k) { v = v && v[k]; });
  if (!path || !v) throw new Error('Bibliothèque « ' + spec + ' » non chargée dans l’aperçu (script indisponible ou connexion coupée).');
  return v;
}
function __libMember(spec, lib, name) {
  if (lib[name] === undefined) console.warn('[Aperçu] « ' + name + ' » est absent de ' + spec + '.');
  return lib[name];
}
function __missingExport(spec, name) { throw new Error('Import non pris en charge dans cet aperçu : ' + spec + ' / ' + name); }
var React = window.React;
var ReactDOM = window.ReactDOM;
`;

export function rewriteRelativeCssUrls(css: string, cssPath: string, rootDir = ''): string {
  const slashIdx = cssPath.lastIndexOf('/');
  const dir = slashIdx >= 0 ? cssPath.slice(0, slashIdx) : '';
  if (!dir) return css;
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (full, quote: string, rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (!trimmed || /^(?:data:|https?:|blob:|#|\/)/i.test(trimmed)) return full;
    const [cleanPart, suffix = ''] = trimmed.split(/(?=[?#])/);
    const stack = dir.split('/').filter(Boolean);
    for (const seg of cleanPart.split('/')) {
      if (!seg || seg === '.') continue;
      if (seg === '..') stack.pop();
      else stack.push(seg);
    }
    let resolved = stack.join('/');
    if (rootDir && resolved.startsWith(rootDir)) resolved = resolved.slice(rootDir.length);
    resolved = resolved.replace(/^public\//, '');
    return `url(${quote}/${resolved}${suffix}${quote})`;
  });
}

function composeShell(opts: {
  projectName: string;
  customCss: string;
  fontLinks: string;
  bundle: string;
  entryPath: string;
  selfBoot: boolean;
  libScripts?: string[];
}): string {
  const b64 = toBase64(opts.bundle);
  const boot = `
(function () {
  var root = document.getElementById('root');
  function showError(title, detail) {
    console.error(title + ': ' + detail);
    if (!root) return;
    root.innerHTML = '<div style="font-family:ui-sans-serif,system-ui,sans-serif;padding:2.5rem;max-width:720px;margin:0 auto">' +
      '<h1 style="font-size:1.25rem;font-weight:700;color:#b91c1c;margin:0 0 .75rem">' + title + '</h1>' +
      '<pre style="white-space:pre-wrap;background:#111827;color:#e5e7eb;padding:1rem;border-radius:.5rem;font-size:.8rem;line-height:1.6">' + detail + '</pre></div>';
  }
  try {
    if (!window.React || !window.ReactDOM) {
      showError('Runtime React indisponible', 'Les scripts CDN React / ReactDOM n\\'ont pas pu être chargés. Vérifiez votre connexion réseau.');
      return;
    }
    if (!window.Babel) { showError('Babel indisponible', 'Le CDN Babel standalone n\\'a pas pu être chargé (connexion requise pour l\\'aperçu React).'); return; }
    var src = new TextDecoder().decode(Uint8Array.from(atob(window.__PREVIEW_B64), function (c) { return c.charCodeAt(0); }));
    var out = Babel.transform(src, {
      presets: [['react', { runtime: 'classic' }], ['typescript', { isTSX: true, allExtensions: true }]],
      filename: 'preview-bundle.tsx'
    }).code;
    (0, eval)(out);
    window.__PREVIEW_BOOTED = true;
    try { window.parent && window.parent.postMessage({ type: 'STUDIO_PREVIEW_BOOTED', ok: true }, '*'); } catch (_e) {}
  } catch (err) {
    showError('Erreur de rendu du projet', (err && (err.message + (err.stack ? '\\n' + err.stack : ''))) || String(err));
    try { window.parent && window.parent.postMessage({ type: 'STUDIO_PREVIEW_BOOTED', ok: false, error: String((err && err.message) || err) }, '*'); } catch (_e) {}
  }
})();`;

  return `<!DOCTYPE html>
<html lang="fr" class="dark">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${opts.projectName.replace(/</g, '&lt;')} — Aperçu React (fichiers réels)</title>
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.3.5"></script>
  ${opts.fontLinks}
  <!-- React 18.3.1 UMD : React 19 ne publie plus de build UMD (verifie sur react@19.3.1). L'export genere du React 19 ; le code genere utilise des hooks compatibles 18/19. -->
  <script src="https://unpkg.com/react@18.3.1/umd/react.production.min.js"></script>
  <script src="https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js"></script>
  <script src="https://unpkg.com/@babel/standalone@7.29.21/babel.min.js"></script>
  <script src="https://unpkg.com/lucide@1.98.0/dist/umd/lucide.js"></script>
  ${(opts.libScripts || []).map((u) => `<script src="${u}" crossorigin="anonymous"></script>`).join('\n  ')}
  <style>body { font-family: 'Plus Jakarta Sans', ui-sans-serif, system-ui, sans-serif; margin: 0; }</style>
  ${opts.customCss.trim() ? `<style type="${/@(tailwind|apply|theme)/.test(opts.customCss) ? 'text/tailwindcss' : 'text/css'}" data-injected-css="true">\n${opts.customCss.replace(/<\/style/gi, '<\\/style')}\n</style>` : ''}
</head>
<body>
  <div id="root"></div>
  <script>window.__PREVIEW_B64 = "${b64}";</script>
  <script>${boot}</script>
</body>
</html>`;
}

/**
 * Projet « source » à compiler (Vite/CRA) : la page HTML charge un module .tsx/.jsx/.ts
 * (ex. <script type="module" src="/src/main.tsx">) que le navigateur ne sait pas exécuter tel quel.
 * Sans bundling, l'aperçu et l'export restent une page vide (#root jamais rempli).
 */
export function isBundlerReactProject(files: WebProjectFile[]): boolean {
  const paths = files.map((f) => normalizeProjectPath(f.path));
  const hasJsxModule = paths.some((p) => /\.(tsx|jsx)$/i.test(p) && isPreviewModule(p));
  if (!hasJsxModule) return false;
  const html = files.find((f) => /(^|\/)index\.html?$/i.test(normalizeProjectPath(f.path)));
  if (html && /<script\b[^>]*\bsrc=["'][^"']+\.(tsx|jsx|ts)(\?[^"']*)?["']/i.test(html.content)) return true;
  const pkg = files.find((f) => normalizeProjectPath(f.path) === 'package.json');
  return !!pkg && /"(vite|react-scripts|@vitejs\/plugin-react)"/.test(pkg.content);
}

/** Aperçu React honnête : exécute les VRAIS fichiers générés (App/main + composants). */
export function buildReactLivePreviewHtml(files: WebProjectFile[], projectName: string = 'React App'): string {
  const normalized: ModuleFile[] = files.map((f) => ({ path: normalizeProjectPath(f.path), content: f.content }));
  const hasReactModule = normalized.some(
    (f) => /\.(tsx|jsx)$/i.test(f.path) || /(^|\/)App\.(tsx|jsx|ts|js)$/i.test(f.path)
  );

  // Projet HTML simple : même moteur que le bac à sable (rendu des vrais fichiers).
  if (!hasReactModule) {
    return buildPreviewHtml(files);
  }

  const modules = normalized.filter((f) => isPreviewModule(f.path));
  const entryInfo = pickEntryPath(modules);
  if (!entryInfo) {
    return composeShell({
      projectName,
      customCss: '',
      fontLinks: '',
      entryPath: '',
      selfBoot: false,
      bundle: `document.getElementById('root').innerHTML = '<div style="padding:2.5rem;font-family:sans-serif"><h1 style="color:#b91c1c">Aucun point d\\'entrée React détecté</h1><p>Le projet ne contient ni src/main.*, ni src/App.*, ni composant avec export default.</p></div>';`,
    });
  }

  try {
    const errors = validateWebSources(files);
    if (errors.length) throw new Error(errors.join(' ; '));
    const indexHtml = normalized.find((f) => /(^|\/)index\.html?$/i.test(f.path));
    const rootDir = indexHtml && indexHtml.path.includes('/') ? indexHtml.path.slice(0, indexHtml.path.lastIndexOf('/') + 1) : '';
    const registry = buildModuleRegistry(modules, entryInfo.entry, rootDir);
    const bootTail = entryInfo.selfBoot
      ? `;(function(){
          try {
            __mods[${JSON.stringify(entryInfo.entry)}];
          } catch (e) {
            console.error(e);
            var rootEl = document.getElementById('root');
            if (rootEl) rootEl.innerHTML = '<pre style="padding:1.5rem;color:#fecaca;background:#1f2937;white-space:pre-wrap;font-size:12px">' + ((e && e.message) || String(e)) + '</pre>';
          }
        })();`
      : `;(function(){
          try {
            var App = __mdef(__mods[${JSON.stringify(entryInfo.entry)}]);
            ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(App));
          } catch (e) {
            console.error(e);
            document.getElementById('root').innerHTML = '<pre style="padding:1.5rem;color:#fecaca;background:#1f2937;white-space:pre-wrap;font-size:12px">' + ((e && e.message) || String(e)) + '</pre>';
          }
        })();`;

    const customCss = normalized
      .filter((f) => f.path.endsWith('.css'))
      .map((f) => `/* --- ${f.path} --- */\n${rewriteRelativeCssUrls(f.content, f.path, rootDir)}`)
      .join('\n\n')
      // Tailwind v4 (`@import "tailwindcss"`) : déjà fourni par le CDN de l'aperçu.
      .replace(/^\s*@import\s+["']tailwindcss["'];?\s*$/gm, '');

    const fontLinks = normalized
      .filter((f) => /\.html?$/i.test(f.path))
      .map((f) => (f.content.match(/<link[^>]+fonts\.(googleapis|gstatic)\.com[^>]*>/gi) || []).join('\n'))
      .join('\n');

    return composeShell({
      projectName,
      customCss,
      fontLinks,
      entryPath: entryInfo.entry,
      selfBoot: entryInfo.selfBoot,
      libScripts: previewScriptsFor(collectExternalImports(modules)),
      bundle: `${RUNTIME_PRELUDE}\n${registry}\n${bootTail}`,
    });
  } catch (err: any) {
    return composeShell({
      projectName,
      customCss: '',
      fontLinks: '',
      entryPath: entryInfo.entry,
      selfBoot: false,
      bundle: `document.getElementById('root').innerHTML = '<div style="padding:2.5rem;font-family:sans-serif"><h1 style="color:#b91c1c">Erreur de préparation de l\\'aperçu</h1><pre style="white-space:pre-wrap">' + ${JSON.stringify(String(err?.message || err))} + '</pre></div>';`,
    });
  }
}

/** Imports externes (hors fichiers du projet) et noms importés, pour charger les bons scripts d'aperçu. */
export function collectExternalImports(modules: { content: string }[]): { spec: string; names: string[] }[] {
  const out: { spec: string; names: string[] }[] = [];
  const re = /import\s+(?!type\s)([\s\S]*?)\s+from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]/g;
  for (const m of modules) {
    let match: RegExpExecArray | null;
    re.lastIndex = 0;
    while ((match = re.exec(m.content)) !== null) {
      const spec = match[2] || match[3];
      if (!spec || spec.startsWith('.') || spec.startsWith('/')) continue;
      const named = (match[1] || '').match(/\{([\s\S]*?)\}/);
      const names = named ? named[1].split(',').map((p) => p.trim().split(/\s+as\s+/)[0].replace(/^type\s+/, '').trim()).filter(Boolean) : [];
      out.push({ spec, names });
    }
  }
  return out;
}

/** Vrai si `pagePath` est la page d'entrée d'un projet Vite/React à compiler (elle doit être rendue par le bundler). */
export function isReactSourceEntryPage(files: WebProjectFile[], pagePath: string | undefined): boolean {
  if (!pagePath || !/\.html?$/i.test(pagePath) || !isBundlerReactProject(files)) return false;
  const page = files.find((f) => f.path === pagePath);
  if (page && /<script\b[^>]*\bsrc=["'][^"']+\.(tsx|jsx|ts)(\?[^"']*)?["']/i.test(page.content)) return true;
  return /^index\.html?$/i.test(normalizeProjectPath(pagePath));
}

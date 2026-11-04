import { WebProjectFile } from '../components/webStudio/webStudioTypes';
import { parseAgentExecutionJson } from './cockpitAgentPrompt';
import { SITE_BUILDER_FLAGS } from './featureFlags';

/**
 * Décode un contenu resté échappé (chaîne JSON non décodée : « \\n », « \\" », ou chaîne JSON-stringifiée entre guillemets).
 * Ne touche pas un contenu qui contient déjà de vrais retours à la ligne.
 */
export function decodeEscapedContent(raw: string): string {
  let s = raw;
  for (let i = 0; i < 2; i++) {
    const t = s.trim();
    if (t.length >= 2 && t.startsWith('"') && t.endsWith('"')) {
      try {
        const v = JSON.parse(t);
        if (typeof v === 'string') { s = v; continue; }
      } catch { /* pas une chaîne JSON valide */ }
    }
    break;
  }
  const escaped = (s.match(/\\n/g) || []).length;
  const real = (s.match(/\n/g) || []).length;
  // Contenu encore échappé : des « \n » littéraux et (presque) aucun vrai retour à la ligne.
  if (escaped > 0 && escaped > real) {
    return s
      .replace(/\\r\\n|\\n|\\r/g, '\n')
      .replace(/\\t/g, '\t')
      .replace(/\\"/g, '"')
      .replace(/\\\//g, '/')
      .replace(/\\\\/g, '\\');
  }
  return s;
}

const AGENT_CONTENT_KEYS = ['content', 'code', 'html', 'css', 'js', 'javascript', 'file_content', 'fileContent', 'body', 'source'];
const AGENT_PATH_KEYS = ['path', 'filePath', 'file_path', 'filename', 'fileName', 'file', 'target'];

function inferPath(content: string): string | null {
  if (/<!doctype html|<html/i.test(content)) return 'index.html';
  if (/^[\s\S]*\{[\s\S]*:[\s\S]*;[\s\S]*\}/.test(content) && !/<[a-z]/i.test(content) && !/function|const |=>/.test(content)) return 'style.css';
  if (/function|const |let |document\.|=>/.test(content) && !/<[a-z]/i.test(content)) return 'script.js';
  return null;
}

/**
 * Créateur de site « agent » (plan d'action JSON) : lit les fichiers dans params des étapes.
 * JSON.parse décode déjà les « \\n » ; decodeEscapedContent rattrape les contenus double-échappés.
 */
export function extractWebFilesFromAgentPlan(text: string): Map<string, string> | null {
  const task = parseAgentExecutionJson(text);
  if (!task) return null;
  const files = new Map<string, string>();
  for (const step of task.steps) {
    const params = (step && step.params) || {};
    for (const key of AGENT_CONTENT_KEYS) {
      const v = params[key];
      if (typeof v !== 'string' || !v.trim()) continue;
      const content = decodeEscapedContent(v).trim();
      const rawPath = AGENT_PATH_KEYS.map((k) => params[k]).find((p) => typeof p === 'string' && p.trim()) as string | undefined;
      const path = rawPath
        ? rawPath.trim().replace(/\\/g, '/').replace(/^~?\/?\.cockpit\//, '').replace(/^.*\/\.cockpit\//, '').replace(/^\.?\//, '')
        : key === 'css' ? 'style.css' : key === 'js' || key === 'javascript' ? 'script.js' : key === 'html' ? 'index.html' : inferPath(content);
      if (path && /\.(html?|css|m?jsx?|tsx?|json|svg|md)$/i.test(path)) files.set(path, content);
      break;
    }
  }
  return files;
}

/**
 * Nettoie le contenu d'un bloc de code extrait
 */
function cleanContent(code: string): string {
  return code
    .replace(/^\s*=== FILE:\s*[^\n\r]+?\s*===\s*/i, '')
    .replace(/\s*=== END FILE(?::\s*[^\n\r]+?)?\s*===\s*$/i, '')
    .replace(/^\s*<!--\s*FILE:\s*[^\n\r]+?\s*-->\s*/i, '')
    .replace(/^\s*\/\*\s*FILE:\s*[^\n\r]+?\s*\*\/\s*/i, '')
    .trim();
}

/**
 * Extrait une arborescence de fichiers web (HTML, CSS, JS) depuis n'importe quelle réponse d'IA
 */
export function extractWebFilesFromMessage(text: string): WebProjectFile[] {
  if (!text || typeof text !== 'string') return [];

  // Chemin unique : une réponse « Plan d'Action Agent » (JSON) passe uniquement par le créateur agent.
  // L'ancien scan texte lisait le HTML brut à l'intérieur des chaînes JSON (« \\n » affichés en clair).
  const agentFiles = extractWebFilesFromAgentPlan(text);
  if (agentFiles && !SITE_BUILDER_FLAGS.legacyScanAgentJson) {
    return finalizeFiles(agentFiles);
  }

  const filesMap = new Map<string, string>();

  // 1. Délimiteur formel Laptek Studio : === FILE: path === ... === END FILE ===
  const formalRegex = /=== FILE:\s*([^\n\r]+?)\s*===([\s\S]*?)(?=(?:=== FILE:|$|=== END FILE|=== SUMMARY))/gi;
  let formalMatch;
  while ((formalMatch = formalRegex.exec(text)) !== null) {
    const filePath = formalMatch[1].trim().replace(/^['"`\s]+|['"`\s]+$/g, '');
    const content = cleanContent(formalMatch[2]);
    if (filePath && content) {
      filesMap.set(filePath, content);
    }
  }

  // 2. Blocs Markdown : ```html index.html ou ```html ...
  if (filesMap.size === 0) {
    const mdRegex = /```([a-zA-Z0-9_\-]+)?(?:\s*[:=]\s*|\s+filename=|\s+)?([a-zA-Z0-9_\-./]+\.[a-zA-Z0-9]+)?\n([\s\S]*?)```/gi;
    let mdMatch;
    while ((mdMatch = mdRegex.exec(text)) !== null) {
      const lang = (mdMatch[1] || '').toLowerCase().trim();
      if (lang === 'json' && !SITE_BUILDER_FLAGS.legacyScanAgentJson) continue;
      let pathHint = (mdMatch[2] || '').trim().replace(/^['"`\s]+|['"`\s]+$/g, '');
      let content = cleanContent(mdMatch[3]);

      if (!pathHint) {
        // Tentative de détection par commentaire en tête de bloc
        const commentMatch = content.match(/^(?:<!--|\/\*|\/\/)\s*(?:FILE:\s*)?([a-zA-Z0-9_\-./]+\.[a-zA-Z0-9]+)\s*(?:-->|\*\/)?/i);
        if (commentMatch && commentMatch[1]) {
          pathHint = commentMatch[1].trim();
        }
      }

      if (!pathHint) {
        if (lang === 'html' || content.includes('<!DOCTYPE') || content.includes('<html')) {
          pathHint = 'index.html';
        } else if (lang === 'css' || content.includes('@tailwind') || content.includes('@apply') || (content.includes('{') && content.includes('margin:'))) {
          pathHint = 'style.css';
        } else if (['javascript', 'js', 'ts'].includes(lang) || content.includes('document.addEventListener') || content.includes('function ') || content.includes('const ')) {
          pathHint = 'script.js';
        }
      }

      if (pathHint && content) {
        filesMap.set(pathHint, content);
      }
    }
  }

  // 3. Fallback brut : HTML pur non entouré de markdown
  if (!filesMap.has('index.html') && (text.includes('<!DOCTYPE html>') || text.includes('<html'))) {
    const startIdx = text.indexOf('<!DOCTYPE html>') !== -1 ? text.indexOf('<!DOCTYPE html>') : text.indexOf('<html');
    const endIdx = text.lastIndexOf('</html>');
    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
      const rawHtml = decodeEscapedContent(text.substring(startIdx, endIdx + 7).trim());
      filesMap.set('index.html', rawHtml);
    }
  }

  return finalizeFiles(filesMap);
}

function finalizeFiles(filesMap: Map<string, string>): WebProjectFile[] {
  // Injection systématique de Tailwind CDN si absent dans index.html pour rendu parfait
  if (filesMap.has('index.html')) {
    let indexContent = filesMap.get('index.html')!;
    if (
      !indexContent.toLowerCase().includes('cdn.tailwindcss.com') &&
      !indexContent.toLowerCase().includes('tailwindcss.com')
    ) {
      if (indexContent.includes('<head>')) {
        indexContent = indexContent.replace(
          '<head>',
          '<head>\n  <script src="https://cdn.tailwindcss.com"></script>'
        );
      } else if (indexContent.includes('<html>')) {
        indexContent = indexContent.replace(
          '<html>',
          '<html>\n<head>\n  <script src="https://cdn.tailwindcss.com"></script>\n</head>'
        );
      }
      filesMap.set('index.html', indexContent);
    }
  }

  const results: WebProjectFile[] = [];
  for (const [path, content] of filesMap.entries()) {
    results.push({
      path,
      content,
      size: new Blob([content]).size,
      isModified: true,
    });
  }

  return results;
}

/**
 * Détecte si le message de l'utilisateur est une demande de création ou de modification de site web
 */
/**
 * Fusionne intelligemment de nouveaux fichiers extraits avec les fichiers existants du projet
 * Préserve les fichiers inchangés et protège contre l'écrasement par des fichiers vides
 */
export function mergeProjectFiles(
  existingFiles: WebProjectFile[],
  newFiles: WebProjectFile[]
): WebProjectFile[] {
  if (!newFiles || newFiles.length === 0) return existingFiles;
  if (!existingFiles || existingFiles.length === 0) return newFiles.filter((f) => f.content && f.content.trim().length > 0);

  const mergedMap = new Map<string, WebProjectFile>();

  // Conserver tous les fichiers existants valides
  for (const file of existingFiles) {
    if (file.path && file.content && file.content.trim().length > 0) {
      mergedMap.set(file.path, { ...file, isModified: false });
    }
  }

  // Appliquer les mises à jour en ignorant les fichiers vides accidentels
  for (const file of newFiles) {
    if (!file.path) continue;
    const cleanBody = (file.content || '').trim();
    if (cleanBody.length > 0) {
      mergedMap.set(file.path, {
        path: file.path,
        content: file.content,
        size: new Blob([file.content]).size,
        isModified: true,
      });
    }
  }

  return Array.from(mergedMap.values());
}

export function isWebBuildingQuery(query: string): boolean {
  if (!query) return false;
  const q = query.toLowerCase();
  
  // Mots-clés directs de création de site
  const creationTerms = [
    'site web',
    'site internet',
    'landing page',
    'page web',
    'boutique',
    'e-commerce',
    'dashboard',
    'vitrine',
    'portfolio',
    'interface web',
    'application web',
    'web app',
    'fait moi un site',
    'fais moi un site',
    'crée moi un site',
    'cree moi un site',
    'crée un site',
    'cree un site',
    'construis moi',
    'construis un site',
    'créer un site',
    'creer un site',
    'génère un site',
    'genere un site',
    'build a website',
    'create a website',
  ];

  return creationTerms.some((term) => q.includes(term));
}

/**
 * Modèle prêt à l'emploi pour une boutique de vente de bananes de luxe si demandé spécifiquement
 */
export const BANANA_STORE_PROJECT_FILES: WebProjectFile[] = [
  {
    path: 'index.html',
    content: `<!DOCTYPE html>
<html lang="fr" class="scroll-smooth">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Banania Prime — Boutique d'Élite & Bananes d'Origine</title>
  <meta name="description" content="Découvrez nos bananes bio d'exception : Cavendish Grand Cru, Plantain dorée des Caraïbes et chips artisanales.">
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&family=Outfit:wght@600;700;800;900&display=swap" rel="stylesheet">
  <style>
    body { font-family: 'Plus Jakarta Sans', sans-serif; }
    h1, h2, h3, .font-heading { font-family: 'Outfit', sans-serif; }
  </style>
</head>
<body class="bg-[#0b0d14] text-slate-100 min-h-screen selection:bg-amber-400 selection:text-black">

  <!-- Header Sticky & Panier Counter -->
  <header class="sticky top-0 z-50 backdrop-blur-xl bg-[#0b0d14]/85 border-b border-amber-500/20">
    <div class="max-w-7xl mx-auto px-4 sm:px-6 h-18 flex items-center justify-between">
      <div class="flex items-center gap-3">
        <div class="h-10 w-10 rounded-2xl bg-gradient-to-tr from-amber-400 to-yellow-500 flex items-center justify-center text-xl shadow-lg shadow-amber-500/20">
          🍌
        </div>
        <div>
          <span class="font-heading font-black text-xl text-white tracking-tight">BANANIA <span class="text-amber-400">PRIME</span></span>
          <span class="block text-[10px] text-amber-300 font-bold uppercase tracking-wider">Grand Cru & Équitable</span>
        </div>
      </div>

      <nav class="hidden md:flex items-center gap-8 text-sm font-semibold text-zinc-300">
        <a href="#produits" class="hover:text-amber-400 transition-colors">Nos Variétés</a>
        <a href="#engagements" class="hover:text-amber-400 transition-colors">Éco-Responsable</a>
        <a href="#avis" class="hover:text-amber-400 transition-colors">Avis Clients</a>
      </nav>

      <div class="flex items-center gap-3">
        <button onclick="toggleCartModal()" class="relative flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 hover:bg-amber-500/20 transition-all font-bold text-xs cursor-pointer">
          <span>🛒 Panier</span>
          <span id="cartCountBadge" class="h-5 w-5 rounded-full bg-amber-400 text-black text-xs font-black flex items-center justify-center">0</span>
        </button>
      </div>
    </div>
  </header>

  <!-- Hero Section -->
  <section class="relative pt-20 pb-16 px-4 sm:px-6 max-w-6xl mx-auto text-center overflow-hidden">
    <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-400/10 border border-amber-400/30 text-amber-300 text-xs font-bold mb-6">
      <span class="h-2 w-2 rounded-full bg-amber-400 animate-pulse"></span>
      Récolte Fraîche du Jour • 100% Bio & Équitable
    </div>
    <h1 class="text-4xl sm:text-6xl lg:text-7xl font-black text-white tracking-tight leading-tight mb-6">
      La Banane d’Exception, <br>
      <span class="bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 bg-clip-text text-transparent">Directement du Producteur chez Vous</span>
    </h1>
    <p class="text-base sm:text-lg text-zinc-300 max-w-2xl mx-auto mb-10 leading-relaxed">
      Sélectionnées à maturité idéale aux Antilles et en Équateur. Découvrez le goût authentique, sans pesticides ni transport accéléré artificiellement.
    </p>

    <div class="flex flex-wrap items-center justify-center gap-4">
      <a href="#produits" class="px-8 py-3.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-500 text-black font-black text-sm hover:scale-105 active:scale-95 transition-all shadow-xl shadow-amber-500/25">
        Découvrir le Catalogue &rarr;
      </a>
      <button onclick="quickOrderBox()" class="px-6 py-3.5 rounded-xl bg-white/5 border border-white/10 text-white font-bold text-sm hover:bg-white/10 transition-all">
        📦 Commander le Panier Découverte
      </button>
    </div>
  </section>

  <!-- Grille des Produits -->
  <section id="produits" class="py-16 px-4 sm:px-6 max-w-7xl mx-auto">
    <div class="flex flex-col sm:flex-row sm:items-end justify-between mb-10">
      <div>
        <h2 class="text-2xl sm:text-3xl font-black text-white">Nos Meilleures Variétés</h2>
        <p class="text-sm text-zinc-400 mt-1">Livrées sous 24h avec emballage écologique isotherme.</p>
      </div>
      <div class="mt-4 sm:mt-0 flex gap-2">
        <span class="text-xs px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold">Livraison Gratuite dès 25€</span>
      </div>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
      <!-- Produit 1 -->
      <div class="rounded-2xl border border-white/10 bg-[#131624] p-4 flex flex-col justify-between hover:border-amber-400/40 transition-all group">
        <div>
          <div class="relative h-48 rounded-xl bg-amber-950/20 border border-amber-500/10 overflow-hidden mb-4 flex items-center justify-center text-6xl group-hover:scale-105 transition-transform">
            🍌
            <span class="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-amber-400 text-black text-[10px] font-black uppercase">Top Vente</span>
          </div>
          <h3 class="text-base font-bold text-white">Banane Cavendish Bio Grand Cru</h3>
          <p class="text-xs text-zinc-400 mt-1">Chair fondante, sucrée et riche en potassium. Origine Guadeloupe.</p>
        </div>
        <div class="mt-5 pt-3 border-t border-white/5 flex items-center justify-between">
          <div>
            <span class="text-xs text-zinc-400 block">Le kilo</span>
            <span class="text-lg font-black text-amber-300">3,40 €</span>
          </div>
          <button onclick="addToCart('Banane Cavendish Bio', 3.40)" class="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-black text-xs transition-all active:scale-95 cursor-pointer">
            + Ajouter
          </button>
        </div>
      </div>

      <!-- Produit 2 -->
      <div class="rounded-2xl border border-white/10 bg-[#131624] p-4 flex flex-col justify-between hover:border-amber-400/40 transition-all group">
        <div>
          <div class="relative h-48 rounded-xl bg-amber-950/20 border border-amber-500/10 overflow-hidden mb-4 flex items-center justify-center text-6xl group-hover:scale-105 transition-transform">
            🌴
            <span class="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-emerald-500 text-black text-[10px] font-black uppercase">Tradition</span>
          </div>
          <h3 class="text-base font-bold text-white">Banane Plantain Dorée</h3>
          <p class="text-xs text-zinc-400 mt-1">Idéale à frire, rôtir ou mijoter. Texture ferme et saveur gourmande.</p>
        </div>
        <div class="mt-5 pt-3 border-t border-white/5 flex items-center justify-between">
          <div>
            <span class="text-xs text-zinc-400 block">Le kilo</span>
            <span class="text-lg font-black text-amber-300">4,20 €</span>
          </div>
          <button onclick="addToCart('Banane Plantain Dorée', 4.20)" class="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-black text-xs transition-all active:scale-95 cursor-pointer">
            + Ajouter
          </button>
        </div>
      </div>

      <!-- Produit 3 -->
      <div class="rounded-2xl border border-white/10 bg-[#131624] p-4 flex flex-col justify-between hover:border-amber-400/40 transition-all group">
        <div>
          <div class="relative h-48 rounded-xl bg-amber-950/20 border border-amber-500/10 overflow-hidden mb-4 flex items-center justify-center text-6xl group-hover:scale-105 transition-transform">
            🍯
            <span class="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-purple-500 text-white text-[10px] font-black uppercase">Artisanal</span>
          </div>
          <h3 class="text-base font-bold text-white">Chips de Bananes au Miel & Sel</h3>
          <p class="text-xs text-zinc-400 mt-1">Croustillantes, dorées à l'huile de coco vierge, sans sucre raffiné.</p>
        </div>
        <div class="mt-5 pt-3 border-t border-white/5 flex items-center justify-between">
          <div>
            <span class="text-xs text-zinc-400 block">Sachet 200g</span>
            <span class="text-lg font-black text-amber-300">2,90 €</span>
          </div>
          <button onclick="addToCart('Chips Bananes au Miel', 2.90)" class="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-black text-xs transition-all active:scale-95 cursor-pointer">
            + Ajouter
          </button>
        </div>
      </div>

      <!-- Produit 4 -->
      <div class="rounded-2xl border border-amber-500/30 bg-gradient-to-b from-amber-500/10 to-[#131624] p-4 flex flex-col justify-between hover:border-amber-400 transition-all group">
        <div>
          <div class="relative h-48 rounded-xl bg-amber-400/20 border border-amber-400/20 overflow-hidden mb-4 flex items-center justify-center text-6xl group-hover:scale-105 transition-transform">
            🎁
            <span class="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-amber-400 text-black text-[10px] font-black uppercase">Coffret</span>
          </div>
          <h3 class="text-base font-bold text-white">Panier Découverte Tropical (5kg)</h3>
          <p class="text-xs text-zinc-400 mt-1">Assortiment complet Cavendish, Mini-Bananes Figue et Plantains.</p>
        </div>
        <div class="mt-5 pt-3 border-t border-white/5 flex items-center justify-between">
          <div>
            <span class="text-xs text-zinc-400 block">Panier complet</span>
            <span class="text-lg font-black text-amber-300">18,50 €</span>
          </div>
          <button onclick="addToCart('Panier Découverte Tropical', 18.50)" class="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-black text-xs transition-all active:scale-95 cursor-pointer">
            + Ajouter
          </button>
        </div>
      </div>
    </div>
  </section>

  <!-- Modal Panier / Checkout -->
  <div id="cartModal" class="fixed inset-0 z-50 bg-black/80 backdrop-blur-md hidden items-center justify-center p-4">
    <div class="bg-[#121422] border border-amber-500/30 rounded-3xl max-w-md w-full p-6 shadow-2xl relative">
      <div class="flex items-center justify-between pb-4 border-b border-white/10">
        <h3 class="text-lg font-black text-white flex items-center gap-2">
          <span>🛒 Votre Panier</span>
        </h3>
        <button onclick="toggleCartModal()" class="text-zinc-400 hover:text-white text-lg font-bold">✕</button>
      </div>

      <div id="cartItemsList" class="my-4 space-y-3 max-h-60 overflow-y-auto pr-1">
        <p class="text-sm text-zinc-500 text-center py-6">Votre panier est vide.</p>
      </div>

      <div class="border-t border-white/10 pt-4 space-y-3">
        <div class="flex justify-between text-sm">
          <span class="text-zinc-400">Total TTC</span>
          <span id="cartTotalPrice" class="text-xl font-black text-amber-400">0,00 €</span>
        </div>
        <button onclick="triggerCheckout()" class="w-full py-3 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-500 text-black font-black text-sm hover:scale-[1.02] active:scale-95 transition-all shadow-lg shadow-amber-500/20 cursor-pointer">
          Valider la Commande (Paiement Sécurisé)
        </button>
      </div>
    </div>
  </div>

  <footer class="mt-20 border-t border-white/10 py-10 text-center text-xs text-zinc-500">
    <p>&copy; 2026 Banania Prime S.A.S. • Tous droits réservés • Agriculture Éthique & Éco-responsable.</p>
  </footer>

  <script>
    let cart = [];

    function addToCart(title, price) {
      const existing = cart.find(item => item.title === title);
      if (existing) {
        existing.qty += 1;
      } else {
        cart.push({ title, price, qty: 1 });
      }
      updateCartUI();
      // Show notification toast
      const toast = document.createElement('div');
      toast.className = 'fixed bottom-5 right-5 z-50 bg-amber-400 text-black px-4 py-2.5 rounded-xl font-bold text-xs shadow-2xl animate-bounce';
      toast.innerText = '🍌 ' + title + ' ajouté au panier !';
      document.body.appendChild(toast);
      setTimeout(() => toast.remove(), 2200);
    }

    function updateCartUI() {
      const countBadge = document.getElementById('cartCountBadge');
      const totalCount = cart.reduce((acc, item) => acc + item.qty, 0);
      countBadge.innerText = totalCount;

      const list = document.getElementById('cartItemsList');
      const totalElem = document.getElementById('cartTotalPrice');

      if (cart.length === 0) {
        list.innerHTML = '<p class="text-sm text-zinc-500 text-center py-6">Votre panier est vide.</p>';
        totalElem.innerText = '0,00 €';
        return;
      }

      let total = 0;
      list.innerHTML = cart.map((item, idx) => {
        total += item.price * item.qty;
        return \`
          <div class="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03] border border-white/5 text-xs">
            <div>
              <span class="font-bold text-white block">\${item.title}</span>
              <span class="text-zinc-400">\${item.price.toFixed(2)} € × \${item.qty}</span>
            </div>
            <div class="flex items-center gap-2">
              <span class="font-black text-amber-300">\${(item.price * item.qty).toFixed(2)} €</span>
              <button onclick="removeFromCart(\${idx})" class="text-red-400 hover:text-red-300 font-bold ml-1">✕</button>
            </div>
          </div>
        \`;
      }).join('');

      totalElem.innerText = total.toFixed(2) + ' €';
    }

    function removeFromCart(idx) {
      cart.splice(idx, 1);
      updateCartUI();
    }

    function toggleCartModal() {
      const modal = document.getElementById('cartModal');
      modal.classList.toggle('hidden');
      modal.classList.toggle('flex');
    }

    function quickOrderBox() {
      addToCart('Panier Découverte Tropical', 18.50);
      toggleCartModal();
    }

    function triggerCheckout() {
      if (cart.length === 0) {
        alert('Votre panier est vide.');
        return;
      }
      alert('🎉 Merci Alexis ! Votre commande de bananes bio a été enregistrée avec succès. Expédition sous 24h.');
      cart = [];
      updateCartUI();
      toggleCartModal();
    }
  </script>
</body>
</html>`,
  },
];

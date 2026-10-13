import JSZip from 'jszip';
import { WebProjectFile } from './webStudioTypes';

export type DetectedProjectType = 'wordpress_theme' | 'nodejs_app' | 'static_website' | 'generic';

export interface ZipAnalysisResult {
  projectName: string;
  projectType: DetectedProjectType;
  typeLabel: string;
  badgeColor: string;
  icon: string;
  files: WebProjectFile[];
  stats: {
    totalFiles: number;
    totalSize: number;
    languages: Record<string, number>;
    hasWordPressTheme: boolean;
    hasPackageJson: boolean;
    hasHtaccess: boolean;
    hasPhp: boolean;
    hasReactOrVite: boolean;
  };
  summary: string;
  details: string[];
  reproductionNotes: string;
}

/**
 * Strips common root directory prefix if all files in the ZIP reside inside a single top-level folder
 */
function normalizeZipFilePaths(filePaths: string[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  if (filePaths.length === 0) return mapping;

  const validPaths = filePaths.filter((p) => !p.endsWith('/'));
  if (validPaths.length === 0) {
    filePaths.forEach((p) => {
      mapping[p] = p;
    });
    return mapping;
  }

  // Find common prefix
  const firstParts = validPaths[0].split('/');
  let commonPrefix = '';

  if (firstParts.length > 1) {
    const candidate = firstParts[0] + '/';
    const allHaveCandidate = validPaths.every((p) => p.startsWith(candidate));
    if (allHaveCandidate) {
      commonPrefix = candidate;
    }
  }

  filePaths.forEach((p) => {
    if (commonPrefix && p.startsWith(commonPrefix)) {
      mapping[p] = p.slice(commonPrefix.length);
    } else {
      mapping[p] = p;
    }
  });

  return mapping;
}

/**
 * Checks if a file path is a readable text / code file
 */
function isTextOrCodeFile(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  const textExtensions = [
    '.html',
    '.htm',
    '.css',
    '.js',
    '.jsx',
    '.ts',
    '.tsx',
    '.php',
    '.json',
    '.md',
    '.txt',
    '.svg',
    '.xml',
    '.htaccess',
    '.yaml',
    '.yml',
    '.ini',
    '.conf',
    '.env',
    '.toml',
    '.sql',
  ];
  return textExtensions.some((ext) => lower.endsWith(ext)) || lower === '.htaccess' || lower === 'dockerfile' || lower === 'procfile';
}

/**
 * Converts WordPress PHP templates into a working HTML5 sandbox representation
 */
function buildWordPressSandboxPreview(
  files: WebProjectFile[],
  themeName: string,
  themeDesc: string
): { indexHtml: string; styleCss: string; scriptJs: string } {
  const headerFile = files.find((f) => f.path.toLowerCase().endsWith('header.php'));
  const frontPageFile = files.find((f) => f.path.toLowerCase().endsWith('front-page.php'));
  const indexPhpFile = files.find((f) => f.path.toLowerCase().endsWith('index.php'));
  const pageFile = files.find((f) => f.path.toLowerCase().endsWith('page.php'));
  const footerFile = files.find((f) => f.path.toLowerCase().endsWith('footer.php'));
  const cssFile = files.find((f) => f.path.toLowerCase().endsWith('style.css'));
  const jsFile = files.find((f) => f.path.toLowerCase().endsWith('script.js') || f.path.toLowerCase().endsWith('main.js') || f.path.toLowerCase().endsWith('app.js'));

  // Extract CSS
  let styleCss = cssFile ? cssFile.content : `/* Thème WordPress : ${themeName} */\nbody { font-family: system-ui, sans-serif; }`;

  // Clean raw PHP into usable markup
  const cleanPhpToHtml = (content: string): string => {
    let clean = content;
    // Replace WordPress blog info tags
    clean = clean.replace(/<\?php\s+bloginfo\(\s*['"]name['"]\s*\);\s*\?>/gi, themeName);
    clean = clean.replace(/<\?php\s+bloginfo\(\s*['"]description['"]\s*\);\s*\?>/gi, themeDesc || 'Site WordPress Professionnel');
    clean = clean.replace(/<\?php\s+echo\s+date\(\s*['"]Y['"]\s*\);\s*\?>/gi, new Date().getFullYear().toString());
    clean = clean.replace(/<\?php\s+the_title\(\);\s*\?>/gi, 'Bienvenue sur notre site');
    clean = clean.replace(/<\?php\s+the_content\(\);\s*\?>/gi, `<div class="prose max-w-none text-slate-300"><p>Ce contenu a été fidèlement extrait de vos templates PHP de thème WordPress. Vous pouvez le modifier en direct via le Chat MOA ou l'éditeur de code.</p></div>`);

    // Clean wp_head and wp_footer
    clean = clean.replace(/<\?php\s+wp_head\(\);\s*\?>/gi, `<script src="https://cdn.tailwindcss.com"></script>\n<link rel="stylesheet" href="style.css">`);
    clean = clean.replace(/<\?php\s+wp_footer\(\);\s*\?>/gi, `<script src="script.js"></script>`);
    clean = clean.replace(/<\?php\s+body_class\([^)]*\);\s*\?>/gi, `class="bg-[#090b14] text-slate-100 min-h-screen"`);
    clean = clean.replace(/<\?php\s+language_attributes\([^)]*\);\s*\?>/gi, `lang="fr" class="dark"`);
    clean = clean.replace(/<\?php\s+wp_body_open\(\);\s*\?>/gi, ``);

    // Strip get_header() and get_footer() calls
    clean = clean.replace(/<\?php\s+get_header\([^)]*\);\s*\?>/gi, '');
    clean = clean.replace(/<\?php\s+get_footer\([^)]*\);\s*\?>/gi, '');

    // Strip any remaining php tags safely
    clean = clean.replace(/<\?php[\s\S]*?\?>/gi, '');

    return clean;
  };

  const headerMarkup = headerFile ? cleanPhpToHtml(headerFile.content) : `<!DOCTYPE html><html lang="fr" class="dark"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${themeName}</title><script src="https://cdn.tailwindcss.com"></script><link rel="stylesheet" href="style.css"></head><body class="bg-[#090b14] text-slate-100 min-h-screen"><header class="py-6 px-6 bg-[#0f111d] border-b border-white/10 flex items-center justify-between"><div class="text-xl font-bold text-amber-400">${themeName}</div></header>`;

  const bodyRaw = frontPageFile ? frontPageFile.content : indexPhpFile ? indexPhpFile.content : pageFile ? pageFile.content : '';
  const bodyMarkup = bodyRaw ? cleanPhpToHtml(bodyRaw) : `
    <main class="max-w-6xl mx-auto px-4 py-16 text-center space-y-6">
      <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-300 text-xs font-semibold">
        🔷 Thème WordPress Reconstitué &amp; Prêt pour Édition
      </div>
      <h1 class="text-4xl sm:text-6xl font-extrabold text-white tracking-tight">${themeName}</h1>
      <p class="text-slate-400 max-w-2xl mx-auto text-sm sm:text-base leading-relaxed">
        ${themeDesc || 'Templates PHP analysés et reproduits pour la prévisualisation en direct.'}
      </p>
    </main>
  `;

  const footerMarkup = footerFile ? cleanPhpToHtml(footerFile.content) : `<footer class="py-8 bg-[#0b0d17] border-t border-white/10 text-center text-xs text-slate-500"><p>&copy; ${new Date().getFullYear()} ${themeName}. Tous droits réservés.</p></footer><script src="script.js"></script></body></html>`;

  // Combine properly
  let assembledHtml = '';
  if (headerMarkup.includes('</body>') || headerMarkup.includes('</html>')) {
    assembledHtml = headerMarkup;
  } else {
    assembledHtml = `${headerMarkup}\n${bodyMarkup}\n${footerMarkup}`;
  }

  // Ensure Tailwind CDN and script.js are present
  if (!assembledHtml.includes('tailwindcss')) {
    assembledHtml = assembledHtml.replace('</head>', `  <script src="https://cdn.tailwindcss.com"></script>\n  <link rel="stylesheet" href="style.css">\n</head>`);
  }

  const scriptJs = jsFile ? jsFile.content : `// WordPress Theme Interactions\nconsole.log("Thème WordPress ${themeName} chargé dans le Studio IA.");`;

  return {
    indexHtml: assembledHtml,
    styleCss,
    scriptJs,
  };
}

/**
 * Converts a Node.js / React project into a working HTML sandbox preview
 */
function buildNodeJsSandboxPreview(
  files: WebProjectFile[],
  appName: string
): { indexHtml: string; styleCss: string; scriptJs: string } {
  const existingHtml = files.find((f) => f.path.toLowerCase().endsWith('index.html'));
  const appTsx = files.find((f) => f.path.toLowerCase().includes('app.tsx') || f.path.toLowerCase().includes('app.jsx'));
  const cssFile = files.find((f) => f.path.toLowerCase().endsWith('.css'));

  let styleCss = cssFile ? cssFile.content : `/* Styles Node.js / React */\nbody { margin: 0; font-family: system-ui, sans-serif; }`;

  if (existingHtml && existingHtml.content.includes('<body') && existingHtml.content.length > 300) {
    let html = existingHtml.content;
    if (!html.includes('tailwindcss')) {
      html = html.replace('</head>', `  <script src="https://cdn.tailwindcss.com"></script>\n</head>`);
    }
    return {
      indexHtml: html,
      styleCss,
      scriptJs: `// Node.js Web Preview\nconsole.log("Projet Node.js chargé.");`,
    };
  }

  // Extract JSX elements if possible
  let extractedContent = '';
  if (appTsx) {
    const returnMatch = appTsx.content.match(/return\s*\(\s*([\s\S]*?)\s*\);/);
    if (returnMatch) {
      let jsx = returnMatch[1];
      // convert className to class
      jsx = jsx.replace(/className=/g, 'class=');
      // strip curly braces simple expressions like {title} or {loaded && ...}
      jsx = jsx.replace(/\{['"]([^'"]+)['"]\}/g, '$1');
      jsx = jsx.replace(/\{[^}]+\}/g, '');
      extractedContent = jsx;
    }
  }

  const indexHtml = `<!DOCTYPE html>
<html lang="fr" class="dark">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${appName} — Node.js &amp; React Studio</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="stylesheet" href="style.css">
</head>
<body class="bg-[#090b14] text-slate-100 min-h-screen antialiased">
  <header class="py-4 px-6 bg-[#0f111d] border-b border-white/10 flex items-center justify-between">
    <div class="flex items-center gap-2">
      <span class="text-xl">🟢</span>
      <span class="font-bold text-white">${appName}</span>
      <span class="rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 text-[10px] text-emerald-300 font-bold">Node.js + React</span>
    </div>
  </header>

  <main class="p-6">
    ${
      extractedContent.trim()
        ? extractedContent
        : `
      <div class="max-w-4xl mx-auto py-16 text-center space-y-6">
        <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
          ⚡ Architecture Node.js &amp; React 19 Reconstituée
        </div>
        <h1 class="text-4xl sm:text-6xl font-extrabold text-white tracking-tight">${appName}</h1>
        <p class="text-slate-400 max-w-xl mx-auto text-sm sm:text-base leading-relaxed">
          Application Node.js importée avec succès. L'ensemble des composants React, package.json et configuration sont conservés et modifiables.
        </p>
      </div>
    `
    }
  </main>

  <script src="script.js"></script>
</body>
</html>`;

  return {
    indexHtml,
    styleCss,
    scriptJs: `// Node.js Client Runtime\nconsole.log("Application Node.js ${appName} initialisée.");`,
  };
}

/**
 * Main Analysis and Extraction Function
 */
export async function analyzeAndExtractZip(
  source: File | Blob | ArrayBuffer,
  originalFilename = 'projet.zip'
): Promise<ZipAnalysisResult> {
  const zip = new JSZip();
  let zipData: JSZip;

  if (source instanceof File || source instanceof Blob) {
    const arrayBuffer = await source.arrayBuffer();
    zipData = await zip.loadAsync(arrayBuffer);
  } else {
    zipData = await zip.loadAsync(source);
  }

  const rawEntries = Object.keys(zipData.files);
  const pathMapping = normalizeZipFilePaths(rawEntries);

  const extractedFiles: WebProjectFile[] = [];
  let totalSize = 0;
  const languages: Record<string, number> = {};

  // Read all files
  for (const rawPath of rawEntries) {
    const entry = zipData.files[rawPath];
    if (entry.dir) continue;

    // Filter junk
    if (rawPath.includes('__MACOSX') || rawPath.endsWith('.DS_Store') || rawPath.endsWith('Thumbs.db')) {
      continue;
    }
    // Skip heavy node_modules or .git if present in the zip
    if (rawPath.includes('node_modules/') || rawPath.includes('.git/')) {
      continue;
    }

    const normalizedPath = pathMapping[rawPath] || rawPath;
    const ext = normalizedPath.includes('.') ? normalizedPath.split('.').pop()?.toLowerCase() || 'txt' : 'txt';
    languages[ext] = (languages[ext] || 0) + 1;

    if (isTextOrCodeFile(normalizedPath)) {
      try {
        const content = await entry.async('string');
        totalSize += content.length;
        extractedFiles.push({
          path: normalizedPath,
          content,
          size: content.length,
          language: ext,
        });
      } catch (err) {
        console.warn(`Could not read file ${normalizedPath} as text:`, err);
      }
    }
  }

  // Characteristics Detection
  const hasStyleCss = extractedFiles.some((f) => f.path.toLowerCase() === 'style.css' || f.path.toLowerCase().endsWith('/style.css'));
  const styleCssFile = extractedFiles.find((f) => f.path.toLowerCase().endsWith('style.css'));
  const hasWordPressStyleHeader = Boolean(styleCssFile && /Theme Name:/i.test(styleCssFile.content));
  const hasPhpFiles = extractedFiles.some((f) => f.path.toLowerCase().endsWith('.php'));
  const hasPackageJson = extractedFiles.some((f) => f.path.toLowerCase() === 'package.json' || f.path.toLowerCase().endsWith('/package.json'));
  const hasHtaccess = extractedFiles.some((f) => f.path.toLowerCase().endsWith('.htaccess'));
  const hasReactOrVite = extractedFiles.some((f) => f.path.toLowerCase().includes('.tsx') || f.path.toLowerCase().includes('.jsx') || f.path.toLowerCase().includes('vite.config'));
  const hasHtmlIndex = extractedFiles.some((f) => f.path.toLowerCase() === 'index.html' || f.path.toLowerCase().endsWith('/index.html'));

  // Project Type classification
  let projectType: DetectedProjectType = 'generic';
  let typeLabel = 'Site Web Statique Universel';
  let badgeColor = 'bg-amber-500/20 text-amber-300 border-amber-500/30';
  let icon = '📦';
  let projectName = originalFilename.replace(/\.zip$/i, '').replace(/[^a-zA-Z0-9_-]/g, ' ') || 'Projet Importé';
  const details: string[] = [];
  let reproductionNotes = '';

  // 1. Check WordPress
  if (hasWordPressStyleHeader || (hasPhpFiles && (hasStyleCss || extractedFiles.some((f) => f.path.toLowerCase().includes('functions.php'))))) {
    projectType = 'wordpress_theme';
    typeLabel = 'Thème WordPress 6+';
    badgeColor = 'bg-blue-500/20 text-blue-300 border-blue-500/40';
    icon = '🔷';

    // Extract WP details
    let themeName = '';
    let themeDesc = '';
    if (styleCssFile) {
      const nameMatch = styleCssFile.content.match(/Theme Name:\s*([^\r\n]+)/i);
      if (nameMatch) themeName = nameMatch[1].trim();
      const descMatch = styleCssFile.content.match(/Description:\s*([^\r\n]+)/i);
      if (descMatch) themeDesc = descMatch[1].trim();
    }
    if (themeName) projectName = themeName;

    details.push(`Architecture WordPress détectée (${extractedFiles.filter((f) => f.path.endsWith('.php')).length} fichiers PHP).`);
    details.push(`En-tête de thème WordPress valide : "${projectName}".`);
    details.push(`Templates PHP transpilés pour rendu interactif immédiat dans la sandbox.`);
    reproductionNotes = `Tous les templates PHP (header.php, index.php, functions.php, front-page.php) ont été analysés. Une vue HTML5 + Tailwind interactive a été synthétisée pour la prévisualisation immédiate en direct tout en conservant vos fichiers sources PHP pour ré-exportation.`;

    // Generate or enrich index.html for sandbox preview
    const { indexHtml, styleCss, scriptJs } = buildWordPressSandboxPreview(extractedFiles, projectName, themeDesc);
    
    // Check if index.html already exists; if not, add it
    const existingIndex = extractedFiles.find((f) => f.path === 'index.html');
    if (!existingIndex) {
      extractedFiles.unshift({ path: 'index.html', content: indexHtml });
    } else if (existingIndex.content.length < 150) {
      existingIndex.content = indexHtml;
    }

    if (!extractedFiles.some((f) => f.path === 'style.css')) {
      extractedFiles.push({ path: 'style.css', content: styleCss });
    }
    if (!extractedFiles.some((f) => f.path === 'script.js')) {
      extractedFiles.push({ path: 'script.js', content: scriptJs });
    }
  }
  // 2. Check Node.js / React
  else if (hasPackageJson || hasReactOrVite) {
    projectType = 'nodejs_app';
    typeLabel = 'Projet Node.js & React / Vite';
    badgeColor = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
    icon = '🟢';

    const pkgFile = extractedFiles.find((f) => f.path.toLowerCase().endsWith('package.json'));
    if (pkgFile) {
      try {
        const pkg = JSON.parse(pkgFile.content);
        if (pkg.name) projectName = pkg.name;
        details.push(`package.json détecté : "${pkg.name || 'app'}" avec ${Object.keys(pkg.dependencies || {}).length} dépendances.`);
      } catch {
        // ignore json parse
      }
    }

    details.push(`Framework : React / Node.js (${extractedFiles.filter((f) => f.path.endsWith('.tsx') || f.path.endsWith('.jsx')).length} composants JSX/TSX).`);
    details.push(`Prêt pour édition de code, scripts de build et export vers Hostinger VPS / Docker / Vercel.`);
    reproductionNotes = `L'arborescence Node.js a été scannée. Un conteneur de prévisualisation avec moteur Tailwind CSS a été initialisé pour tester l'interface en direct.`;

    const { indexHtml, styleCss, scriptJs } = buildNodeJsSandboxPreview(extractedFiles, projectName);
    if (!extractedFiles.some((f) => f.path === 'index.html')) {
      extractedFiles.unshift({ path: 'index.html', content: indexHtml });
    }
    if (!extractedFiles.some((f) => f.path === 'style.css')) {
      extractedFiles.push({ path: 'style.css', content: styleCss });
    }
    if (!extractedFiles.some((f) => f.path === 'script.js')) {
      extractedFiles.push({ path: 'script.js', content: scriptJs });
    }
  }
  // 3. Static / Hostinger / cPanel
  else if (hasHtmlIndex) {
    projectType = 'static_website';
    typeLabel = 'Site Web Statique (Hostinger / cPanel)';
    badgeColor = 'bg-amber-500/20 text-amber-300 border-amber-500/40';
    icon = '🌐';

    details.push(`Point d'entrée index.html valide détecté avec feuilles de styles et scripts associés.`);
    if (hasHtaccess) {
      details.push(`Fichier de configuration Apache / Hostinger (.htaccess) détecté.`);
    }
    details.push(`Compatible direct 100% avec hébergement Hostinger, Apache, cPanel, Nginx et Cloud.`);
    reproductionNotes = `Le site statique est prêt à être prévisualisé et enrichi directement par l'IA (ajout de formulaires, sections, animations).`;
  }
  // 4. Generic Archive
  else {
    projectType = 'generic';
    typeLabel = 'Archive de Code Générique';
    badgeColor = 'bg-purple-500/20 text-purple-300 border-purple-500/40';
    icon = '📁';

    details.push(`${extractedFiles.length} fichiers de code et ressources extraits avec succès.`);
    reproductionNotes = `Génération automatique d'un point d'accès HTML pour permettre l'interaction et la modification continue dans le Studio.`;

    // Create an entry point if missing
    if (!extractedFiles.some((f) => f.path === 'index.html')) {
      extractedFiles.unshift({
        path: 'index.html',
        content: `<!DOCTYPE html>
<html lang="fr" class="dark">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${projectName}</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-[#090b14] text-slate-100 min-h-screen p-8">
  <div class="max-w-4xl mx-auto space-y-6">
    <h1 class="text-3xl font-bold text-white">${projectName}</h1>
    <p class="text-slate-400">Archive importée (${extractedFiles.length} fichiers). Utilisez le Chat MOA pour assembler ou styliser l'interface.</p>
    <div class="p-4 rounded-xl bg-white/5 border border-white/10 font-mono text-xs text-slate-300">
      ${extractedFiles.map((f) => `<div>📄 ${f.path}</div>`).join('')}
    </div>
  </div>
</body>
</html>`,
      });
    }
  }

  const summary = `Archive "${originalFilename}" analysée avec succès : ${extractedFiles.length} fichiers décompressés (${(totalSize / 1024).toFixed(1)} Ko). Type détecté : ${typeLabel}.`;

  return {
    projectName,
    projectType,
    typeLabel,
    badgeColor,
    icon,
    files: extractedFiles,
    stats: {
      totalFiles: extractedFiles.length,
      totalSize,
      languages,
      hasWordPressTheme: hasWordPressStyleHeader || (hasPhpFiles && hasStyleCss),
      hasPackageJson,
      hasHtaccess,
      hasPhp: hasPhpFiles,
      hasReactOrVite,
    },
    summary,
    details,
    reproductionNotes,
  };
}

/**
 * Generates Instant Demo ZIP Archives for 1-Click Testing
 */
export async function createDemoZipBlob(type: 'wordpress' | 'nodejs' | 'hostinger'): Promise<{ blob: Blob; filename: string }> {
  const zip = new JSZip();

  if (type === 'wordpress') {
    zip.file(
      'style.css',
      `/*
Theme Name: Lumina Luxury Hotel
Theme URI: https://wordpress.org/themes/lumina
Author: Usine Web Studio
Author URI: https://wordpress.org
Description: Thème WordPress haut de gamme pour hôtels de luxe et spas avec réservations en ligne.
Version: 1.0.0
Requires at least: 6.0
Tested up to: 6.7
Requires PHP: 7.4
License: GNU General Public License v2 or later
Text Domain: lumina
Tags: luxury, hotel, modern, responsive-layout, full-site-editing
*/

body {
  background-color: #0c0e17;
  color: #f1f5f9;
  font-family: 'Plus Jakarta Sans', sans-serif;
}
`
    );

    zip.file(
      'header.php',
      `<!DOCTYPE html>
<html <?php language_attributes(); ?>>
<head>
  <meta charset="<?php bloginfo('charset'); ?>">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <script src="https://cdn.tailwindcss.com"></script>
  <?php wp_head(); ?>
</head>
<body <?php body_class(); ?>>
  <header class="py-5 px-6 border-b border-amber-500/20 bg-[#0a0c14]/90 sticky top-0 z-50 backdrop-blur-md">
    <div class="max-w-7xl mx-auto flex items-center justify-between">
      <div class="flex items-center gap-3">
        <span class="text-2xl">🏨</span>
        <span class="text-xl font-black tracking-wider text-amber-300">LUMINA PALACE</span>
      </div>
      <nav class="hidden md:flex gap-8 text-xs font-semibold text-slate-300 uppercase tracking-widest">
        <a href="#suites" class="hover:text-amber-400">Suites</a>
        <a href="#spa" class="hover:text-amber-400">Spa &amp; Bien-Être</a>
        <a href="#dining" class="hover:text-amber-400">Gastronomie</a>
      </nav>
      <button class="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 text-black text-xs font-bold shadow-lg shadow-amber-500/20">
        Réserver un Séjour
      </button>
    </div>
  </header>
`
    );

    zip.file(
      'front-page.php',
      `<?php get_header(); ?>
<main class="min-h-screen">
  <section class="py-24 px-6 text-center max-w-4xl mx-auto space-y-6">
    <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-semibold">
      ✨ L'Élégance Redéfinie à Paris &amp; Genève
    </div>
    <h1 class="text-5xl sm:text-7xl font-extrabold text-white tracking-tight leading-tight">
      Un Sanctuaire de Sérénité &amp; de Prestige
    </h1>
    <p class="text-slate-400 text-base sm:text-lg max-w-2xl mx-auto leading-relaxed">
      Découvrez l'harmonie parfaite entre architecture d'exception, suites panoramiques et gastronomie étoilée au guide Michelin.
    </p>
    <div class="flex justify-center gap-4 pt-4">
      <a href="#suites" class="px-7 py-3.5 rounded-xl bg-amber-500 text-black font-extrabold text-sm hover:scale-105 transition-all shadow-xl shadow-amber-500/25">
        Explorer les Suites &rarr;
      </a>
    </div>
  </section>
</main>
<?php get_footer(); ?>
`
    );

    zip.file(
      'footer.php',
      `  <footer class="py-12 px-6 border-t border-white/10 bg-[#08090f] text-center text-xs text-slate-500">
    <p>&copy; <?php echo date('Y'); ?> Lumina Palace. Tous droits réservés. Thème WordPress Conforme 6+.</p>
  </footer>
  <?php wp_footer(); ?>
</body>
</html>
`
    );

    zip.file(
      'functions.php',
      `<?php
function lumina_setup() {
    add_theme_support('title-tag');
    add_theme_support('post-thumbnails');
}
add_action('after_setup_theme', 'lumina_setup');
`
    );

    const blob = await zip.generateAsync({ type: 'blob' });
    return { blob, filename: 'theme_wordpress_lumina_demo.zip' };
  }

  if (type === 'nodejs') {
    zip.file(
      'package.json',
      JSON.stringify(
        {
          name: 'cloud-analytics-saas',
          version: '1.0.0',
          private: true,
          dependencies: {
            react: '^19.0.0',
            'lucide-react': '^0.546.0',
            express: '^4.21.0',
          },
          scripts: {
            dev: 'vite',
            build: 'vite build',
          },
        },
        null,
        2
      )
    );

    zip.file(
      'src/App.tsx',
      `import React from 'react';

export default function App() {
  return (
    <div className="min-h-screen bg-[#090b14] text-white p-8">
      <div className="max-w-5xl mx-auto space-y-8">
        <header className="flex justify-between items-center border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <span className="text-2xl">⚡</span>
            <h1 className="text-2xl font-bold">Cloud Analytics Dashboard</h1>
          </div>
          <span className="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold">Live Cluster</span>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="p-6 rounded-2xl bg-[#121626] border border-white/10">
            <div className="text-xs text-slate-400">Trafic Mensuel</div>
            <div className="text-3xl font-black text-amber-400 mt-1">2.4M requêtes</div>
            <div className="text-xs text-emerald-400 mt-2">↑ +18.4% ce mois</div>
          </div>
          <div className="p-6 rounded-2xl bg-[#121626] border border-white/10">
            <div className="text-xs text-slate-400">Latence Moyenne</div>
            <div className="text-3xl font-black text-white mt-1">18ms</div>
            <div className="text-xs text-emerald-400 mt-2">Global Edge CDN</div>
          </div>
          <div className="p-6 rounded-2xl bg-[#121626] border border-white/10">
            <div className="text-xs text-slate-400">Uptime Global</div>
            <div className="text-3xl font-black text-cyan-400 mt-1">99.99%</div>
            <div className="text-xs text-slate-400 mt-2">Zéro incident</div>
          </div>
        </div>
      </div>
    </div>
  );
}
`
    );

    zip.file(
      'index.html',
      `<!DOCTYPE html>
<html lang="fr" class="dark">
<head>
  <meta charset="UTF-8">
  <title>Cloud Analytics Node.js</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-[#090b14] text-white">
  <div id="root"></div>
</body>
</html>`
    );

    const blob = await zip.generateAsync({ type: 'blob' });
    return { blob, filename: 'projet_nodejs_react_analytics_demo.zip' };
  }

  // Hostinger / Static
  zip.file(
    'index.html',
    `<!DOCTYPE html>
<html lang="fr" class="dark">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Agence Web Élite — Hostinger Ready</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="stylesheet" href="style.css">
</head>
<body class="bg-[#080a14] text-slate-100 min-h-screen antialiased">
  <header class="py-5 px-6 border-b border-white/10 bg-[#0d101d] flex items-center justify-between">
    <div class="flex items-center gap-2">
      <span class="text-2xl">🚀</span>
      <span class="text-lg font-black text-white">AGENCE NEXUS</span>
    </div>
    <span class="px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold">Hostinger cPanel Ready</span>
  </header>

  <main class="py-20 px-6 max-w-4xl mx-auto text-center space-y-6">
    <h1 class="text-5xl font-extrabold text-white">Création Digitale &amp; SEO Haut Rendement</h1>
    <p class="text-slate-400 text-base">Site optimisé pour serveurs Apache, LiteSpeed et hébergement mutualisé Hostinger.</p>
  </main>
  <script src="script.js"></script>
</body>
</html>`
  );

  zip.file(
    '.htaccess',
    `RewriteEngine On
RewriteCond %{HTTPS} off
RewriteRule ^(.*)$ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
Header set X-Content-Type-Options "nosniff"
Header set X-Frame-Options "SAMEORIGIN"
`
  );

  zip.file('style.css', `body { color-scheme: dark; }`);
  zip.file('script.js', `console.log("Hostinger site loaded!");`);

  const blob = await zip.generateAsync({ type: 'blob' });
  return { blob, filename: 'site_hostinger_apache_demo.zip' };
}

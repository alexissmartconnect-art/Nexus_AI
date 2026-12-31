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
      !indexContent.toLowerCase().includes('@tailwindcss/browser') &&
      !indexContent.toLowerCase().includes('tailwindcss.com')
    ) {
      if (indexContent.includes('<head>')) {
        indexContent = indexContent.replace(
          '<head>',
          '<head>\n  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.3.5"></script>'
        );
      } else if (indexContent.includes('<html>')) {
        indexContent = indexContent.replace(
          '<html>',
          '<html>\n<head>\n  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.3.5"></script>\n</head>'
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

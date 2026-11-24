/**
 * NEXUS SOURCE INSTRUMENTATION & MANIFEST ENGINE
 * 
 * Injects stable data-nexus-source-id attributes into HTML elements
 * and creates an authoritative revision manifest linking rendered elements
 * to their exact source file and line number.
 */

import { RevisionSourceManifest, SourceMappingEntry } from './visualInspectorTypes';
import { WebProjectFile } from '../components/webStudio/webStudioTypes';

/**
 * Simple fast hash function to create short unique stable IDs
 */
function hashString(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

/**
 * Tags that should be instrumented for inspection
 */
const INSPECTABLE_TAGS = new Set([
  'header',
  'nav',
  'section',
  'main',
  'article',
  'aside',
  'footer',
  'div',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'span',
  'button',
  'a',
  'ul',
  'ol',
  'li',
  'form',
  'input',
  'textarea',
  'select',
  'label',
  'img',
  'table',
  'tr',
  'td',
  'th',
]);

/**
 * Counts the occurrences of a global regex in a string (0 when none).
 */
function countMatches(line: string, pattern: RegExp): number {
  const matches = line.match(pattern);
  return matches ? matches.length : 0;
}

/**
 * Instruments an HTML file content and produces an authoritative manifest.
 *
 * SÉCURITÉ — régression « chat vs création » (panneau « Nouveau site ») :
 *  1. Machine à état ligne-à-ligne : les corps des blocs <script>, <style>,
 *     <template> et les commentaires HTML (y compris multi-lignes) sont
 *     laissés STRICTEMENT intacts. Le corps JS/CSS peut contenir `<`, `>`
 *     et même de faux balisage construit en chaînes : aucune de ces lignes
 *     ne doit être touchée.
 *  2. Regex de balises « quote-aware » : une `>` à l'intérieur d'une valeur
 *     d'attribut citée (onclick="if (stock > 0) add()") ne tronque plus la
 *     balise et ne libère plus de texte parasite dans le rendu iframe.
 */
export function instrumentHtmlWithSourceMapping(
  htmlContent: string,
  filePath: string
): { instrumentedHtml: string; manifest: RevisionSourceManifest } {
  const manifest: RevisionSourceManifest = {};
  const lines = htmlContent.split('\n');

  let currentComponentContext: string | undefined = undefined;
  const instrumentedLines: string[] = [];

  // États de protection ligne-à-ligne (blocs dont le corps ne doit JAMAIS être
  // instrumenté ni modifié).
  let inComment = false;
  let inScript = false;
  let inStyle = false;
  let inTemplate = false;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const originalLine = lines[lineIndex];
    const lineNumber = lineIndex + 1; // 1-indexed

    // Check for component or section indicator comments (e.g. <!-- Component: Hero --> or <!-- Section: Pricing -->)
    const commentMatch = originalLine.match(/<!--\s*(?:Component|Section|Module):\s*([a-zA-Z0-9_\-]+)\s*-->/i);
    if (commentMatch) {
      currentComponentContext = commentMatch[1].trim();
    }

    // --- Machine à état : le corps d'un bloc protégé passe INTACT. ---
    if (inComment) {
      instrumentedLines.push(originalLine);
      if (countMatches(originalLine, /-->/g) > 0) {
        inComment = false;
      }
      continue;
    }

    if (inScript || inStyle || inTemplate) {
      instrumentedLines.push(originalLine);
      if (inScript && countMatches(originalLine, /<\/script\b/gi) > 0) inScript = false;
      if (inStyle && countMatches(originalLine, /<\/style\b/gi) > 0) inStyle = false;
      if (inTemplate && countMatches(originalLine, /<\/template\b/gi) > 0) inTemplate = false;
      continue;
    }

    const scriptOpen = countMatches(originalLine, /<script\b/gi);
    const scriptClose = countMatches(originalLine, /<\/script\b/gi);
    const styleOpen = countMatches(originalLine, /<style\b/gi);
    const styleClose = countMatches(originalLine, /<\/style\b/gi);
    const templateOpen = countMatches(originalLine, /<template\b/gi);
    const templateClose = countMatches(originalLine, /<\/template\b/gi);
    const commentOpen = countMatches(originalLine, /<!--/g);
    const commentClose = countMatches(originalLine, /-->/g);

    // Une ligne qui OUVRE un bloc protégé est laissée intacte : le corps
    // (JS/CSS/HTML inerte) peut continuer sur la même ligne, et toute
    // instrumentation sur cette ligne serait de la corruption.
    if (scriptOpen > 0 || styleOpen > 0 || templateOpen > 0 || commentOpen > 0) {
      if (scriptOpen > scriptClose) inScript = true;
      if (styleOpen > styleClose) inStyle = true;
      if (templateOpen > templateClose) inTemplate = true;
      if (commentOpen > commentClose) inComment = true;
      instrumentedLines.push(originalLine);
      continue;
    }

    if (commentClose > 0) {
      // Marqueur de fermeture orphelin : conservé tel quel (prudence).
      instrumentedLines.push(originalLine);
      continue;
    }

    // Find opening tags in this line: <tagName attr="..." ... > — quote-aware : une `>`
    // dans une valeur d'attribut citée ne casse plus la détection.
    let lineModified = originalLine;
    const tagRegex = /<([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[a-zA-Z_][a-zA-Z0-9_.:-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>/g;

    lineModified = lineModified.replace(tagRegex, (fullMatch, tagName, attributes = '', closingSlash) => {
      const lowerTag = tagName.toLowerCase();
      if (!INSPECTABLE_TAGS.has(lowerTag)) {
        return fullMatch;
      }

      // Check if already instrumented
      if (attributes.includes('data-nexus-source-id')) {
        return fullMatch;
      }

      // Generate a stable source ID based on filePath, lineNumber, and tagName
      const sourceId = `nx_${hashString(`${filePath}:${lineNumber}:${lowerTag}:${attributes.slice(0, 30)}`)}`;

      // Infer component name from semantic attributes if present
      let inferredComponent = currentComponentContext;
      const idMatch = attributes.match(/\bid=["']([^"']+)["']/i);
      const classMatch = attributes.match(/\bclass(?:Name)?=["']([^"']+)["']/i);

      if (!inferredComponent && idMatch) {
        inferredComponent = idMatch[1];
      } else if (!inferredComponent && (lowerTag === 'header' || lowerTag === 'footer' || lowerTag === 'nav' || lowerTag === 'main')) {
        inferredComponent = lowerTag.charAt(0).toUpperCase() + lowerTag.slice(1);
      }

      // Extract a text snippet preview if nearby
      const textSnippet = originalLine.replace(/<[^>]*>/g, '').trim().slice(0, 60);

      // Authoritative manifest entry
      const entry: SourceMappingEntry = {
        sourceId,
        file: filePath,
        line: lineNumber,
        tagName: lowerTag,
        component: inferredComponent,
        textSnippet: textSnippet || undefined,
      };
      manifest[sourceId] = entry;

      // Inject data-nexus-source-id attribute
      const newAttributes = `${attributes} data-nexus-source-id="${sourceId}"`;
      return `<${tagName}${newAttributes}${closingSlash}>`;
    });

    instrumentedLines.push(lineModified);
  }

  return {
    instrumentedHtml: instrumentedLines.join('\n'),
    manifest,
  };
}

/**
 * Instruments the active project file for live preview
 */
export function instrumentProjectFilesForPreview(
  files: WebProjectFile[],
  targetPagePath = 'index.html'
): { instrumentedFiles: WebProjectFile[]; manifest: RevisionSourceManifest } {
  let combinedManifest: RevisionSourceManifest = {};

  const instrumentedFiles = files.map((file) => {
    if (file.path.toLowerCase().endsWith('.html') || file.path.toLowerCase().endsWith('.htm')) {
      const { instrumentedHtml, manifest } = instrumentHtmlWithSourceMapping(file.content, file.path);
      combinedManifest = { ...combinedManifest, ...manifest };
      return {
        ...file,
        content: instrumentedHtml,
      };
    }
    return file;
  });

  return {
    instrumentedFiles,
    manifest: combinedManifest,
  };
}

/**
 * Resolves an element's source location from a source ID using the authoritative manifest
 */
export function resolveElementSourceFromManifest(
  manifest: RevisionSourceManifest | undefined | null,
  sourceId: string | undefined | null
): { file: string; line: number; column?: number; component?: string } | undefined {
  if (!manifest || !sourceId) return undefined;
  const entry = manifest[sourceId];
  if (!entry) return undefined;
  return {
    file: entry.file,
    line: entry.line,
    column: entry.column,
    component: entry.component,
  };
}

/**
 * Strips all data-nexus-source-id attributes before export or download
 */
export function cleanInstrumentationFromHtml(htmlContent: string): string {
  if (!htmlContent) return '';
  return htmlContent.replace(/\s+data-nexus-source-id=["'][^"']*["']/g, '');
}

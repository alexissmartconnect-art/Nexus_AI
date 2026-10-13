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
 * Instruments an HTML file content and produces an authoritative manifest
 */
export function instrumentHtmlWithSourceMapping(
  htmlContent: string,
  filePath: string
): { instrumentedHtml: string; manifest: RevisionSourceManifest } {
  const manifest: RevisionSourceManifest = {};
  const lines = htmlContent.split('\n');

  let currentComponentContext: string | undefined = undefined;
  const instrumentedLines: string[] = [];

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const originalLine = lines[lineIndex];
    const lineNumber = lineIndex + 1; // 1-indexed

    // Check for component or section indicator comments (e.g. <!-- Component: Hero --> or <!-- Section: Pricing -->)
    const commentMatch = originalLine.match(/<!--\s*(?:Component|Section|Module):\s*([a-zA-Z0-9_\-]+)\s*-->/i);
    if (commentMatch) {
      currentComponentContext = commentMatch[1].trim();
    }

    // Skip scripts, styles, and comments from tag instrumentation
    if (
      originalLine.includes('<script') ||
      originalLine.includes('<style') ||
      originalLine.trim().startsWith('<!--') ||
      originalLine.trim().startsWith('<!DOCTYPE') ||
      originalLine.trim().startsWith('<html') ||
      originalLine.trim().startsWith('<head') ||
      originalLine.trim().startsWith('<meta') ||
      originalLine.trim().startsWith('<link') ||
      originalLine.trim().startsWith('<title')
    ) {
      instrumentedLines.push(originalLine);
      continue;
    }

    // Find opening tags in this line: <tagName ... >
    let lineModified = originalLine;
    const tagRegex = /<([a-zA-Z0-9]+)(\s+[^>]*?)?(\/?)>/g;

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

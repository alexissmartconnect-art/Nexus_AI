import { WebProjectFile } from './webStudioTypes';

/**
 * Parseur partagé des réponses IA du Web Studio.
 *
 * Historiquement, 4 copies divergentes de ce parseur coexistaient (dont une version
 * STRICTE exigeant `=== END FILE: <même chemin> ===`) qui perdait silencieusement
 * les fichiers dès que le modèle omettait le nom après END FILE — cas très fréquent.
 * Ce module unique est LENIENT sur les délimiteurs de fin mais STRICT sur la qualité :
 * une réponse inexploitable lève une erreur réelle (charte Zero-Mock du projet).
 */

export interface ParsedAiFiles {
  /** Fichiers résolus, indexés par chemin normalisé. */
  files: Map<string, string>;
  /** Chemins dans l'ordre d'apparition. */
  paths: string[];
}

/** Normalise un chemin de fichier issu d'une réponse IA. */
export function normalizeProjectPath(rawPath: string): string {
  return rawPath
    .trim()
    .replace(/^['"`\s]+|['"`\s]+$/g, '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '')
    .replace(/^public\//, '');
}

/** Nettoie le contenu d'un bloc fichier (délimiteurs résiduels, fences markdown). */
export function cleanFileContent(content: string): string {
  return content
    .replace(/^\s*=== FILE:\s*[^\n\r]+?\s*===\s*/i, '')
    .replace(/\s*=== END FILE(?::\s*[^\n\r]+?)?\s*===\s*$/i, '')
    .replace(/^\s*<!--\s*FILE:\s*[^\n\r]+?\s*-->\s*/i, '')
    .replace(/^\s*\/\*\s*FILE:\s*[^\n\r]+?\s*\*\/\s*/i, '')
    .replace(/^```[a-zA-Z0-9_\-]*\s*\n?/, '')
    .replace(/\n?```\s*$/, '')
    .trim();
}

/**
 * Extrait les fichiers d'une réponse IA.
 *
 * 1. Blocs `=== FILE: chemin === ... === END FILE ... ===` (fin de bloc LENIENT :
 *    END FILE avec ou sans nom, prochain FILE, MOA PLAN, SUMMARY ou fin de réponse).
 * 2. Repli : blocs markdown ```lang ... ``` avec indices de nom de fichier.
 * 3. Repli ultime : HTML brut détecté dans la réponse -> index.html.
 */
export function parseFilesFromAiResponse(responseText: string): ParsedAiFiles {
  const files = new Map<string, string>();
  const paths: string[] = [];

  const remember = (rawPath: string, content: string) => {
    const path = normalizeProjectPath(rawPath);
    const clean = cleanFileContent(content);
    if (path && clean && !files.has(path)) {
      files.set(path, clean);
      paths.push(path);
    }
  };

  // 1. Blocs === FILE: ... === (délimiteur de fin lenient)
  const fileBlockRegex =
    /===\s*FILE:\s*([^\n\r]+?)\s*===([\s\S]*?)(?=(?:===\s*FILE:|===\s*END\s*FILE|===\s*MOA\s*PLAN|===\s*SUMMARY|$))/gi;
  let fileMatch: RegExpExecArray | null;
  while ((fileMatch = fileBlockRegex.exec(responseText)) !== null) {
    remember(fileMatch[1], fileMatch[2]);
  }

  // 2. Repli : blocs markdown avec indice de nom de fichier
  if (files.size === 0) {
    const mdBlockRegex =
      /```(?:[a-zA-Z0-9_\-]+)?(?:\s*[:=]\s*|\s+filename=|\s+)?([a-zA-Z0-9_\-./]+\.[a-zA-Z0-9]+)?\n([\s\S]*?)```/gi;
    let mdMatch: RegExpExecArray | null;
    while ((mdMatch = mdBlockRegex.exec(responseText)) !== null) {
      let blockPath = (mdMatch[1] || '').trim();
      const blockContent = mdMatch[2];

      if (!blockPath) {
        const commentFileMatch = blockContent.match(
          /^(?:<!--|\/\*|\/\/)\s*(?:FILE:\s*)?([a-zA-Z0-9_\-./]+\.[a-zA-Z0-9]+)\s*(?:-->|\*\/)?/i
        );
        if (commentFileMatch) blockPath = commentFileMatch[1].trim();
      }

      if (!blockPath) {
        const preText = responseText.substring(Math.max(0, mdMatch.index - 120), mdMatch.index);
        const preHeaderMatch = preText.match(/(?:###|\*\*|#|fichier\s*:?)\s*([a-zA-Z0-9_\-./]+\.[a-zA-Z0-9]+)/i);
        if (preHeaderMatch) blockPath = preHeaderMatch[1].trim();
      }

      if (!blockPath) {
        if (blockContent.includes('<!DOCTYPE html>') || blockContent.includes('<html')) {
          blockPath = 'index.html';
        } else if (
          blockContent.includes('{') &&
          (blockContent.includes('color:') ||
            blockContent.includes('margin:') ||
            blockContent.includes('@apply') ||
            blockContent.includes('@tailwind'))
        ) {
          blockPath = 'style.css';
        } else if (
          blockContent.includes('document.') ||
          blockContent.includes('window.') ||
          blockContent.includes('addEventListener') ||
          blockContent.includes('function ') ||
          blockContent.includes('const ')
        ) {
          blockPath = 'script.js';
        }
      }

      if (blockPath) remember(blockPath, blockContent);
    }
  }

  // 3. Repli ultime : HTML brut dans la réponse
  if (files.size === 0 && responseText.includes('<!DOCTYPE html>')) {
    const htmlStartIndex = responseText.indexOf('<!DOCTYPE html>');
    const htmlEndIndex = responseText.lastIndexOf('</html>');
    if (htmlEndIndex > htmlStartIndex) {
      remember('index.html', responseText.substring(htmlStartIndex, htmlEndIndex + 7));
    }
  }

  return { files, paths };
}

/**
 * Convertit une réponse IA en fichiers de projet, en fusionnant avec les fichiers existants.
 * Lève une Error explicite si la réponse est inexploitable (jamais de faux succès).
 */
export function mergeParsedFilesIntoProject(
  responseText: string,
  currentFiles: WebProjectFile[]
): { finalFiles: WebProjectFile[]; modifiedPaths: string[] } {
  const { files: updatedFilesMap, paths: modifiedPaths } = parseFilesFromAiResponse(responseText);

  if (updatedFilesMap.size === 0) {
    throw new Error(
      "La réponse de l'IA n'a pu être convertie en aucun fichier exploitable. " +
        'Vérifiez la connexion au modèle ou reformulez la demande.'
    );
  }

  const finalFiles: WebProjectFile[] = currentFiles.map((orig) => {
    const normalized = normalizeProjectPath(orig.path);
    const updated = updatedFilesMap.get(normalized);
    if (updated !== undefined) {
      return {
        ...orig,
        content: updated,
        isModified: true,
        size: new Blob([updated]).size,
      };
    }
    return orig;
  });

  for (const [newPath, newContent] of updatedFilesMap.entries()) {
    if (!finalFiles.some((f) => normalizeProjectPath(f.path) === newPath)) {
      finalFiles.push({
        path: newPath,
        content: newContent,
        isModified: true,
        size: new Blob([newContent]).size,
      });
    }
  }

  return { finalFiles, modifiedPaths };
}

/** Extrait le résumé d'exécution d'une réponse IA (=== SUMMARY ===), avec repli. */
export function extractAiSummary(responseText: string, fallback: string): string {
  const summaryMatch = responseText.match(/===\s*SUMMARY\s*===([\s\S]*?)===\s*END\s*SUMMARY\s*===/i);
  if (summaryMatch && summaryMatch[1].trim()) {
    return summaryMatch[1].trim();
  }
  const shortMatch = responseText.match(/===\s*SUMMARY\s*===([\s\S]*)$/i);
  if (shortMatch && shortMatch[1].trim()) {
    return shortMatch[1].replace(/===\s*END\s*SUMMARY\s*===/i, '').trim().slice(0, 600);
  }
  return fallback;
}

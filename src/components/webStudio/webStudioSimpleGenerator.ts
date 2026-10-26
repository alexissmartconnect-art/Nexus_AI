import { executeOrchestratedChat } from '../../lib/orchestratorEngine';
import type { ApiKeyRecord } from '../../types';
import type { WebProjectFile } from './webStudioTypes';
import { extractAiSummary, parseFilesFromAiResponse } from './webStudioParser';
import {
  CATEGORY_GUIDANCE,
  autoSiteCategory,
  projectNameFromPrompt,
  runWithModelChain,
  webModelChain,
  type SiteCategory,
} from '../../lib/webStudioFree';

/** Réponse d'un appel modèle : texte + modèle et fournisseur RÉELS (jamais le modèle demandé). */
export interface SimpleChatResult {
  text: string;
  model: string;
  provider: string;
}

export type SimpleChatFn = (args: {
  model: string;
  system: string;
  user: string;
  signal?: AbortSignal;
}) => Promise<SimpleChatResult>;

/** Appel réel via la cascade serveur (clés du Coffre, gratuit d'abord, sans outils MCP). */
export function makeWebChat(apiKeys: ApiKeyRecord[]): SimpleChatFn {
  return async ({ model, system, user, signal }) => {
    const res = await executeOrchestratedChat({
      systemInstruction: system,
      messages: [{ id: `web-${Date.now()}`, role: 'user', content: user, timestamp: new Date().toISOString() }],
      selectedModel: model,
      apiKeys,
      signal,
      suppressMcpTools: true,
    });
    if (!res?.text?.trim()) throw new Error('Réponse vide du modèle.');
    return { text: res.text, model: String(res.model || model), provider: String(res.provider || '') };
  };
}

export interface GeneratedSite {
  files: WebProjectFile[];
  name: string;
  summary: string;
  model: string;
  provider: string;
  category: SiteCategory;
}

export function buildSiteSystemPrompt(category: SiteCategory): string {
  return `Tu es un développeur web senior. Tu crées un site complet, moderne et responsive à partir de la demande de l'utilisateur.

RÈGLES :
- Réponds UNIQUEMENT avec des fichiers, au format exact :
=== FILE: index.html ===
(contenu complet)
=== END FILE ===
=== FILE: style.css ===
(contenu complet)
=== END FILE ===
=== FILE: script.js ===
(contenu complet)
=== END FILE ===
- Puis une ligne de résumé : === SUMMARY === (1 à 2 phrases en français) === END SUMMARY ===
- HTML5 + Tailwind CSS via <script src="https://cdn.tailwindcss.com"></script> + style.css + script.js (JavaScript pur, aucune dépendance).
- Texte du site en français, sauf si la demande précise une autre langue. Contenu réaliste et cohérent avec l'activité décrite.
- Aucune image externe : utilise des dégradés CSS, des formes ou du SVG en ligne. Pas de lorem ipsum.
- Accessible (balises sémantiques, alt, contrastes), responsive (mobile d'abord), meta title et description.
- Les formulaires doivent valider les champs côté navigateur et afficher un message de confirmation clair.
- ${CATEGORY_GUIDANCE[category]}
- Reste concis : une seule page, mais fournis toujours les trois fichiers index.html, style.css et script.js (même courts), jamais de référence à un fichier non fourni.`;
}

/** Si index.html référence style.css ou script.js que le modèle n'a pas fournis, on les crée vides (pas de 404 dans l'aperçu). */
export function ensureReferencedAssets(files: Map<string, string>): Map<string, string> {
  const out = new Map(files);
  const html = out.get('index.html') ?? '';
  if (/href=["']\.?\/?style\.css["']/i.test(html) && !out.has('style.css')) out.set('style.css', '/* Styles : voir Tailwind dans index.html */\n');
  if (/src=["']\.?\/?script\.js["']/i.test(html) && !out.has('script.js')) out.set('script.js', '// Aucun script supplémentaire.\n');
  return out;
}

function toProjectFiles(input: Map<string, string>): WebProjectFile[] {
  const files = ensureReferencedAssets(input);
  return Array.from(files.entries()).map(([path, content]) => ({
    path,
    content,
    size: new Blob([content]).size,
    isModified: true,
  }));
}

/** Génère un site réel depuis une description. Lève une erreur française claire en cas d'échec. */
export async function generateSiteFromPrompt(opts: {
  prompt: string;
  chat: SimpleChatFn;
  selectedModel?: string;
  signal?: AbortSignal;
  onStatus?: (message: string) => void;
}): Promise<GeneratedSite> {
  const prompt = opts.prompt.trim();
  const category = autoSiteCategory(prompt);
  const system = buildSiteSystemPrompt(category);
  const chain = webModelChain(opts.selectedModel);

  const { result } = await runWithModelChain(
    chain,
    async (model) => {
      opts.onStatus?.('Rédaction du site par l’IA…');
      const res = await opts.chat({ model, system, user: prompt, signal: opts.signal });
      const parsed = parseFilesFromAiResponse(res.text);
      if (!parsed.files.has('index.html')) {
        throw new Error('Aucun fichier index.html exploitable dans la réponse du modèle.');
      }
      return { res, parsed };
    },
    opts.signal,
  );

  const files = toProjectFiles(result.parsed.files);
  return {
    files,
    name: projectNameFromPrompt(prompt),
    summary: extractAiSummary(result.res.text, 'Votre site est prêt. Demandez une modification dans le chat.'),
    model: result.res.model,
    provider: result.res.provider,
    category,
  };
}

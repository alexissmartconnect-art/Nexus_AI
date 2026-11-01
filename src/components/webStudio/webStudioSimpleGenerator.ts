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
import { EN_FIELDS, EN_SYSTEM_PROMPT } from './localProLotB';
import { LOCAL_PLAN_SYSTEM_PROMPT, buildLocalProSite, type SiteFeatures, isLocalBusinessRequest, normalizeLocalPlan, parsePlanJson } from './localProSite';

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
- Balises SEO complètes (title, description, Open Graph, canonical) et JSON-LD schema.org adapté à l’activité.
- Design system : variables CSS (couleurs, rayons, espacements), typographie soignée, animations discrètes respectant prefers-reduced-motion, thème clair/sombre.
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
  /** Options du lot B (cases à cocher du studio). */
  features?: SiteFeatures;
}): Promise<GeneratedSite> {
  const features = opts.features ?? {};
  const prompt = opts.prompt.trim();
  const category = autoSiteCategory(prompt);

  // Entreprise locale : plan JSON (fiable même en gratuit) → site multi-pages construit par le design system.
  if (isLocalBusinessRequest(prompt)) {
    try {
      const { result } = await runWithModelChain(
        webModelChain(opts.selectedModel),
        async (model) => {
          opts.onStatus?.('Étape 1/2 : plan du site (contenu, services, tarifs, FAQ)…');
          const system = features.blog ? `${LOCAL_PLAN_SYSTEM_PROMPT}\nAjoute aussi la clé "blog": [{"title":"","excerpt":"1 phrase","body":["3 à 5 paragraphes concrets et utiles"]}] (exactement 3 articles de conseils liés au métier et à la ville).` : LOCAL_PLAN_SYSTEM_PROMPT;
          const res = await opts.chat({ model, system, user: prompt, signal: opts.signal });
          return { res, plan: normalizeLocalPlan(parsePlanJson(res.text)) };
        },
        opts.signal,
      );
      let en: Record<string, unknown> | undefined;
      if (features.multilingual) {
        // Un seul appel supplémentaire, même cascade (gratuit d'abord). Échec → site livré en français seulement.
        try {
          opts.onStatus?.('Traduction anglaise (/en/)…');
          const src = Object.fromEntries(EN_FIELDS.map((k) => [k, result.plan[k]]));
          const { result: tr } = await runWithModelChain(webModelChain(opts.selectedModel), async (model) => {
            const r = await opts.chat({ model, system: EN_SYSTEM_PROMPT, user: JSON.stringify(src), signal: opts.signal });
            const m = r.text.match(/\{[\s\S]*\}/);
            if (!m) throw new Error('Traduction illisible.');
            return JSON.parse(m[0]) as Record<string, unknown>;
          }, opts.signal);
          en = Object.fromEntries(EN_FIELDS.filter((k) => tr[k] !== undefined).map((k) => [k, tr[k]]));
        } catch (err) {
          if (opts.signal?.aborted) throw err;
          opts.onStatus?.('Traduction indisponible : site livré en français.');
        }
      }
      opts.onStatus?.('Étape 2/2 : construction des pages, du SEO et du formulaire…');
      return {
        files: buildLocalProSite(result.plan, features, en),
        name: result.plan.businessName,
        summary: `Site « ${result.plan.businessName} » prêt : accueil complet (services, méthode, tarifs, avis, FAQ, contact), 3 pages légales, formulaire PHP, schema.org et thème clair/sombre. Pense à remplacer les coordonnées fictives.`,
        model: result.res.model,
        provider: result.res.provider,
        category,
      };
    } catch (err) {
      if (opts.signal?.aborted) throw err;
      opts.onStatus?.('Plan indisponible, génération directe du site…');
    }
  }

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

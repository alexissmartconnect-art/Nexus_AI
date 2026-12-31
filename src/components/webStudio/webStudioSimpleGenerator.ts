import { REACT_SITE_SYSTEM_PROMPT, scaffoldReactSite } from './reactSiteScaffold';
import { addImmersiveScene, wantsImmersive3d } from './immersive3d';
import { executeOrchestratedChat } from '../../lib/orchestratorEngine';
import type { ApiKeyRecord } from '../../types';
import type { WebProjectFile } from './webStudioTypes';
import { extractAiSummary, parseSiteFilesAnyFormat } from './webStudioParser';
import {
  CATEGORY_GUIDANCE,
  autoSiteCategory,
  projectNameFromPrompt,
  runWithModelChain,
  webModelChain,
  AUTO_MODEL,
  type SiteCategory,
} from '../../lib/webStudioFree';
import { EN_FIELDS, EN_SYSTEM_PROMPT } from './localProLotB';
import { LOCAL_PLAN_SYSTEM_PROMPT, buildLocalProSite, type SiteFeatures, normalizeLocalPlan, parsePlanJson, groundContactDetails } from './localProSite';
import { VISION_SYSTEM, parseVisionLines, type DescribeImagesFn } from './siteMedia';
import { SITE_PROFILES, auditSite, detectSiteType, missingPlanKeys, planGuidance, type SiteAudit, type SiteType } from './siteProfiles';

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

/**
 * Description des photos jointes par un modèle de vision de la cascade GRATUITE uniquement (jamais le modèle
 * payant choisi par l'utilisateur) : si aucun modèle gratuit ne répond, on s'en passe plutôt que de payer.
 *
 * FIABILITÉ : retourne [] au lieu d'envoyer une erreur si aucune vision n'est disponible.
 * La génération du site continue sans les descriptions des images (l'IA utilise le nom du fichier).
 */
export function makeVisionDescriber(apiKeys: ApiKeyRecord[], signal?: AbortSignal): DescribeImagesFn {
  return async (thumbs) => {
    let lastErr: unknown;
    for (const model of webModelChain(AUTO_MODEL)) {
      try {
        const res = await executeOrchestratedChat({
          systemInstruction: VISION_SYSTEM,
          messages: [{ id: `vision-${Date.now()}`, role: 'user', content: `Décris ces ${thumbs.length} photos (noms : ${thumbs.map((t) => t.name).join(', ')}).`, timestamp: new Date().toISOString() }],
          attachments: thumbs.map((t) => ({ name: t.name, type: 'image/jpeg', size: t.dataUrl.length, dataUrl: t.dataUrl, mediaKind: 'image' as const })),
          selectedModel: model,
          apiKeys,
          signal,
          suppressMcpTools: true,
        });
        if (res?.text?.trim()) return parseVisionLines(res.text, thumbs.length);
      } catch (e) { lastErr = e; }
    }
    // Dégradation gracieuse : on continue sans description des images
    console.warn('[Nexus] Aucun modèle de vision gratuit disponible — génération sans description d’images.');
    return [];
  };
}

export interface GeneratedSite {
  files: WebProjectFile[];
  name: string;
  summary: string;
  model: string;
  provider: string;
  category: SiteCategory;
  /** Type détecté (pipeline plan → construction pour toutes les idées). */
  siteType?: SiteType;
  /** Contrôle qualité automatique de la page d'accueil. */
  audit?: SiteAudit;
}

/** Prompt de plan pour un type de site donné (+ documents fournis par l'utilisateur). */
const TYPE_DESIGN_HINT: Record<Exclude<SiteType, 'local'>, string> = {
  creator: 'fonts outfit-caveat ou grotesk-fraunces, shape brutal ou pill, palette warm ou paper, theme light',
  saas: 'fonts inter-instrument ou dmsans-dmserif, shape pill ou sharp, palette navy ou ink, theme dark ou light',
  association: 'fonts outfit-caveat ou dmsans-dmserif, shape pill ou soft, palette forest ou warm, theme light',
  event: 'fonts grotesk-fraunces ou sora-lora, shape brutal ou sharp, palette ink ou warm, theme dark',
  personal: 'fonts manrope-playfair ou dmsans-dmserif, shape sharp ou soft, palette paper ou navy, theme light',
};

export function planSystemPrompt(type: SiteType, blog: boolean): string {
  let sys = LOCAL_PLAN_SYSTEM_PROMPT + planGuidance(type);
  if (type !== 'local') sys = sys.replace('pour des entreprises locales françaises', 'pour des marques, créateurs, produits et organisations');
  if (type !== 'local') sys += `\nDesign conseillé pour ce type (adapte-le au sujet, ne recopie pas l'exemple « dépanneur tech ») : ${TYPE_DESIGN_HINT[type]}.`;
  if (blog) sys += '\nAjoute aussi la clé "blog": [{"title":"","excerpt":"1 phrase","body":["3 à 5 paragraphes concrets et utiles"]}] (exactement 3 articles de conseils liés au sujet).';
  return sys;
}

/** Nombre maximal d'appels de réparation du plan (garde-fou de coût : la cascade reste gratuite d'abord). */
export const MAX_PLAN_REPAIRS = 1;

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
- HTML5 + Tailwind CSS via <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.3.5"></script> + style.css + script.js (JavaScript pur, aucune dépendance).
- Texte du site en français, sauf si la demande précise une autre langue. Contenu réaliste et cohérent avec l'activité décrite.
- Aucune image externe : utilise des dégradés CSS, des formes ou du SVG en ligne détaillé. Jamais d'emoji comme visuel. Pas de lorem ipsum, aucune grande zone vide.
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
  /** Texte extrait des documents joints (PDF, photos analysées) : nom, services, prix, coordonnées, ton. */
  context?: string;
  /** Photos de l'utilisateur déjà optimisées (chemins images/… fournis à l'aperçu et à l'export). */
  userImages?: { src: string; alt: string; width?: number; height?: number }[];
}): Promise<GeneratedSite> {
  const features = opts.features ?? {};
  const prompt = opts.prompt.trim();
  const category = autoSiteCategory(prompt);

  // TOUTES les idées : plan JSON typé (fiable même en gratuit) → site multi-pages construit par le design system.
  // L'ancienne génération directe n'est plus qu'un dernier recours si aucun modèle ne rend de plan exploitable.
  const siteType = detectSiteType(prompt);
  const ctx = opts.context?.trim() ? `\n\nINFORMATIONS FOURNIES PAR LE CLIENT (documents joints, à utiliser en priorité, ne rien inventer qui les contredise) :\n${opts.context.trim().slice(0, 6000)}` : '';
  const userMsg = prompt + ctx;
  // Les cahiers des charges React doivent être codés, pas condensés en plan de site vitrine.
  if (/\breact(?:\.js)?\b/i.test(prompt)) {
    const { result } = await runWithModelChain(webModelChain(opts.selectedModel), async (model) => {
      opts.onStatus?.('Création du composant React à partir de votre cahier des charges…');
      const res = await opts.chat({ model, system: REACT_SITE_SYSTEM_PROMPT, user: userMsg, signal: opts.signal });
      const parsed = parseSiteFilesAnyFormat(res.text);
      return { res, files: scaffoldReactSite(parsed.files) };
    }, opts.signal);
    return {
      files: result.files,
      name: projectNameFromPrompt(prompt),
      summary: extractAiSummary(result.res.text, 'Projet React généré. Vérifiez le rendu et les ressources externes dans l’aperçu.'),
      model: result.res.model, provider: result.res.provider, category, siteType,
    };
  }
  {
    try {
      const { result } = await runWithModelChain(
        webModelChain(opts.selectedModel),
        async (model) => {
          opts.onStatus?.(`Étape 1/2 : plan du site (${SITE_PROFILES[siteType].label.toLowerCase()})…`);
          const system = planSystemPrompt(siteType, !!features.blog);
          const res = await opts.chat({ model, system, user: userMsg, signal: opts.signal });
          let raw = parsePlanJson(res.text);
          // Auto-contrôle du plan : s'il manque des sections, une seule demande de complément (même modèle gratuit).
          for (let k = 0; k < MAX_PLAN_REPAIRS; k++) {
            const miss = missingPlanKeys(raw, siteType);
            if (!miss.length) break;
            opts.onStatus?.('Vérification : je complète les sections manquantes…');
            try {
              const fix = await opts.chat({ model, system, user: `${userMsg}\n\nTon plan précédent :\n${JSON.stringify(raw).slice(0, 8000)}\n\nIl manque ou est trop court : ${miss.join(', ')}. Renvoie le JSON COMPLET corrigé.`, signal: opts.signal });
              const fixed = parsePlanJson(fix.text);
              raw = { ...raw, ...Object.fromEntries(Object.entries(fixed).filter(([, v]) => v !== '' && v != null)) };
            } catch (err) {
              if (opts.signal?.aborted) throw err;
              break;
            }
          }
          if (!raw.siteType) raw.siteType = siteType;
          if (opts.userImages?.length) raw.userImages = opts.userImages;
          return { res, plan: groundContactDetails(normalizeLocalPlan(raw), `${opts.prompt}\n${opts.context ?? ''}`) };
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
      const baseFiles = buildLocalProSite(result.plan, features, en);
      const files = wantsImmersive3d(prompt) ? addImmersiveScene(baseFiles) : baseFiles;
      const audit = auditSite(files);
      return {
        files,
        name: result.plan.businessName,
        summary: `${wantsImmersive3d(prompt) ? 'Scène géométrique en perspective Canvas ajoutée (sans WebGL ni modèle 3D importé). ' : ''}Site « ${result.plan.businessName} » prêt (${SITE_PROFILES[siteType].label.toLowerCase()}) : accueil complet, galerie, 3 pages légales, formulaire PHP, schema.org et thème clair/sombre.${audit.ok ? '' : ` Contrôle qualité : ${audit.issues.slice(0, 3).join(' ; ')}.`}${/à compléter/.test(`${result.plan.phone}|${result.plan.email}|${result.plan.street}|${result.plan.siret}`) ? ' Coordonnées non fournies : complète les champs marqués « à compléter » (téléphone, e-mail, adresse, SIRET).' : ''}`,
        model: result.res.model,
        provider: result.res.provider,
        category,
        siteType,
        audit,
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
      const parsed = parseSiteFilesAnyFormat(res.text);
      if (parsed.files.has('index.html')) return { res, files: toProjectFiles(parsed.files) };
      // Le modèle a renvoyé un plan JSON au lieu de fichiers : on le construit quand même.
      try {
        const raw = parsePlanJson(res.text);
        if (!raw.siteType) raw.siteType = siteType;
        if (opts.userImages?.length) raw.userImages = opts.userImages;
        const plan = groundContactDetails(normalizeLocalPlan(raw), `${opts.prompt}\n${opts.context ?? ''}`);
        return { res, files: buildLocalProSite(plan, features) };
      } catch {
        throw new Error('Aucun fichier index.html exploitable dans la réponse du modèle.');
      }
    },
    opts.signal,
  );

  const files = wantsImmersive3d(prompt) ? addImmersiveScene(result.files) : result.files;
  return {
    files,
    name: projectNameFromPrompt(prompt),
    summary: (wantsImmersive3d(prompt) ? 'Scène géométrique en perspective Canvas ajoutée (sans WebGL ni modèle 3D importé). ' : '') + extractAiSummary(result.res.text, 'Votre site est prêt. Demandez une modification dans le chat.'),
    model: result.res.model,
    provider: result.res.provider,
    category,
  };
}

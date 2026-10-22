/**
 * Recherche web RÉELLE pour le chat (bascule « Web Actif »).
 *
 * Avant ce module, le drapeau webSearch du client était ignoré par le serveur :
 * aucun adaptateur n'activait d'outil de recherche, le modèle répondait donc
 * « je suis hors-ligne » malgré le bouton allumé.
 *
 * Implémentations natives, sans simulation :
 * - Gemini : outil `googleSearch` (generateContent) + sources `groundingMetadata`.
 * - OpenRouter : plugin `web` (résultats Exa) + annotations `url_citation`.
 * Les autres fournisseurs n'ont pas d'accès web natif : l'orchestrateur les
 * essaie après les fournisseurs capables et signale `applied: false`.
 */
import type { ProviderId } from './types';

export interface WebSourceRef {
  title: string;
  url: string;
}

export const WEB_SEARCH_PROVIDERS: ProviderId[] = ['gemini', 'openrouter'];

export function supportsWebSearch(provider: ProviderId | string): boolean {
  return (WEB_SEARCH_PROVIDERS as string[]).includes(String(provider).toLowerCase());
}

function cleanSource(title: unknown, url: unknown): WebSourceRef | null {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url.trim())) return null;
  const cleanUrl = url.trim();
  const cleanTitle = typeof title === 'string' && title.trim() ? title.trim().slice(0, 160) : cleanUrl;
  return { title: cleanTitle, url: cleanUrl };
}

export function dedupeSources(sources: WebSourceRef[], max = 8): WebSourceRef[] {
  const seen = new Set<string>();
  const out: WebSourceRef[] = [];
  for (const s of sources) {
    if (seen.has(s.url)) continue;
    seen.add(s.url);
    out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

/** Sources issues du grounding Google (candidates[0].groundingMetadata.groundingChunks). */
export function extractGeminiGroundingSources(json: any): WebSourceRef[] {
  const chunks: any[] = json?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const out: WebSourceRef[] = [];
  for (const chunk of chunks) {
    const src = cleanSource(chunk?.web?.title, chunk?.web?.uri);
    if (src) out.push(src);
  }
  return dedupeSources(out);
}

/** Sources issues des annotations OpenRouter (plugin web → citations Exa). */
export function extractOpenRouterWebSources(json: any): WebSourceRef[] {
  const annotations: any[] = json?.choices?.[0]?.message?.annotations ?? [];
  const out: WebSourceRef[] = [];
  for (const ann of annotations) {
    if (ann?.type && ann.type !== 'url_citation') continue;
    const citation = ann?.url_citation ?? ann;
    const src = cleanSource(citation?.title, citation?.url);
    if (src) out.push(src);
  }
  return dedupeSources(out);
}

/** Pied de sources markdown ajouté uniquement quand de vraies sources ont été retournées. */
export function formatSourcesFooter(sources: WebSourceRef[]): string {
  if (!sources || sources.length === 0) return '';
  const lines = sources.map((s, i) => `${i + 1}. [${s.title.replace(/[[\]]/g, '')}](${s.url})`);
  return `\n\n---\n**🌐 Sources web consultées :**\n${lines.join('\n')}`;
}

/** Corps OpenRouter : active le plugin web officiel (au plus `maxResults` résultats). */
export function openRouterWebPlugin(maxResults = 5): Array<Record<string, unknown>> {
  return [{ id: 'web', max_results: maxResults }];
}

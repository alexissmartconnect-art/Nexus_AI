/**
 * Meta Muse (Meta Model API) : repères documentés. La liste des modèles est LIVE (GET https://api.meta.ai/v1/models, clé de
 * l'utilisateur) via le catalogue vivant commun (liveCatalog.ts) ; un modèle retiré (404) est remplacé par le successeur
 * trouvé dans cette liste par l'orchestrateur, comme pour les autres fournisseurs. Ici : uniquement le repli documenté,
 * le filtre des modèles utilisables, les tarifs et l'effort de raisonnement.
 *
 * Sources officielles (vérifiées le 09/12/2026) :
 * - https://dev.meta.ai/docs/overview, /docs/models, /docs/protocols/chat-completions : API compatible OpenAI, Bearer ;
 *   `GET /v1/models` liste les modèles ouverts à la clé (`created` vaut 0 en pratique : jamais de tri par date).
 * - https://dev.meta.ai/docs/pricing-rate-limits : paiement à l'usage, AUCUN palier gratuit permanent
 *   (muse-ember-1.1 gratuit seulement du 08/12 au 15/12/2026 : promotion non retenue, le modèle reste classé PAYANT).
 *   Les variantes `-contributor` sont moins chères MAIS autorisent Meta à entraîner ses modèles sur le contenu : jamais utilisées.
 * - https://dev.meta.ai/help/policies-and-privacy/zero-data-retention : ZDR réservé aux équipes validées par Meta
 *   (non vérifiable depuis une clé) ⇒ classe « collects » (voir policy.ts).
 */

/** Repli documenté (modèle demandé par le propriétaire) quand GET /models est injoignable. */
export const META_DEFAULT_MODEL = 'muse-wonder-1.0';
const TEXT_MODEL = /^muse-(wonder|spark|ember)-\d+(?:\.\d+)*$/;

/** Variante « Contributor » : Meta s'autorise à entraîner ses modèles sur le contenu envoyé. */
export function isMetaTrainingModel(id: string): boolean {
  return /contributor/i.test(String(id || ''));
}

/** Retire le préfixe de routage « meta/ ». */
export function metaBaseModelId(model: string): string {
  return String(model || '').trim().replace(/^meta\//i, '');
}

/** Modèles de texte utilisables (hors image, voix, SAM et variantes Contributor). */
export function parseMetaModels(json: any): string[] {
  const list: any[] = Array.isArray(json?.data) ? json.data : [];
  const ids = list.map((m) => (typeof m?.id === 'string' ? m.id : '')).filter((id) => TEXT_MODEL.test(id));
  return [...new Set(ids)];
}

/** Tarifs Standard publiés (USD / million de jetons), par famille ; null = inconnu (jamais 0 par défaut). */
export function metaPricePerM(model: string): { inputPerM: number; outputPerM: number } | null {
  const id = metaBaseModelId(model).toLowerCase();
  if (isMetaTrainingModel(id)) return null;
  if (id.startsWith('muse-wonder-')) return { inputPerM: 4, outputPerM: 20 };
  if (id.startsWith('muse-spark-')) return { inputPerM: 1.25, outputPerM: 4.25 };
  if (id === 'muse-ember-1.1') return { inputPerM: 0.07, outputPerM: 0.35 };
  if (id.startsWith('muse-ember-')) return { inputPerM: 0.1, outputPerM: 0.5 };
  return null;
}

/** Effort de raisonnement envoyé (défaut Meta = « max » sur Wonder/Ember : lent et cher). Surcharge : AI_META_REASONING_EFFORT. */
export const META_EFFORTS = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
export function metaReasoningEffort(env: NodeJS.ProcessEnv = process.env): (typeof META_EFFORTS)[number] {
  const v = String(env.AI_META_REASONING_EFFORT || '').trim().toLowerCase();
  return (META_EFFORTS as readonly string[]).includes(v) ? (v as (typeof META_EFFORTS)[number]) : 'low';
}


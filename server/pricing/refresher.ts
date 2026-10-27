/**
 * Actualisation du catalogue de tarifs depuis des sources GRATUITES (aucune clé, aucun service payant).
 * Toutes les lectures passent par le garde SSRF (safeFetchWithTimeout : IP épinglée, redirections revalidées).
 * Chaque source est indépendante : une panne ne bloque pas les autres, et l'ancienne valeur est conservée.
 * Aucun secret n'est manipulé ni journalisé.
 */
import { safeFetchWithTimeout, type SafeFetchDeps } from '../security/ssrf';
import { readBodyCapped } from '../security/pageFetch';
import {
  ECB_SOURCE,
  OPEN_ER_SOURCE,
  SUBSCRIPTION_SPECS,
  extractSubscriptionPrice,
  htmlToText,
  isoDate,
  parseEcbXml,
  parseLitellmPrices,
  parseOpenErApi,
  parseOpenRouterModels,
  resolveModelPrices,
  validateFx,
  validateSubscriptionPrice,
  OPENROUTER_SOURCE,
  LITELLM_SOURCE,
  type FxRate,
  type ModelPrice,
  type PricingCatalog,
  type RefreshOutcome,
  type SubscriptionPrice,
} from '../../src/lib/pricingCatalog';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export interface RefreshDeps {
  /** Modèles du catalogue interne dont on cherche le prix. */
  modelIds: string[];
  now?: () => Date;
  /** Transport SSRF (tests : transport simulé ; jamais de vrai réseau dans les tests). */
  net?: SafeFetchDeps;
  /** Remplace entièrement la lecture réseau (tests). Renvoie le corps texte ou lève une erreur. */
  fetchText?: (url: string, maxBytes: number) => Promise<string>;
}

async function defaultFetchText(url: string, maxBytes: number, net?: SafeFetchDeps): Promise<string> {
  const res = await safeFetchWithTimeout(url, { headers: { 'user-agent': UA, accept: '*/*', 'accept-language': 'en-US,en;q=0.9' } }, 25_000, 4, net);
  if (res.status < 200 || res.status >= 300) throw new Error(`HTTP ${res.status}`);
  const body = await readBodyCapped(res, maxBytes, 30_000);
  if (body.truncated) throw new Error('réponse trop volumineuse (tronquée)');
  return body.text;
}

const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/\s+/g, ' ').slice(0, 160);

/**
 * Construit le catalogue à jour à partir du précédent. Idempotent : relancé aussitôt, il redonne les mêmes valeurs
 * (seule la date de tentative change). Ne lève jamais : toute panne devient un détail dans `lastRefresh`.
 */
export async function refreshCatalog(previous: PricingCatalog, deps: RefreshDeps): Promise<PricingCatalog> {
  const now = (deps.now ?? (() => new Date()))();
  const today = isoDate(now);
  const getText = deps.fetchText ?? ((u: string, max: number) => defaultFetchText(u, max, deps.net));
  const sources: RefreshOutcome['sources'] = {};

  /* 1) Change : BCE (officiel) puis open.er-api.com. */
  let fx: FxRate = previous.fx;
  {
    let candidate: { rate: number; date: string; source: typeof ECB_SOURCE } | null = null;
    try {
      const parsed = parseEcbXml(await getText(ECB_SOURCE.url, 200_000));
      if (parsed) candidate = { ...parsed, source: ECB_SOURCE };
      else sources.fx_ecb = { ok: false, detail: 'format inattendu' };
    } catch (e) {
      sources.fx_ecb = { ok: false, detail: errMsg(e) };
    }
    if (!candidate) {
      try {
        const parsed = parseOpenErApi(JSON.parse(await getText(OPEN_ER_SOURCE.url, 200_000)));
        if (parsed) candidate = { ...parsed, source: OPEN_ER_SOURCE };
        else sources.fx_open_er = { ok: false, detail: 'format inattendu' };
      } catch (e) {
        sources.fx_open_er = { ok: false, detail: errMsg(e) };
      }
    }
    if (candidate) {
      const verdict = validateFx(candidate.rate, previous.fx.rate);
      if (verdict.ok) {
        fx = { base: 'USD', quote: 'EUR', rate: verdict.value, date: candidate.date, source: candidate.source };
        sources.fx = { ok: true, detail: `${verdict.value} EUR/USD (${candidate.source.label}, ${candidate.date})` };
      } else {
        sources.fx = { ok: false, detail: `refusé : ${verdict.reason}` };
      }
    } else if (!sources.fx) {
      sources.fx = { ok: false, detail: 'aucune source de change disponible, taux précédent conservé' };
    }
  }

  /* 2) Prix par token : OpenRouter + litellm. */
  let models: ModelPrice[] = previous.models;
  {
    let or: ReturnType<typeof parseOpenRouterModels> | null = null;
    let ll: ReturnType<typeof parseLitellmPrices> | null = null;
    try {
      or = parseOpenRouterModels(JSON.parse(await getText(OPENROUTER_SOURCE.url, 6_000_000)));
      sources.openrouter = or.size > 0 ? { ok: true, detail: `${or.size} modèles lus` } : { ok: false, detail: 'liste vide' };
      if (or.size === 0) or = null;
    } catch (e) {
      sources.openrouter = { ok: false, detail: errMsg(e) };
    }
    try {
      ll = parseLitellmPrices(JSON.parse(await getText(LITELLM_SOURCE.url, 12_000_000)));
      sources.litellm = ll.size > 0 ? { ok: true, detail: `${ll.size} entrées lues` } : { ok: false, detail: 'liste vide' };
      if (ll.size === 0) ll = null;
    } catch (e) {
      sources.litellm = { ok: false, detail: errMsg(e) };
    }
    if (or || ll) {
      const report = resolveModelPrices({ modelIds: deps.modelIds, openrouter: or, litellm: ll, previous: previous.models, today });
      const byId = new Map(previous.models.map((m) => [m.id, m]));
      for (const m of report.accepted) byId.set(m.id, m);
      models = [...byId.values()];
      sources.models = {
        ok: true,
        detail: `${report.accepted.length} mis à jour, ${report.rejected.length} refusés (${report.rejected.map((r) => `${r.id}: ${r.reason}`).join(' ; ') || '—'}), ${report.unmatched.length} sans source (tarif de repli)`,
      };
    } else {
      sources.models = { ok: false, detail: 'aucune source disponible, tarifs précédents conservés' };
    }
  }

  /* 3) Abonnements : lecture au mieux des pages officielles (une page lue une seule fois même pour plusieurs plans). */
  const pageText = new Map<string, { ok: true; text: string; reason?: undefined } | { ok: false; reason: string; text?: undefined }>();
  for (const url of new Set(SUBSCRIPTION_SPECS.map((s) => s.source.url))) {
    try {
      pageText.set(url, { ok: true, text: htmlToText(await getText(url, 3_000_000)) });
    } catch (e) {
      pageText.set(url, { ok: false, reason: errMsg(e) });
    }
  }
  const prevSubs = new Map(previous.subscriptions.map((s) => [s.id, s]));
  const subscriptions: SubscriptionPrice[] = [];
  for (const spec of SUBSCRIPTION_SPECS) {
    const prev = prevSubs.get(spec.id);
    const base: SubscriptionPrice | undefined = prev;
    const page = pageText.get(spec.source.url)!;
    if (!base) {
      // Aucune valeur de départ : on n'invente rien, la ligne n'apparaît que si la lecture réussit ET passe la validation.
      if (page.ok) {
        const r = extractSubscriptionPrice(page.text, spec);
        if (r.ok) {
          const v = validateSubscriptionPrice(r, undefined, fx.rate);
          if (v.ok) {
            subscriptions.push({ id: spec.id, label: spec.label, vendor: spec.vendor, amount: v.value.amount, currency: v.value.currency, source: spec.source, verifiedAt: today, verifiedBy: 'auto', status: 'verified' });
            sources[`sub_${spec.id}`] = { ok: true, detail: `${v.value.amount} ${v.value.currency} (nouveau)` };
            continue;
          }
        }
      }
      sources[`sub_${spec.id}`] = { ok: false, detail: 'aucune valeur de départ et lecture impossible : ligne ignorée' };
      continue;
    }
    if (!page.ok) {
      subscriptions.push({ ...base, status: base.status === 'to_review' ? 'to_review' : 'unverified', note: `Page illisible ce mois-ci (${page.reason}) : ancien prix conservé.` });
      sources[`sub_${spec.id}`] = { ok: false, detail: `page illisible : ${page.reason}` };
      continue;
    }
    const r = extractSubscriptionPrice(page.text, spec);
    if (!r.ok) {
      subscriptions.push({ ...base, status: base.status === 'to_review' ? 'to_review' : 'unverified', note: `Prix non relu ce mois-ci (${r.reason}) : ancien prix conservé.` });
      sources[`sub_${spec.id}`] = { ok: false, detail: r.reason };
      continue;
    }
    const v = validateSubscriptionPrice(r, { amount: base.amount, currency: base.currency }, fx.rate);
    if (!v.ok) {
      subscriptions.push({ ...base, status: 'to_review', note: `Valeur lue ${r.amount} ${r.currency} refusée (${v.reason}) : ancien prix conservé, à vérifier.` });
      sources[`sub_${spec.id}`] = { ok: false, detail: `refusé : ${v.reason}` };
      continue;
    }
    const { note: _drop, ...rest } = base;
    subscriptions.push({ ...rest, amount: v.value.amount, currency: v.value.currency, source: spec.source, verifiedAt: today, verifiedBy: 'auto', status: 'verified' });
    sources[`sub_${spec.id}`] = { ok: true, detail: `${v.value.amount} ${v.value.currency}` };
  }
  // Lignes du catalogue sans plan de lecture connu : conservées telles quelles.
  for (const s of previous.subscriptions) if (!SUBSCRIPTION_SPECS.some((sp) => sp.id === s.id)) subscriptions.push(s);

  return {
    schemaVersion: 1,
    catalogVersion: today,
    subscriptions,
    models,
    fx,
    lastRefresh: { at: now.toISOString(), sources },
  };
}

#!/usr/bin/env node
/**
 * Fumée réelle de l'orchestrateur serveur, modèles GRATUITS uniquement.
 *
 * Les clés viennent de /home/box/secrets/nexus.env et sont passées comme
 * clés utilisateur (apiKeys) — jamais comme serverKeys.
 * Plafond payant = 0, rétention zéro exigée, aucun secret n'est affiché.
 * Exception décidée par Alex (02/12/2026) : les modèles OpenRouter `:free` n'ont aucun endpoint ZDR ;
 * l'entraînement est accepté pour EUX SEULS. Ils sont appelés sans filtre, avec des prompts synthétiques
 * (aucune donnée réelle). Les modèles gratuits sont choisis dans le catalogue vivant (GET /api/v1/models).
 * Tous les autres fournisseurs restent soumis à la rétention zéro.
 *
 * Usage (depuis la racine du dépôt, Node 22) :
 *   /home/box/node22/bin/node --import tsx scripts/live-smoke.mjs
 *
 * IMPORTANT : ce script teste la COPIE des clés posée sur le box (NEXUS_SECRETS_FILE), pas les clés
 * enregistrées dans le Coffre du compte sur le site. Une clé « refusée » ici veut dire « la copie du box
 * est périmée » ; elle ne dit rien de la clé du site. Avant le test, chaque variante de variable
 * (ex. OPENROUTER_API_KEY_NEW puis OPENROUTER_API_KEY) est vérifiée chez le fournisseur par un appel
 * minimal ; la première acceptée est utilisée. Seuls les NOMS de variables sont affichés.
 *
 * Code de sortie : 0 si tous les appels exigés ont réussi (un 429 « saturé »
 * n'est pas une clé invalide ; Cloudflare est ignoré sous ZDR, classé collects).
 * Non nul dès qu'un fournisseur attendu échoue pour une autre raison, ou
 * qu'une équipe n'a aucune réponse.
 */
import { readFileSync, existsSync, statSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnvText, candidateKeysFrom, SMOKE_KEY_VARIABLES } from './lib/secretsEnv.mjs';
import { probeKey } from './lib/keyProbes.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_ENV = '/home/box/secrets/nexus.env';
const ENV_PATH = process.env.NEXUS_SECRETS_FILE || DEFAULT_ENV;

const FREE_PROVIDERS = [
  { id: 'ifm', model: 'IFM/K2-Horizon-375B-A23B', session: true },
  { id: 'zai', model: 'glm-4.7-flash' },
  { id: 'groq', model: 'openai/gpt-oss-120b' },
  { id: 'gemini', model: 'gemini-3.5-flash-lite' },
  { id: 'openrouter', model: 'openrouter/free' },
  // Meta Muse : PAYANT et classé « collects » ⇒ clé vérifiée en lecture seule (GET /v1/models), jamais appelé en génération (budget 0, ZDR).
  { id: 'meta', model: 'muse-wonder-1.0' },
];
/** Région Z.ai détectée par la vérification (partagée par les appels simples et d'équipe). */
const providerRegions = {};
/** Fournisseurs vérifiés chez eux avant le test (appel minimal, sans génération pour OpenRouter et Gemini). */
const PROBED = new Set(['ifm', 'zai', 'openrouter', 'gemini', 'meta']);

function loadEnvFile(file) {
  if (!existsSync(file)) throw new Error('Fichier de secrets introuvable.');
  return parseEnvText(readFileSync(file, 'utf8'));
}

function fileDate(file) {
  try {
    return new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' }).format(statSync(file).mtime);
  } catch {
    return 'date inconnue';
  }
}

function hasKey(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function pad(s, n) {
  const t = String(s);
  return t.length >= n ? t : t + ' '.repeat(n - t.length);
}

async function main() {
  const secrets = loadEnvFile(ENV_PATH);
  console.log(`Source des clés : secrets injectés du box puis ${ENV_PATH} (modifié le ${fileDate(ENV_PATH)}) — PAS le Coffre du site.\n`);
  const { runOrchestrated } = await import(resolve(root, 'server/ai/orchestrator.ts'));
  const { AiQuota, MemoryQuotaStore } = await import(resolve(root, 'server/ai/quota.ts'));
  const { PaidBudgetGuard, CooldownStore } = await import(resolve(root, 'server/ai/freeTier.ts'));
  const { runTeam } = await import(resolve(root, 'src/lib/heavyTeamEngine.ts'));
  const { OpenRouterCatalog } = await import(resolve(root, 'server/ai/openrouterCatalog.ts'));
  // Seuls les modèles OpenRouter gratuits (:free / routeur free) peuvent entraîner sur les messages.
  const mayTrainOnData = (provider, model) => provider === 'openrouter' && /(:free$|^openrouter\/free$)/i.test(String(model || ''));

  const apiKeys = {};
  const keyRows = [];
  const staleKeys = [];
  for (const p of FREE_PROVIDERS) {
    // Secrets injectés dans l'environnement du box d'abord (souvent plus récents), puis le fichier.
    const candidates = candidateKeysFrom([
      { label: 'secret injecté', values: process.env },
      { label: 'fichier', values: secrets },
    ], SMOKE_KEY_VARIABLES[p.id] || []);
    if (candidates.length === 0) continue;
    if (!PROBED.has(p.id)) {
      apiKeys[p.id] = candidates[0].value;
      continue;
    }
    const refused = [];
    let chosen = null;
    const blocked = [];
    for (const c of candidates) {
      let v = await probeKey(p.id, c.value);
      if (v.state === 'rejected') { refused.push(`${c.name} [${c.source}] (HTTP ${v.http})`); continue; }
      if (p.id === 'gemini' && v.state === 'ok') {
        // /models répond même si le projet est bloqué : une génération d'un jeton dit si la clé sert vraiment.
        const { checkGeminiGeneration } = await import(resolve(root, 'server/ai/geminiKeyCheck.ts'));
        const g = await checkGeminiGeneration(c.value, globalThis.fetch);
        v = { ...v, state: g.state === 'ok' ? 'ok' : g.state, note: g.message };
        if (g.state !== 'ok') { blocked.push({ ...c, verdict: v }); continue; }
      }
      chosen = { ...c, verdict: v };
      break;
    }
    if (!chosen && blocked.length) chosen = blocked[0];
    const blockedNote = blocked.filter((b) => b !== chosen).map((b) => `${b.name} [${b.source}] : ${b.verdict.note}`).join(' ; ');
    if (chosen) {
      apiKeys[p.id] = chosen.value;
      if (p.id === 'zai' && chosen.verdict.region && chosen.verdict.region !== 'international') {
        providerRegions.zai = { region: chosen.verdict.region };
      }
      const where = chosen.verdict.region ? `, région ${chosen.verdict.region}` : '';
      const extra = refused.length ? ` ; refusée(s) : ${refused.join(', ')}` : '';
      keyRows.push({ name: `clé ${p.id}`, status: chosen.verdict.state === 'ok' ? 'OK' : chosen.verdict.state === 'saturated' ? 'SATURÉ' : chosen.verdict.state.toUpperCase(), http: String(chosen.verdict.http), ms: 0, detail: `${chosen.name} [${chosen.source}]${where}${extra}${chosen.verdict.note && chosen.verdict.state !== 'ok' ? ` — ${chosen.verdict.note}` : ''}${blockedNote ? ` ; écartée(s) : ${blockedNote}` : ''}` });
    } else {
      const hint = p.id === 'zai' ? ' sur International, Coding Plan et Chine' : '';
      keyRows.push({
        name: `clé ${p.id}`, status: 'PÉRIMÉE', http: '401', ms: 0,
        detail: `copie du box refusée par le fournisseur${hint} : ${refused.join(', ')} → recopier la clé actuelle (secret du bot ou ${ENV_PATH})`,
      });
      staleKeys.push(p.id);
    }
  }
  const cfToken = hasKey(secrets.CLOUDFLARE_API_TOKEN) ? secrets.CLOUDFLARE_API_TOKEN.trim() : '';
  const cfAccount = hasKey(secrets.CLOUDFLARE_ACCOUNT_ID) ? secrets.CLOUDFLARE_ACCOUNT_ID.trim() : '';
  // Cloudflare est classé « collects » : sous ZDR l'orchestrateur refuse de l'appeler.

  const env = {
    AI_ZDR_MODE: 'strict',
    AI_PAID_BUDGET_EUR_PER_DAY: '0',
  };

  const baseDeps = {
    quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 0, callLimits: {} }),
    fetchImpl: globalThis.fetch,
    timeoutMs: 45_000,
    serverKeys: {},
    env,
    cooldowns: new CooldownStore(),
    paidBudget: new PaidBudgetGuard(),
    // Modèles OpenRouter gratuits choisis dynamiquement (jamais une liste figée).
    freeCatalog: new OpenRouterCatalog(globalThis.fetch),
  };

  const rows = [...keyRows];
  let hardFail = 0;
  let zaiSaturated = false;

  async function callPinned(provider, model, { session } = {}) {
    const started = Date.now();
    const input = {
      messages: [{ role: 'user', content: 'Réponds par un seul mot : pong.' }],
      subject: 'uid:live-smoke',
      provider,
      model,
      pinnedOnly: true,
      freeOnly: true,
      apiKeys,
      providerRegions,
      zeroRetentionPreference: true,
      maxOutputTokens: 256,
      ...(session ? { sessionId: `nexus-live-smoke-${provider}` } : {}),
    };
    try {
      const out = await runOrchestrated(input, baseDeps);
      const ms = Date.now() - started;
      const ok = Boolean(out?.text && String(out.text).trim());
      rows.push({
        name: provider,
        status: ok ? 'OK' : 'VIDE',
        http: '—',
        ms,
        detail: ok ? `${out.provider}/${out.model}${mayTrainOnData(out.provider, out.model) ? ' (gratuit, entraînement accepté)' : ''}` : 'réponse vide',
      });
      if (!ok) hardFail += 1;
      return ok;
    } catch (err) {
      const ms = Date.now() - started;
      const msg = String(err?.message || err);
      const reasons = Array.isArray(err?.fallbacks) ? err.fallbacks.map((f) => String(f?.reason || '')).join(' ') : '';
      const saturated = err?.status === 429 || err?.code === 'QUOTA_EXHAUSTED' || /429|quota atteint|temporarily overloaded|1305|rate_limit|saturé/i.test(`${msg} ${reasons}`);
      if (saturated) {
        rows.push({ name: provider, status: 'SATURÉ', http: '429', ms, detail: 'clé acceptée, service saturé' });
        return false;
      }
      const why = (reasons || msg).replace(/\s+/g, ' ').replace(/(sk|gsk|AIza)[\w-]{6,}/g, '[clé masquée]').slice(0, 160);
      rows.push({ name: provider, status: 'ÉCHEC', http: String(err?.status || '—'), ms, detail: `appel refusé ou en erreur : ${why}` });
      hardFail += 1;
      return false;
    }
  }

  console.log('Nexus live-smoke — modèles gratuits, clés utilisateur, ZDR (sauf OpenRouter :free), budget payant 0\n');
  if (apiKeys.openrouter) {
    const live = await baseDeps.freeCatalog.freeModels();
    console.log(`OpenRouter :free retenus (catalogue vivant, sans modèle « outils seulement ») : ${live.map((m) => m.id).join(', ') || 'aucun, routeur openrouter/free'}\n`);
  }

  // Sous ZDR, seuls les fournisseurs classés « zero » (IFM, Z.ai, OpenRouter) sont appelés.
  // Groq et Gemini sont « paid-only » : l'orchestrateur les refuse sans palier payant déclaré.
  // OpenRouter : modèles :free sans filtre (exception opérateur), prompt synthétique sans donnée réelle.
  const zdrCompatible = new Set(['ifm', 'zai', 'openrouter']);
  const available = [];
  for (const p of FREE_PROVIDERS) {
    if (!apiKeys[p.id]) {
      if (!staleKeys.includes(p.id)) rows.push({ name: p.id, status: 'ABSENT', http: '—', ms: 0, detail: `aucune variable ${(SMOKE_KEY_VARIABLES[p.id] || []).join(' / ')} dans la copie du box` });
      continue;
    }
    if (!zdrCompatible.has(p.id)) {
      rows.push({ name: p.id, status: 'ZDR', http: '—', ms: 0, detail: p.id === 'meta' ? 'non appelé en génération : payant et classé « collects » (ZDR non garanti), budget payant 0 — clé vérifiée par GET /v1/models seulement' : 'non appelé : classé « paid-only », incompatible ZDR sans palier payant' });
      continue;
    }
    const ok = await callPinned(p.id, p.model, { session: p.session });
    if (ok) available.push({ provider: p.id, model: p.model, free: true });
    else if (p.id === 'zai') zaiSaturated = true;
    await new Promise((r) => setTimeout(r, 400));
  }

  if (cfToken && cfAccount) {
    rows.push({
      name: 'cloudflare',
      status: 'ZDR',
      http: '—',
      ms: 0,
      detail: 'non appelé : classé « collects », incompatible ZDR (clé vérifiée à part)',
    });
  } else {
    rows.push({ name: 'cloudflare', status: 'ABSENT', http: '—', ms: 0, detail: 'pas de jeton ou d’Account ID' });
  }

  // Équipe 2 membres
  const two = available.slice(0, 2);
  await runTeamCase('équipe-2', two, baseDeps, runTeam, runOrchestrated, apiKeys, rows, (n) => { hardFail += n; });

  // Équipe @lourd : 3 fournisseurs ZDR en parallèle (IFM, Z.ai, OpenRouter).
  const three = [...available];
  if (!three.some((a) => a.provider === 'zai') && apiKeys.zai) {
    three.push({ provider: 'zai', model: 'glm-4.7-flash', free: true });
  }
  await runTeamCase('équipe-3 (@lourd)', three.slice(0, 3), baseDeps, runTeam, runOrchestrated, apiKeys, rows, (n) => { hardFail += n; }, { allowPartialIfSaturated: zaiSaturated });

  console.log(`${pad('cas', 22)} ${pad('statut', 8)} ${pad('ms', 7)} détail`);
  console.log('-'.repeat(72));
  for (const r of rows) {
    console.log(`${pad(r.name, 22)} ${pad(r.status, 8)} ${pad(r.ms, 7)} ${r.detail}`);
  }
  console.log('');
  if (staleKeys.length) {
    hardFail += staleKeys.length;
    console.log(`Clés périmées dans la copie du box : ${staleKeys.join(', ')}. Le site utilise les clés du Coffre du compte : ce n'est pas la preuve qu'elles sont mauvaises.`);
  }
  if (hardFail > 0) {
    console.log(`Échec : ${hardFail} cas bloquant(s).`);
    process.exit(1);
  }
  const sat = rows.filter((r) => r.status === 'SATURÉ').length;
  if (sat) console.log(`OK avec ${sat} service(s) saturé(s) (clé acceptée).`);
  else console.log('OK');
  process.exit(0);
}

async function runTeamCase(label, members, baseDeps, runTeam, runOrchestrated, apiKeys, rows, addFail, opts = {}) {
  const want = label.includes('3') ? 3 : 2;
  if (members.length < want) {
    rows.push({ name: label, status: 'SAUTÉ', http: '—', ms: 0, detail: `${members.length} fournisseur(s) libre(s) seulement` });
    if (want === 3 && members.length < 2) addFail(1);
    return;
  }
  const started = Date.now();
  const tasks = members.map((m, i) => ({
    id: `t${i + 1}`,
    title: `Tâche ${i + 1}`,
    prompt: `Réponds par un seul mot : pong. (tâche ${i + 1})`,
    need: 'fast',
    preferredProvider: m.provider,
  }));
  try {
    const result = await runTeam({
      tasks,
      roles: [{ id: 'worker', kind: 'worker', label: 'Équipier' }],
      allowPaid: false,
      maxParallel: members.length,
      concurrencyPerProvider: 1,
      availableProviders: members,
      runMember: async ({ prompt, provider, model }) => {
        const out = await runOrchestrated(
          {
            messages: [{ role: 'user', content: prompt }],
            subject: 'uid:live-smoke',
            provider,
            model,
            pinnedOnly: true,
            freeOnly: true,
            apiKeys,
            providerRegions,
            zeroRetentionPreference: true,
            maxOutputTokens: 256,
            ...(provider === 'ifm' ? { sessionId: 'nexus-live-smoke-team' } : {}),
          },
          baseDeps,
        );
        return { text: out.text, provider: out.provider, model: out.model };
      },
    });
    const ms = Date.now() - started;
    const okMembers = (result.results || []).filter((r) => r.status === 'done' && r.text && String(r.text).trim());
    const names = okMembers.map((r) => r.provider).join(', ') || 'aucun';
    const need = members.length;
    const distinct = new Set(okMembers.map((r) => r.provider)).size;
    if (okMembers.length === need && distinct < need && opts.allowPartialIfSaturated && distinct >= 2) {
      // Un membre saturé (ex. Z.ai 1305) a été relayé vers un autre fournisseur : équipe réelle de moins de fournisseurs, non bloquant.
      rows.push({ name: label, status: 'PARTIEL', http: '—', ms, detail: `${okMembers.length}/${need} réponses mais ${distinct} fournisseurs distincts seulement (${names}) : un membre saturé a été relayé` });
    } else if (okMembers.length === need) {
      rows.push({ name: label, status: 'OK', http: '—', ms, detail: `${okMembers.length}/${need} en parallèle (${names})` });
    } else if (okMembers.length > 0) {
      rows.push({ name: label, status: 'PARTIEL', http: '—', ms, detail: `${okMembers.length}/${need} réponses (${names})` });
      if (!opts.allowPartialIfSaturated || okMembers.length < 2) addFail(1);
    } else {
      rows.push({ name: label, status: 'ÉCHEC', http: '—', ms, detail: 'aucune réponse d’équipier' });
      addFail(1);
    }
  } catch (err) {
    rows.push({ name: label, status: 'ÉCHEC', http: String(err?.status || '—'), ms: Date.now() - started, detail: 'équipe en erreur' });
    addFail(1);
  }
}

main().catch((err) => {
  console.error('Fumée interrompue (aucun secret affiché).');
  process.exit(2);
});

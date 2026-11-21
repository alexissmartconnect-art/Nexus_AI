#!/usr/bin/env node
/**
 * Fumée réelle de l'orchestrateur serveur, modèles GRATUITS uniquement.
 *
 * Les clés viennent de /home/box/secrets/nexus.env et sont passées comme
 * clés utilisateur (apiKeys) — jamais comme serverKeys.
 * Plafond payant = 0, rétention zéro exigée, aucun secret n'est affiché.
 *
 * Usage (depuis la racine du dépôt, Node 22) :
 *   /home/box/node22/bin/node --import tsx scripts/live-smoke.mjs
 *
 * Code de sortie : 0 si tous les appels exigés ont réussi (un 429 « saturé »
 * n'est pas une clé invalide ; Cloudflare est ignoré sous ZDR, classé collects).
 * Non nul dès qu'un fournisseur attendu échoue pour une autre raison, ou
 * qu'une équipe n'a aucune réponse.
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_ENV = '/home/box/secrets/nexus.env';
const ENV_PATH = process.env.NEXUS_SECRETS_FILE || DEFAULT_ENV;

const FREE_PROVIDERS = [
  { id: 'ifm', envKeys: ['IFM_API_KEY'], model: 'IFM/K2-Horizon-375B-A23B', session: true },
  { id: 'zai', envKeys: ['ZAI_API_KEY'], model: 'glm-4.7-flash' },
  { id: 'groq', envKeys: ['GROQ_API_KEY_NEW', 'GROQ_API_KEY'], model: 'openai/gpt-oss-120b' },
  { id: 'gemini', envKeys: ['GEMINI_API_KEY', 'GEMINI_API_KEY_PASTED'], model: 'gemini-3.5-flash-lite' },
  { id: 'openrouter', envKeys: ['OPENROUTER_API_KEY_NEW', 'OPENROUTER_API_KEY'], model: 'openrouter/free' },
];

function loadEnvFile(file) {
  const out = {};
  if (!existsSync(file)) throw new Error(`Fichier de secrets introuvable.`);
  const raw = readFileSync(file, 'utf8');
  for (const line of raw.split(/\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const k = trimmed.slice(0, eq).trim();
    let v = trimmed.slice(eq + 1);
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[k] = v;
  }
  return out;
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
  const { runOrchestrated } = await import(resolve(root, 'server/ai/orchestrator.ts'));
  const { AiQuota, MemoryQuotaStore } = await import(resolve(root, 'server/ai/quota.ts'));
  const { PaidBudgetGuard, CooldownStore } = await import(resolve(root, 'server/ai/freeTier.ts'));
  const { runTeam } = await import(resolve(root, 'src/lib/heavyTeamEngine.ts'));

  const apiKeys = {};
  for (const p of FREE_PROVIDERS) {
    const name = p.envKeys.find((k) => hasKey(secrets[k]));
    if (name) apiKeys[p.id] = secrets[name].trim();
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
  };

  const rows = [];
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
      zeroRetentionPreference: true,
      maxOutputTokens: 32,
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
        detail: ok ? `${out.provider}/${out.model}` : 'réponse vide',
      });
      if (!ok) hardFail += 1;
      return ok;
    } catch (err) {
      const ms = Date.now() - started;
      const msg = String(err?.message || err);
      const saturated = err?.status === 429 || err?.code === 'QUOTA_EXHAUSTED' || /429|quota atteint|temporarily overloaded|1305|rate_limit/i.test(msg);
      if (saturated) {
        rows.push({ name: provider, status: 'SATURÉ', http: '429', ms, detail: 'clé acceptée, service saturé' });
        return false;
      }
      rows.push({ name: provider, status: 'ÉCHEC', http: String(err?.status || '—'), ms, detail: 'appel refusé ou en erreur' });
      hardFail += 1;
      return false;
    }
  }

  console.log('Nexus live-smoke — modèles gratuits, clés utilisateur, ZDR, budget payant 0\n');

  // Sous ZDR, seuls les fournisseurs classés « zero » (IFM, Z.ai, OpenRouter) sont appelés.
  // Groq et Gemini sont « paid-only » : l'orchestrateur les refuse sans palier payant déclaré.
  const zdrCompatible = new Set(['ifm', 'zai', 'openrouter']);
  const available = [];
  for (const p of FREE_PROVIDERS) {
    if (!apiKeys[p.id]) {
      rows.push({ name: p.id, status: 'ABSENT', http: '—', ms: 0, detail: 'pas de clé dans le coffre' });
      continue;
    }
    if (!zdrCompatible.has(p.id)) {
      rows.push({ name: p.id, status: 'ZDR', http: '—', ms: 0, detail: 'non appelé : classé « paid-only », incompatible ZDR sans palier payant' });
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
            zeroRetentionPreference: true,
            maxOutputTokens: 32,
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
    if (okMembers.length === need) {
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

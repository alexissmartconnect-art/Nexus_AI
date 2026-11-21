#!/usr/bin/env node
/**
 * Essai réel Wild Card 3D (1 personnage fictif + 1 historique).
 * Clés lues dans /home/box/secrets/nexus.env, passées comme apiKeys utilisateur.
 * Jamais de serverKeys, jamais d'affichage de secret, palier payant 0, ZDR.
 *
 *   /home/box/node22/bin/node --import tsx scripts/wildcard-live.mjs
 */
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENV_PATH = process.env.NEXUS_SECRETS_FILE || '/home/box/secrets/nexus.env';

const PROVIDERS = [
  { id: 'ifm', envKeys: ['IFM_API_KEY'] },
  { id: 'zai', envKeys: ['ZAI_API_KEY'] },
  { id: 'groq', envKeys: ['GROQ_API_KEY_NEW', 'GROQ_API_KEY'] },
  { id: 'gemini', envKeys: ['GEMINI_API_KEY', 'GEMINI_API_KEY_PASTED'] },
  { id: 'openrouter', envKeys: ['OPENROUTER_API_KEY_NEW', 'OPENROUTER_API_KEY'] },
];

function loadEnvFile(file) {
  const out = {};
  if (!existsSync(file)) throw new Error('Fichier de secrets introuvable.');
  for (const line of readFileSync(file, 'utf8').split(/\n/)) {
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

async function main() {
  const secrets = loadEnvFile(ENV_PATH);
  const { runWildcardEngine } = await import(resolve(root, 'server/wildcard/engine.ts'));
  const { AiQuota, MemoryQuotaStore } = await import(resolve(root, 'server/ai/quota.ts'));
  const { PaidBudgetGuard, CooldownStore } = await import(resolve(root, 'server/ai/freeTier.ts'));

  const apiKeys = {};
  for (const p of PROVIDERS) {
    const name = p.envKeys.find((k) => hasKey(secrets[k]));
    if (name) apiKeys[p.id] = secrets[name].trim();
  }

  const env = { AI_ZDR_MODE: 'strict', AI_PAID_BUDGET_EUR_PER_DAY: '0' };
  const deps = {
    quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 0 }),
    fetchImpl: fetch,
    timeoutMs: 60_000,
    serverKeys: {},
    env,
    cooldowns: new CooldownStore(),
    paidBudget: new PaidBudgetGuard({ dailyCapEur: 0 }),
  };

  const cases = [
    { id: 'fictional', mode: 'fictional', query: 'Lyra Voss, capitaine d’un vaisseau d’exploration indépendant au 24e siècle' },
    { id: 'historical', mode: 'historical', query: 'Ada Lovelace, mathématicienne britannique du XIXe siècle' },
  ];

  let failed = 0;
  for (const c of cases) {
    const t0 = Date.now();
    process.stdout.write(`[wildcard] ${c.id} … `);
    try {
      const result = await runWildcardEngine(
        { mode: c.mode, query: c.query, apiKeys, subject: `wildcard-live-${c.id}`, timeZone: 'Europe/Paris' },
        deps,
      );
      const ms = Date.now() - t0;
      if (result.kind === 'candidates') {
        console.log(`CANDIDATS ${result.candidates.length} (${ms} ms)`);
        writeFileSync(`/tmp/wildcard-live-${c.id}.json`, JSON.stringify({ kind: 'candidates', count: result.candidates.length, names: result.candidates.map((x) => x.fullName) }, null, 2));
        continue;
      }
      const p = result.profile;
      const summary = {
        kind: 'profile',
        mode: p.mode,
        isFiction: p.isFiction,
        name: p.identity.fullName.value,
        occupation: p.identity.occupation.value,
        legalKinds: p.legal.map((l) => l.kind),
        sources: p.sources.length,
        missingFields: p.missingFields.length,
        webSearchApplied: p.webSearchApplied,
        staleWarning: p.staleWarning,
        servedProvider: p.servedProvider,
        servedModel: p.servedModel,
        ms,
      };
      writeFileSync(`/tmp/wildcard-live-${c.id}.json`, JSON.stringify(summary, null, 2));
      console.log(`OK ${p.identity.fullName.value} · sources=${p.sources.length} · legal=${summary.legalKinds.join(',')} · ${ms} ms · ${p.servedProvider || '?'}`);
    } catch (err) {
      failed += 1;
      const ms = Date.now() - t0;
      const message = err instanceof Error ? err.message : 'échec';
      // Ne jamais afficher un éventuel secret éventuellement présent dans une erreur trop bavarde.
      const safe = String(message).replace(/sk-[A-Za-z0-9_-]+|AIza[A-Za-z0-9_-]+|key-[A-Za-z0-9_-]+/g, '[redacted]');
      console.log(`ÉCHEC (${ms} ms) ${safe}`);
    }
  }
  if (failed) process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : 'échec');
  process.exit(1);
});

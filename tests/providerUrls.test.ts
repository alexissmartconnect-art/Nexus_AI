/**
 * Garde-fou des URLs fournisseurs : le registre (src/lib/providerUrls.ts) est la SEULE source de vérité.
 * Échoue si une URL n'est pas en https, si un littéral d'hôte d'API diverge du registre (autre chemin/version),
 * si un hôte d'API manque à l'allowlist SSRF, ou si un ancien lien de console obsolète réapparaît.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PROVIDER_URLS,
  NOT_YET_INTEGRATED_REGIONAL_PROVIDERS,
  STALE_KEY_URLS,
  allProviderApiHosts,
  providerHostPairs,
  listProviderRegions,
  healKeyUrl,
  providerKeyUrl,
} from '../src/lib/providerUrls';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    if (e === 'node_modules' || e === 'dist' || e.startsWith('.')) continue;
    const full = join(dir, e);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(e)) out.push(full);
  }
  return out;
}

/** Fichiers où des URLs d'API apparaissent en exemples de code (curl/SDK à copier-coller) ou en commentaire. */
const SAMPLE_FILES = new Set([
  'src/components/studio/GoogleStudioStructuredPromptView.tsx',
  'src/components/studio/AgnesCapacitiesView.tsx',
  'src/lib/hostingerNextPhpGenerator.ts',
  'src/components/UsageGuideChatModal.tsx',
  'src/lib/providerUrls.ts',
  'server/ai/whisper.ts',
]);

/** Hôtes dont le site web et l'API partagent le domaine. */
const WEB_AND_API_HOSTS = new Set(['openrouter.ai']);

function allRegistryUrls(): string[] {
  const urls: string[] = [];
  for (const spec of Object.values(PROVIDER_URLS) as any[]) {
    for (const k of ['apiBase', 'keyUrl', 'docsUrl', 'pricingUrl']) if (spec[k]) urls.push(spec[k]);
    for (const r of Object.values(spec.regions ?? {}) as any[]) urls.push(r.apiBase, r.consoleUrl, ...(r.probeUrl ? [r.probeUrl] : []));
  }
  for (const p of Object.values(NOT_YET_INTEGRATED_REGIONAL_PROVIDERS) as any[]) {
    for (const r of Object.values(p) as any[]) urls.push(...Object.values(r).filter((v): v is string => typeof v === 'string' && v.startsWith('http')));
  }
  return urls;
}

describe('registre des URLs fournisseurs', () => {
  it('toutes les URLs du registre sont en https, sans identifiants ni espaces', () => {
    for (const u of allRegistryUrls()) {
      assert.ok(u.startsWith('https://'), `URL non https : ${u}`);
      assert.doesNotMatch(u, /\s|@/, `URL suspecte : ${u}`);
      assert.doesNotThrow(() => new URL(u.replace('{workspaceId}', 'ws')), `URL invalide : ${u}`);
    }
  });

  it("ne contient aucun lien de console connu comme obsolète", () => {
    const stale = new Set(STALE_KEY_URLS.map((u) => u.replace(/\/+$/, '')));
    for (const u of allRegistryUrls()) assert.ok(!stale.has(u.replace(/\/+$/, '')), `lien obsolète dans le registre : ${u}`);
  });

  it("les hôtes d'API du registre sont tous couverts par l'allowlist SSRF de server.ts", () => {
    const hosts = allProviderApiHosts();
    const serverSrc = readFileSync(join(root, 'server.ts'), 'utf8');
    assert.match(serverSrc, /allProviderApiHosts\(\)/, 'server.ts doit dériver APPROVED_AI_PROVIDERS du registre');
    for (const [host] of providerHostPairs()) {
      const covered = hosts.exact.includes(host) || hosts.suffixes.some((s) => host === s || host.endsWith(`.${s}`));
      assert.ok(covered, `hôte absent de l'allowlist : ${host}`);
    }
  });

  it("aucun littéral d'API divergent du registre dans le code (chemin/version/hôte identiques ou en exemple documenté)", () => {
    const bases = new Map<string, string[]>();
    for (const spec of Object.values(PROVIDER_URLS) as any[]) {
      const list = [spec.apiBase, ...Object.values(spec.regions ?? {}).map((r: any) => r.apiBase)];
      for (const b of list) {
        const u = new URL(b.replace('{workspaceId}', 'workspace'));
        const host = u.hostname.replace(/^workspace\./, '');
        bases.set(host, [...(bases.get(host) ?? []), `${u.origin.replace('workspace.', '')}${u.pathname}`.replace(/\/+$/, '')]);
      }
    }
    const offenders: string[] = [];
    const re = /https?:\/\/([a-z0-9.-]+)(\/[^\s'"`)<>\\]*)?/gi;
    for (const file of [...walk(join(root, 'src')), ...walk(join(root, 'server')), join(root, 'server.ts')]) {
      const rel = relative(root, file).replace(/\\/g, '/');
      if (SAMPLE_FILES.has(rel)) continue;
      const lines = readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
        for (const m of line.matchAll(re)) {
          const host = m[1].toLowerCase();
          const candidates = bases.get(host);
          if (!candidates) continue;
          // Hôtes qui servent aussi un site web (pages /keys, /models…) : seul le chemin /api est une URL d'API.
          if (WEB_AND_API_HOSTS.has(host) && !(m[2] ?? '').startsWith('/api')) continue;
          if (m[0].startsWith('http://')) offenders.push(`${rel}:${i + 1} http non sécurisé ${m[0]}`);
          const full = `https://${host}${m[2] ?? ''}`;
          const ok = candidates.some((b) => full.startsWith(b) || b.startsWith(full.replace(/\/+$/, '')));
          if (!ok) offenders.push(`${rel}:${i + 1} ${m[0]} ≠ ${candidates.join(' | ')}`);
        }
      });
    }
    assert.deepEqual(offenders, [], `littéraux d'API divergents :\n${offenders.join('\n')}`);
  });

  it("aucune URL de console obsolète ni hôte MiniMax non documenté n'est codé en dur", () => {
    const banned = [
      'console.anthropic.com/settings/keys',
      'dashscope.console.aliyun.com',
      'krea.ai/app/api/tokens',
      'api.minimax.chat',
      'api.agnes-ai.com',
      "'https://agnes-ai.com/'",
    ];
    const offenders: string[] = [];
    for (const file of [...walk(join(root, 'src')), ...walk(join(root, 'server')), join(root, 'server.ts')]) {
      const rel = relative(root, file).replace(/\\/g, '/');
      if (rel === 'src/lib/providerUrls.ts') continue;
      const txt = readFileSync(file, 'utf8');
      for (const b of banned) if (txt.includes(b)) offenders.push(`${rel} contient ${b}`);
    }
    assert.deepEqual(offenders, []);
  });

  it('chaque région déclare une console distincte et une base https', () => {
    for (const id of ['qwen', 'minimax']) {
      const regions = listProviderRegions(id);
      assert.ok(regions.length >= 2, `${id} doit proposer plusieurs régions`);
      assert.equal(new Set(regions.map((r) => r.consoleUrl)).size, regions.length, `consoles identiques pour ${id}`);
    }
  });

  it('healKeyUrl remplace un ancien lien enregistré dans le coffre mais garde un lien personnalisé', () => {
    assert.equal(healKeyUrl('anthropic', 'https://console.anthropic.com/settings/keys'), providerKeyUrl('anthropic'));
    assert.equal(healKeyUrl('agnes', 'https://agnes-ai.com/'), providerKeyUrl('agnes'));
    assert.equal(healKeyUrl('qwen', 'https://dashscope.console.aliyun.com/', 'china'), providerKeyUrl('qwen', 'china'));
    assert.equal(healKeyUrl('groq', ''), providerKeyUrl('groq'));
    assert.equal(healKeyUrl('groq', 'https://example.org/my-proxy'), 'https://example.org/my-proxy');
  });
});

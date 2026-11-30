import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { MASTER_MODELS_CATALOG } from '../src/lib/pricing';
import { VERIFIED_MODELS_REGISTRY } from '../src/lib/aiRouter/capabilityRegistry';
import { DEAD_MODEL_REDIRECTS, inferProviderFromModelId } from '../src/lib/modelDefaults';

const ids = MASTER_MODELS_CATALOG.map((m) => m.id);

describe('Catalogue client des modèles', () => {
  it('ne contient aucun modèle mort et aucun doublon', () => {
    const dead = ids.filter((id) => Object.prototype.hasOwnProperty.call(DEAD_MODEL_REDIRECTS, id.toLowerCase()));
    assert.deepEqual(dead, []);
    assert.equal(new Set(ids).size, ids.length, 'identifiants dupliqués');
    assert.deepEqual(Object.keys(VERIFIED_MODELS_REGISTRY).filter((k) => DEAD_MODEL_REDIRECTS[k.toLowerCase()]), []);
  });

  it('contient les modèles vérifiés par les tests réels', () => {
    for (const id of [
      'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'qwen3.8-flash',
      'groq/openai/gpt-oss-120b', 'groq/openai/gpt-oss-20b', 'agnes/agnes-3.0-flash', 'openrouter/openai/gpt-4o-mini',
    ]) assert.ok(ids.includes(id), `${id} manquant`);
  });

  it('openai/gpt-oss-20b n’est plus déduit comme OpenAI (« Clé OpenAI manquante »)', () => {
    assert.equal(inferProviderFromModelId('openai/gpt-oss-20b'), 'groq');
    assert.equal(inferProviderFromModelId('openai/gpt-4o-mini'), 'openrouter');
    assert.equal(inferProviderFromModelId('openrouter/openai/gpt-oss-20b'), 'openrouter');
    for (const m of MASTER_MODELS_CATALOG) {
      if (m.id.startsWith('openrouter/')) assert.equal(m.provider, 'openrouter', m.id);
    }
  });

  it('aucun identifiant mort ne subsiste en dur dans le code client (hors table de redirection)', () => {
    // gemini-3.8-flash / 3.7-flash / 3.1-flash-lite : de nouveau en service (appels réels du 30/11/2026), retirés de la liste.
    const dead = /llama-3\.3-70b-versatile|llama-3\.1-8b-instant|mixtral-8x7b-32768|claude-3\.7-sonnet|deepseek-r1|llama-3\.3-70b-instruct:free|agnes-2\.0-flash|agnes-1\.5-flash/;
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir)) {
        const p = join(dir, e);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(e) && !p.endsWith('modelDefaults.ts') && !p.endsWith('orchestratorEngine.ts')) {
          if (dead.test(readFileSync(p, 'utf8'))) offenders.push(p);
        }
      }
    };
    walk('src');
    assert.deepEqual(offenders, []);
  });
});

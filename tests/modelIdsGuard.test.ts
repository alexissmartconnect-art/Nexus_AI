/**
 * Garde-fou : tout identifiant de modèle codé en dur doit être
 *  - présent dans le snapshot des catalogues /models vérifiés (src/data/modelCatalogSnapshot.json), ou
 *  - explicitement non vérifiable (pas de clé) / simple motif de reconnaissance.
 * Un modèle retiré (clé de DEAD_MODEL_REDIRECTS) n'a le droit d'exister QUE dans les tables de redirection.
 * Pour rafraîchir : npx tsx scripts/verify-model-catalogs.ts --env-file <env> --write-snapshot
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { bareModelId, scanHardcodedModelIds } from '../scripts/lib/modelIdScan';
import { DEAD_MODEL_REDIRECTS, redirectDeadModel } from '../src/lib/modelDefaults';
import { redirectDeadModelsInBody } from '../server/ai/deadModelMiddleware';

const root = resolve(import.meta.dirname ?? __dirname, '..');
const snap = JSON.parse(readFileSync(join(root, 'src/data/modelCatalogSnapshot.json'), 'utf8'));
const known = new Set<string>([...snap.live, ...snap.unverifiable.ids, ...snap.matchers.ids]);
const isKnown = (id: string) => known.has(id) || known.has(bareModelId(id));

describe('identifiants de modèle codés en dur', () => {
  const hits = scanHardcodedModelIds(root);

  it('le scanner trouve bien des identifiants', () => {
    assert.ok(hits.length > 30);
  });

  it('aucun identifiant inconnu du catalogue de référence', () => {
    const bad = hits.filter((h) => !isKnown(h.id)).map((h) => `${h.id} (${h.file}:${h.line})`);
    assert.deepEqual(bad, [], 'Modèle absent du snapshot : vérifie /models puis --write-snapshot, ou ajoute une redirection');
  });

  it('aucun modèle retiré hors des tables de redirection', () => {
    const dead = hits.filter((h) => h.id in DEAD_MODEL_REDIRECTS && !snap.matchers.ids.includes(h.id));
    assert.deepEqual(dead.map((h) => `${h.id} (${h.file}:${h.line})`), []);
  });

  it('chaque redirection pointe vers un modèle vivant (pas de chaîne vers un mort)', () => {
    for (const [from, to] of Object.entries(DEAD_MODEL_REDIRECTS)) {
      assert.ok(!(to in DEAD_MODEL_REDIRECTS), `${from} → ${to} est lui-même retiré`);
      assert.equal(redirectDeadModel(from), to);
    }
  });
});

describe('middleware des routes directes', () => {
  it('réécrit model et listes de repli', () => {
    const body = { model: 'qwen-turbo', fallbackModels: ['openrouter/openai/o3-mini', 'gpt-4o'] };
    const changes = redirectDeadModelsInBody(body);
    assert.equal(body.model, 'qwen-flash');
    assert.equal(body.fallbackModels[0], 'openrouter/openai/gpt-5-nano');
    assert.equal(body.fallbackModels[1], 'gpt-4o');
    assert.equal(changes.length, 2);
  });
  it('ignore les corps non objets', () => {
    assert.deepEqual(redirectDeadModelsInBody(null), []);
    assert.deepEqual(redirectDeadModelsInBody(['x']), []);
  });
});

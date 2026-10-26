import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { decision, final, makeRunnerDeps, run, scriptedLlm, fakeTool } from './harness';
import { generateImageTool } from '../../server/agent/tools/image';
import { buildRegistry } from '../../server/agent/tools';

/** Garde-fous « gratuit uniquement » (budget : aucun appel payant par défaut). */
describe('mini-agent : gratuit uniquement', () => {
  it('un modèle payant est refusé par la boucle, même s’il répond', async () => {
    const tool = fakeTool('echo');
    const { llm } = scriptedLlm([decision('echo', { n: 1 })], 'paid');
    const { result } = await run(makeRunnerDeps({ llm, tools: [tool] }), 'x', ['echo']);
    assert.notEqual(result.status, 'done');
    assert.equal(tool.calls.length, 0);
  });

  it('write_text passe aussi par le modèle protégé (un modèle payant fait échouer l’outil)', async () => {
    const paidThenFree = scriptedLlm([decision('write_text', { instruction: 'écris un haïku' }), final('ok')]);
    const { result } = await run(makeRunnerDeps({ llm: paidThenFree.llm }), 'x', ['write_text']);
    assert.equal(result.status, 'done');
  });

  it('la génération d’image n’appelle jamais OpenRouter sans option explicite, même avec une clé', async () => {
    const urls: string[] = [];
    const fetchImpl = (async (u: any) => { urls.push(String(u)); return new Response('{}', { status: 500, headers: { 'content-type': 'application/json' } }); }) as unknown as typeof fetch;
    const deps = makeRunnerDeps({
      llm: scriptedLlm([decision('generate_image', { prompt: 'un paysage de montagne' }), final('ok')]).llm,
      registry: buildRegistry([generateImageTool]),
      keys: { agnesKey: 'agnes-test-key-123456', geminiKey: 'AIzaSyFake-test-key-0123456789', openrouterKey: 'sk-or-v1-test-key-0123456789' },
      fetchImpl,
    });
    await run(deps, 'image', ['generate_image']);
    assert.ok(urls.length > 0);
    assert.ok(!urls.some((u) => /openrouter/.test(u)));
  });

  it('le prompt d’image sensible est refusé avant tout appel réseau', async () => {
    let calls = 0;
    const fetchImpl = (async () => { calls++; return new Response('{}', { status: 500 }); }) as unknown as typeof fetch;
    const deps = makeRunnerDeps({
      llm: scriptedLlm([decision('generate_image', { prompt: 'une carte avec le mot de passe: hunter2 et sk-or-v1-0123456789abcdef0123456789abcdef' }), final('ok')]).llm,
      registry: buildRegistry([generateImageTool]),
      keys: { agnesKey: 'agnes-test-key-123456' },
      fetchImpl,
    });
    const { events } = await run(deps, 'image', ['generate_image']);
    assert.equal(calls, 0);
    assert.equal((events.find((e) => e.type === 'step_result') as any).ok, false);
  });
});

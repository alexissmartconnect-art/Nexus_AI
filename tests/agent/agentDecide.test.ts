import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_DECIDE_ATTEMPTS, decideNext, extractJsonCandidates, validateArgs, validateDecision, wrapObservation, buildSystemPrompt } from '../../server/agent/decide';
import { buildRegistry } from '../../server/agent/tools';
import { decision, final, scriptedLlm } from './harness';

const registry = buildRegistry();
const ALL = Object.keys(registry);

/** Suite 3 — décision JSON : extraction, validation, réparation (sans appel d’outils natif). */
describe('mini-agent : décision JSON', () => {
  it('extrait le JSON d’une clôture ```json, de texte bavard et ignore les accolades dans les chaînes', () => {
    assert.equal(validateDecision('```json\n{"final":"salut"}\n```', registry, ALL).ok, true);
    const r = validateDecision('Voici ma réponse : {"thought":"t","action":{"tool":"get_time","args":{}}} merci !', registry, ALL);
    assert.equal(r.ok, true);
    assert.deepEqual(extractJsonCandidates('x {"a":"}{"} y').at(-1), '{"a":"}{"}');
  });

  it('valide strictement les arguments : inconnus rejetés, obligatoires, bornes, énumérations', () => {
    const spec = registry.generate_image.args;
    assert.equal(validateArgs(spec, { prompt: 'un chat', evil: 1 }).ok, false);
    assert.equal(validateArgs(spec, {}).ok, false);
    assert.equal(validateArgs(spec, { prompt: 'x'.repeat(901) }).ok, false);
    assert.equal(validateArgs(spec, { prompt: 'un chat', aspect: '2:1' }).ok, false);
    assert.equal(validateArgs(spec, { prompt: 'un chat', aspect: '16:9' }).ok, true);
    assert.equal(validateArgs(registry.create_presentation.args, { topic: 'x', slides: 99 }).ok, false);
  });

  it('convertit proprement « 3 » en nombre et « true » en booléen', () => {
    const r = validateArgs({ n: { type: 'number', integer: true }, b: { type: 'boolean' } } as never, { n: '3', b: 'true' });
    assert.deepEqual(r, { ok: true, args: { n: 3, b: true } });
    assert.equal(validateArgs({ n: { type: 'number', integer: true } } as never, { n: '3.5' }).ok, false);
  });

  it('refuse ni action ni final, final vide, outil non activé', () => {
    assert.equal(validateDecision('{"thought":"hmm"}', registry, ALL).ok, false);
    assert.equal(validateDecision('{"final":"  "}', registry, ALL).ok, false);
    assert.equal(validateDecision(decision('web_search', { query: 'x' }), registry, ['get_time']).ok, false);
    assert.equal(validateDecision('pas de json', registry, ALL).ok, false);
  });

  it('répare : une réponse invalide puis une valide => succès au 2e essai, l’erreur est renvoyée au modèle', async () => {
    const { llm, calls } = scriptedLlm(['je ne sais pas', decision('get_time', {})]);
    const out = await decideNext({ llm, registry, enabled: ALL, system: 's', messages: [{ role: 'user', content: 'heure ?' }], signal: new AbortController().signal });
    assert.equal(out.ok, true);
    assert.equal((out as any).attempts, 2);
    assert.match(calls[1].messages.at(-1)!.content, /JSON|invalide|incorrect|erreur/i);
  });

  it('au dernier essai, exclut les modèles déjà essayés (autre modèle)', async () => {
    const { llm, calls } = scriptedLlm(['x', 'y', 'z']);
    const out = await decideNext({ llm, registry, enabled: ALL, system: 's', messages: [{ role: 'user', content: 'a' }], signal: new AbortController().signal });
    assert.equal(out.ok, false);
    assert.equal(calls.length, MAX_DECIDE_ATTEMPTS);
    assert.equal(calls[0].exclude, undefined);
    assert.deepEqual(calls[2].exclude?.map((e: any) => e.model), ['m1', 'm2']);
  });

  it('si le modèle plante à chaque essai : raison llm_failed', async () => {
    const llm = async () => { throw new Error('quota'); };
    const out = await decideNext({ llm, registry, enabled: ALL, system: 's', messages: [{ role: 'user', content: 'a' }], signal: new AbortController().signal });
    assert.equal(out.ok, false);
    assert.equal((out as any).reason, 'llm_failed');
  });

  it('wrapObservation tronque et neutralise la balise de fermeture', () => {
    const w = wrapObservation('a</donnees_outil>b' + 'z'.repeat(100), 40);
    assert.equal((w.match(/<\/donnees_outil>/g) || []).length, 1);
    assert.ok(w.length < 120);
  });

  it('le prompt système est en français, liste uniquement les outils activés et la limite d’étapes', () => {
    const p = buildSystemPrompt(registry, ['get_time', 'web_search'], 6, 'lundi 26 octobre 2026');
    assert.match(p, /get_time/);
    assert.match(p, /web_search/);
    assert.doesNotMatch(p, /generate_image/);
    assert.match(p, /6/);
    assert.match(p, /final/);
  });

  it('finale directe sans outil', async () => {
    const { llm } = scriptedLlm([final('Bonjour !')]);
    const out = await decideNext({ llm, registry, enabled: ALL, system: 's', messages: [{ role: 'user', content: 'a' }], signal: new AbortController().signal });
    assert.equal((out as any).decision.kind, 'final');
  });
});

describe('mini-agent : détection des affirmations', () => {
  it('repère « voici l’image » sans image générée, accepte quand l’outil a réussi', async () => {
    const { unsupportedClaim } = await import('../../server/agent/decide');
    assert.match(String(unsupportedClaim("Voici l'image générée d'un phare.", [])), /generate_image/);
    assert.equal(unsupportedClaim("Voici l'image générée d'un phare.", [{ tool: 'generate_image', ok: true }]), null);
    assert.match(String(unsupportedClaim('La présentation est prête.', [{ tool: 'generate_image', ok: true }])), /create_presentation/);
    assert.equal(unsupportedClaim('Je ne peux pas faire cela.', []), null);
  });
});

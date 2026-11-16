/** Outils navigateur de l'agent : exposition conditionnelle, arguments et exécution réelle. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_TOOLS, buildRegistry } from '../../server/agent/tools';
import { browserAgentTools, describeSnapshot } from '../../server/agent/tools/browser';
import type { ToolContext } from '../../server/agent/types';
import { SNAPSHOT, makeFakeManager, makeFakeSession } from './fakeBrowser';

const context = (over: Partial<ToolContext> = {}): ToolContext => ({
  uid: 'uid-A',
  signal: new AbortController().signal,
  keys: {},
  llm: (async () => { throw new Error('indisponible'); }) as never,
  env: {} as NodeJS.ProcessEnv,
  memory: { allowedUrls: new Set<string>(), sources: [] },
  options: { paidFallback: false, allowPublicImages: false },
  confirm: async () => false,
  now: Date.now,
  ...over,
});

describe('outils navigateur : contrat', () => {
  it('expose dix outils, tous serveur, sans confirmation systématique', () => {
    const tools = browserAgentTools(makeFakeManager());
    assert.deepEqual(tools.map((t) => t.name).sort(), [
      'browser_click',
      'browser_extract',
      'browser_fill_form',
      'browser_observe',
      'browser_open',
      'browser_press',
      'browser_screenshot',
      'browser_scroll',
      'browser_search',
      'browser_type',
    ]);
    for (const tool of tools) {
      assert.equal(tool.kind, 'server', tool.name);
      assert.equal(tool.confirm, 'never', tool.name);
      assert.ok(tool.timeoutMs > 0 && tool.timeoutMs <= 60_000, tool.name);
      const label = tool.label({});
      assert.ok(label.label.length > 0 && label.spoken.length > 0, tool.name);
      for (const [arg, spec] of Object.entries(tool.args)) {
        assert.ok(['string', 'number', 'boolean', 'enum'].includes(spec.type), `${tool.name}.${arg}`);
        assert.ok(spec.description.length > 0, `${tool.name}.${arg}`);
      }
    }
  });

  it('n’apparaît que lorsqu’un moteur est branché (jamais dans le registre par défaut)', () => {
    assert.ok(DEFAULT_TOOLS.every((t) => !t.name.startsWith('browser_')), 'aucun outil navigateur sans moteur');
    const registry = buildRegistry([...DEFAULT_TOOLS, ...browserAgentTools(makeFakeManager())]);
    assert.equal(Object.keys(registry).length, DEFAULT_TOOLS.length + 10);
    assert.equal(registry.browser_open.kind, 'server');
  });

  it('le résumé d’observation contient adresse, éléments numérotés et texte borné', () => {
    const out = describeSnapshot(SNAPSHOT, { textChars: 30, maxElements: 2 });
    assert.match(out, /Adresse : https:\/\/exemple\.fr\//);
    assert.match(out, /1\. search « Rechercher »/);
    assert.match(out, /2\. button « Valider »/);
    assert.doesNotMatch(out, /3\. link/);
    assert.ok(out.length < 1200);
  });
});

describe('outils navigateur : exécution', () => {
  it('browser_fill_form remplit les champs et refuse des valeurs illisibles', async () => {
    const fake = makeFakeSession();
    const tools = browserAgentTools(makeFakeManager(fake.session));
    const fill = tools.find((t) => t.name === 'browser_fill_form')!;
    const ok = await fill.run!(context(), { values: JSON.stringify({ nom: 'Ada', email: 'ada@exemple.fr' }) });
    assert.equal(ok.ok, true);
    assert.match(ok.summary, /2 champ\(s\) rempli\(s\)/);
    assert.match(ok.data, /n’a PAS été envoyé/);
    assert.ok(fake.calls.some((c) => c === 'fill:nom,email'));

    const bad = await fill.run!(context(), { values: 'pas du json' });
    assert.equal(bad.ok, false);
    assert.match(bad.summary, /illisibles/);
    const empty = await fill.run!(context(), { values: '{}' });
    assert.equal(empty.ok, false);
  });

  it('ouvre une page publique et renvoie l’observation', async () => {
    const fake = makeFakeSession();
    const tools = browserAgentTools(makeFakeManager(fake.session));
    const open = tools.find((t) => t.name === 'browser_open')!;
    const out = await open.run!(context(), { url: 'https://exemple.fr/page' });
    assert.equal(out.ok, true);
    assert.match(out.data, /Adresse : https:\/\/exemple\.fr\/page/);
    assert.deepEqual(fake.calls, ['navigate:https://exemple.fr/page']);
  });

  it('refuse une adresse interne sans navigation', async () => {
    const fake = makeFakeSession();
    const tools = browserAgentTools(makeFakeManager(fake.session));
    const open = tools.find((t) => t.name === 'browser_open')!;
    for (const url of ['http://127.0.0.1:3000/', 'http://169.254.169.254/', 'file:///etc/passwd', 'une recherche libre']) {
      const out = await open.run!(context(), { url });
      assert.equal(out.ok, false, url);
    }
    assert.deepEqual(fake.calls, []);
  });

  it('la recherche passe par une page de résultats réelle', async () => {
    const fake = makeFakeSession();
    const tools = browserAgentTools(makeFakeManager(fake.session));
    const search = tools.find((t) => t.name === 'browser_search')!;
    const out = await search.run!(context(), { query: 'prix du café' });
    assert.equal(out.ok, true);
    assert.match(fake.calls[0], /^navigate:https:\/\/duckduckgo\.com\/\?/);
    assert.ok(fake.calls[0].includes(encodeURIComponent('prix du café')));
  });

  it('clic, saisie et capture passent par le pilotage de la session', async () => {
    const fake = makeFakeSession();
    const tools = browserAgentTools(makeFakeManager(fake.session));
    await tools.find((t) => t.name === 'browser_click')!.run!(context(), { ref: 3 });
    await tools.find((t) => t.name === 'browser_type')!.run!(context(), { ref: 1, text: 'bonjour', submit: true });
    const shot = await tools.find((t) => t.name === 'browser_screenshot')!.run!(context(), {});
    assert.deepEqual(fake.calls, ['act:{"type":"click","ref":3}', 'act:{"type":"type","ref":1,"text":"bonjour","submit":true}']);
    assert.equal(shot.artifact?.kind, 'image');
    assert.match((shot.artifact as { src: string }).src, /^data:image\/jpeg;base64,/);
  });

  it('une panne du moteur remonte en échec explicite (aucun faux succès)', async () => {
    const broken = {
      list: () => [] as never[],
      create: async () => { throw new Error('Aucun Chromium détecté sur le serveur.'); },
    } as unknown as Parameters<typeof browserAgentTools>[0];
    const tool = browserAgentTools(broken).find((t) => t.name === 'browser_observe')!;
    await assert.rejects(() => tool.run!(context(), {}), /Chromium/);
  });
});

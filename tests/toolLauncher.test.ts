import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { launchTool } from '../src/lib/toolLauncher';
import { SYSTEM_TOOLS_CATALOG } from '../src/lib/toolsCatalog';

describe('Lanceur honnête — contrat commun aux cinq surfaces', () => {
  for (const tool of SYSTEM_TOOLS_CATALOG) {
    test(`${tool.id} : destination canonique avant historique`, async () => {
      const calls: string[] = [];
      const result = await launchTool(tool.id, {
        onNavigate: (target) => { calls.push(`tab:${target}`); },
        onOpenJarvis: () => { calls.push('modal:orb_voice'); },
        onOpenTranscriber: () => { calls.push('modal:transcriber'); },
      }, (id) => { calls.push(`recent:${id}`); });
      assert.deepEqual(result, { ok: true, toolId: tool.id });
      assert.deepEqual(calls, [`${tool.actionType}:${tool.target}`, `recent:${tool.id}`]);
    });
  }

  for (const id of ['inconnu', '', '__proto__', 'constructor']) {
    test(`identifiant invalide ${JSON.stringify(id)} : aucune action`, async () => {
      const unexpected = () => assert.fail('aucun effet attendu');
      const result = await launchTool(id, { onNavigate: unexpected }, unexpected);
      assert.equal(result.ok, false);
    });
  }

  for (const id of ['project_auditor', 'orb_voice', 'transcriber_audio']) {
    test(`${id} sans gestionnaire : erreur explicite et aucun récent`, async () => {
      const result = await launchTool(id, {}, () => assert.fail('pas de récent'));
      assert.equal(result.ok, false);
      if (result.ok === false) assert.match(result.error, /gestionnaire absent/);
    });
  }

  for (const asyncFailure of [false, true]) {
    test(`exception ${asyncFailure ? 'asynchrone' : 'synchrone'} : cause conservée`, async () => {
      const cause = new Error('Accès refusé par le fournisseur');
      const fail = () => { throw cause; };
      const result = await launchTool('budget', {
        onNavigate: asyncFailure ? async () => fail() : fail,
      }, () => assert.fail('pas de récent'));
      assert.equal(result.ok, false);
      if (result.ok === false) {
        assert.equal(result.cause, cause);
        assert.match(result.error, /Accès refusé par le fournisseur/);
      }
    });
  }

  test('refus explicite (false) : aucun récent', async () => {
    const result = await launchTool('budget', { onNavigate: async () => false }, () => assert.fail('pas de récent'));
    assert.equal(result.ok, false);
  });

  test('attend réellement la navigation avant d’historiser', async () => {
    let accept: () => void;
    let recorded = false;
    const completion = launchTool('arena', {
      onNavigate: () => new Promise<void>((resolve) => { accept = resolve; }),
    }, () => { recorded = true; });
    await Promise.resolve();
    assert.equal(recorded, false);
    accept();
    assert.equal((await completion).ok, true);
    assert.equal(recorded, true);
  });

  test('échec du stockage après navigation : avertissement distinct, pas de faux échec de lancement', async () => {
    const result = await launchTool('arena', { onNavigate: () => true }, () => { throw new Error('QuotaExceededError'); });
    assert.equal(result.ok, true);
    if (result.ok === true) assert.match(result.warning, /historique non enregistré.*QuotaExceededError/);
  });

  test('résultat hors contrat : impossible de confirmer le lancement', async () => {
    for (const value of [null, 1, 'ok', { ok: false }]) {
      const result = await launchTool('arena', { onNavigate: (() => value) as any }, () => assert.fail('pas de récent'));
      assert.equal(result.ok, false);
      if (result.ok === false) assert.match(result.error, /réponse invalide/);
    }
  });

});

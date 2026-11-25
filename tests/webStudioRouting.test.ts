import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { routeStudioInput } from '../src/lib/webStudioFree';

/**
 * Routage studio : TOUTES les entrées du createur (onglet « Créer » + chat « Modifier »)
 * passent par la même décision pure et testée. Ces verrous garantissent qu'aucune
 * des anciennes branches mortes / incohérentes ne peut ressurgir :
 * - une URL en mode site → toujours un clonage (jamais une « création » d'une URL) ;
 * - une URL en mode appli → JAMAIS un clonage, toujours une création d'appli inspirée ;
 * - le chat avec un projet existant → modification (jamais une création silencieuse) ;
 * - sans projet (starter) → création, quel que soit le mode.
 */
describe('Routage studio : une décision unique pour Créer + chat', () => {
  it('texte vide ou absent → noop (aucune entrée ne déclenche d\'action)', () => {
    for (const entry of ['create', 'chat'] as const) {
      assert.deepEqual(routeStudioInput('', { kind: 'site', hasProject: true, entry }), { action: 'noop' });
      assert.deepEqual(routeStudioInput('   ', { kind: 'app', hasProject: false, entry }), { action: 'noop' });
    }
    assert.deepEqual(routeStudioInput(undefined as unknown as string, { kind: 'site', hasProject: false, entry: 'chat' }), { action: 'noop' });
  });

  it('site : une URL → clonage, que ce soit l\'onglet Créer ou le chat, projet vide ou non', () => {
    assert.deepEqual(
      routeStudioInput('https://stripe.com', { kind: 'site', hasProject: false, entry: 'create' }),
      { action: 'clone-site', url: 'https://stripe.com/', extra: '' },
    );
    assert.deepEqual(
      routeStudioInput('https://stripe.com', { kind: 'site', hasProject: true, entry: 'chat' }),
      { action: 'clone-site', url: 'https://stripe.com/', extra: '' },
    );
  });

  it('site : URL avec consignes → clonage + extra (les consignes voyagent avec l\'URL)', () => {
    assert.deepEqual(
      routeStudioInput('cloner https://stripe.com en mode sombre', { kind: 'site', hasProject: true, entry: 'chat' }),
      { action: 'clone-site', url: 'https://stripe.com/', extra: 'en mode sombre' },
    );
  });

  it('site : texte sans projet → création, quel que soit l\'entrée', () => {
    for (const entry of ['create', 'chat'] as const) {
      assert.deepEqual(
        routeStudioInput('site vitrine pour mon café', { kind: 'site', hasProject: false, entry }),
        { action: 'create-site', prompt: 'site vitrine pour mon café' },
      );
    }
  });

  it('site : texte avec projet → modification dans le chat ; l\'onglet Créer reste une création', () => {
    assert.deepEqual(
      routeStudioInput('ajoute un bouton de contact', { kind: 'site', hasProject: true, entry: 'chat' }),
      { action: 'edit-site', text: 'ajoute un bouton de contact' },
    );
    assert.deepEqual(
      routeStudioInput('un site de boulangerie', { kind: 'site', hasProject: true, entry: 'create' }),
      { action: 'create-site', prompt: 'un site de boulangerie' },
    );
  });

  it('appli : une URL n\'est JAMAIS clonée → elle inspire une nouvelle appli (prompt explicite)', () => {
    const r = routeStudioInput('https://stripe.com', { kind: 'app', hasProject: false, entry: 'chat' });
    assert.equal(r.action, 'create-app');
    if (r.action === 'create-app') assert.match(r.prompt, /inspirée du site https:\/\/stripe\.com\//);

    const r2 = routeStudioInput('cloner https://stripe.com en mode sombre', { kind: 'app', hasProject: true, entry: 'create' });
    assert.equal(r2.action, 'create-app');
    if (r2.action === 'create-app') {
      assert.match(r2.prompt, /inspirée du site https:\/\/stripe\.com\//);
      assert.match(r2.prompt, /en mode sombre/);
    }

    // Même règle avec un domaine nu.
    const r3 = routeStudioInput('linear.app', { kind: 'app', hasProject: false, entry: 'chat' });
    assert.equal(r3.action, 'create-app');
    if (r3.action === 'create-app') assert.match(r3.prompt, /https:\/\/linear\.app\//);
  });

  it('appli : texte → création (onglet Créer, chat sans projet) ; itération (chat avec appli existante)', () => {
    for (const entry of ['create', 'chat'] as const) {
      assert.deepEqual(
        routeStudioInput('appli de notes avec étiquettes', { kind: 'app', hasProject: false, entry }),
        { action: 'create-app', prompt: 'appli de notes avec étiquettes' },
      );
    }
    assert.deepEqual(
      routeStudioInput('rend le thème plus sombre', { kind: 'app', hasProject: true, entry: 'chat' }),
      { action: 'edit-app', text: 'rend le thème plus sombre' },
    );
    // L'onglet Créer demande toujours une nouvelle appli (le remplacement est confirmé par le composant).
    assert.deepEqual(
      routeStudioInput('une appli de budget', { kind: 'app', hasProject: true, entry: 'create' }),
      { action: 'create-app', prompt: 'une appli de budget' },
    );
  });

  it('cohérence d\'ensemble : la même phrase produit la même famille d\'actions quelle que soit l\'entrée', () => {
    const phrase = 'site de restaurant avec réservation';
    const createTab = routeStudioInput(phrase, { kind: 'site', hasProject: false, entry: 'create' }).action;
    const chatEmpty = routeStudioInput(phrase, { kind: 'site', hasProject: false, entry: 'chat' }).action;
    const chatProject = routeStudioInput(phrase, { kind: 'site', hasProject: true, entry: 'chat' }).action;
    assert.equal(createTab, 'create-site');
    assert.equal(chatEmpty, 'create-site');
    assert.equal(chatProject, 'edit-site');
  });
});

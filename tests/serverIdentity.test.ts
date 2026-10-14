import { describe, test } from 'node:test';
import assert from 'node:assert';

/**
 * Identité serveur du navigateur : le client doit fournir un Firebase ID Token
 * que le serveur peut vérifier, et rien d'autre (un e-mail dans un en-tête
 * n'est pas une preuve). `window` est simulé car le module se comporte
 * volontairement comme un no-op hors navigateur.
 */
(globalThis as any).window = {
  location: { origin: 'http://localhost:5173' },
  fetch: () => Promise.reject(new Error('fetch non attendu dans ce test')),
};

const { ID_TOKEN_HEADER, isSameOriginApiTarget, withIdTokenHeader, getServerIdToken, clearServerIdTokenCache } = await import(
  '../src/lib/serverIdentity.ts'
);

describe('Identité serveur du navigateur (x-id-token)', () => {
  test('1. Seules nos routes /api/* sont en-têtées', () => {
    assert.strictEqual(isSameOriginApiTarget('/api/gemini/chat'), true);
    assert.strictEqual(isSameOriginApiTarget('/api/credits/status'), true);
    assert.strictEqual(
      isSameOriginApiTarget('http://localhost:5173/api/proxy/chat'),
      true,
      'URL absolue same-origin avec /api/',
    );
    assert.strictEqual(isSameOriginApiTarget('https://api.openrouter.ai/v1/chat'), false, 'jamais une URL tierce');
    assert.strictEqual(isSameOriginApiTarget('https://evil.example/api/x'), false, 'jamais un autre origine');
    assert.strictEqual(isSameOriginApiTarget('/assets/index.js'), false);
    assert.strictEqual(isSameOriginApiTarget('/index.html'), false);
    assert.strictEqual(isSameOriginApiTarget('data:text/html,ok'), false);
    assert.strictEqual(isSameOriginApiTarget('blob:http://localhost:5173/xyz'), false);
    assert.strictEqual(isSameOriginApiTarget(''), false);
  });

  test('2. Le jeton est ajouté, sans écraser les en-têtes existants', () => {
    const out = withIdTokenHeader('/api/gemini/chat', { headers: { 'Content-Type': 'application/json' } }, 'JETON');
    const headers = new Headers((out.init as RequestInit).headers);
    assert.strictEqual(headers.get(ID_TOKEN_HEADER), 'JETON');
    assert.strictEqual(headers.get('content-type'), 'application/json', 'Content-Type conservé');
  });

  test('3. Un x-id-token déjà présent est respecté (pas de double source)', () => {
    const out = withIdTokenHeader('/api/x', { headers: { [ID_TOKEN_HEADER]: 'EXISTANT' } }, 'NOUVEAU');
    const headers = new Headers((out.init as RequestInit).headers);
    assert.strictEqual(headers.get(ID_TOKEN_HEADER), 'EXISTANT');
  });

  test('4. Sans jeton (hors session), la requête est inchangée', () => {
    const init = { headers: { 'Content-Type': 'application/json' }, method: 'POST' };
    const out = withIdTokenHeader('/api/x', init, '');
    assert.strictEqual(out.init, init, 'la même référence : aucune réécriture');

    const out2 = withIdTokenHeader('https://api.groq.com/openai/v1/chat/completions', init, 'JETON');
    assert.strictEqual(out2.init, init, 'les appels externes ne sont jamais touchés');
  });

  test('5. Une URL non-API reçoit un traitement neutre', () => {
    const init = { headers: {} };
    const out = withIdTokenHeader('/assets/app.js', init, 'JETON');
    assert.strictEqual(out.init, init);
  });

  test('6. Lecture du jeton : jamais bloquant, jamais de fausse identité', async () => {
    clearServerIdTokenCache();
    // Aucune session Firebase dans ce contexte => chaîne vide (et non une exception).
    const token = await getServerIdToken();
    assert.strictEqual(typeof token, 'string');
    assert.strictEqual(token, '');
    // Le deuxième appel doit être résolu de la même façon (cache vide, pas de rejet).
    assert.strictEqual(await getServerIdToken(), '');
  });
});

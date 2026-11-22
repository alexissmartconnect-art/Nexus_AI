import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { JSDOM } from 'jsdom';
import React, { act, useState } from 'react';
import type { ApiKeyRecord } from '../src/types';

test('réglages Cloudflare : Account ID à côté du jeton, diagnostic explicite et persistance', async () => {
  if (!process.env.CLOUDFLARE_SETTINGS_UI_CHILD) {
    const env: NodeJS.ProcessEnv = { ...process.env, CLOUDFLARE_SETTINGS_UI_CHILD: '1' };
    delete env.NODE_TEST_CONTEXT;
    try {
      execFileSync(process.execPath, ['--require', './tests/setup/noExternalNetwork.cjs', '--import', 'tsx', '--test', '--test-force-exit', 'tests/cloudflareSettingsUi.test.tsx'], { env, timeout: 60000, stdio: 'pipe' });
    } catch (err: any) {
      throw new Error(`Échec du test UI enfant : ${String(err.stdout || '')}\n${String(err.stderr || '')}`);
    }
    return;
  }
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://nexus.example/', pretendToBeVisual: true });
  for (const key of ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'Element', 'HTMLElement', 'CustomEvent', 'IS_REACT_ACT_ENVIRONMENT']) {
    Object.defineProperty(globalThis, key, { configurable: true, value: key === 'IS_REACT_ACT_ENVIRONMENT' ? true : Reflect.get(dom.window, key) });
  }
  dom.window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as any;
  const calls: { url: string; body: any }[] = [];
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: async (url: string, init: RequestInit = {}) => {
    calls.push({ url: String(url), body: init.body ? JSON.parse(String(init.body)) : null });
    if (url === '/api/health/provider') return new Response(JSON.stringify({ ok: true, status: 'valid', message: 'Accès en lecture confirmé. Permission Write non vérifiée.' }), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url === '/api/account/state') return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
    throw new Error(`Requête inattendue : ${url}`);
  } });
  const { createRoot } = await import('react-dom/client');
  const { SettingsModal } = await import('../src/components/SettingsModal');
  const { loadLocalAccountSettings } = await import('../src/lib/accountState');
  const root = createRoot(dom.window.document.getElementById('root')!);
  const noop = () => {};
  function App() {
    const [keys, setKeys] = useState<ApiKeyRecord[]>([]);
    return <SettingsModal isOpen onClose={noop} apiKeys={keys} isVaultLocked onToggleVaultLock={noop} onOpenVaultTab={noop}
      onSaveKey={(key) => setKeys((old) => [...old.filter((k) => k.provider !== key.provider), key])}
      currentUser={{ uid: 'compte-test', email: 'test@example.invalid' } as any}
      currentProfile={{ name: 'Test', role: 'guest' } as any} onOpenProfileModal={noop} onOpenMemory={noop}
      onOpenChangelog={noop} onOpenLegal={noop} onNavigateTab={noop} />;
  }
  const doc = dom.window.document;
  const card = () => doc.querySelector('[data-testid="cloudflare-account-config"]')!.parentElement!;
  const button = (text: string) => [...card().querySelectorAll('button')].find((b) => b.textContent?.includes(text) || (text === 'Enregistrer' && b.title === 'Enregistrer cette clé dans votre profil')) as HTMLButtonElement;
  const setInput = async (input: HTMLInputElement, value: string) => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => { setter.call(input, value); input.dispatchEvent(new dom.window.Event('input', { bubbles: true })); });
  };
  const account = '0123456789abcdef0123456789abcdef';
  const key = 'cfut_faux_jeton_pour_test_uniquement';
  try {
    await act(async () => root.render(<App />));
    const idInput = () => doc.getElementById('cloudflare-provider-account-id') as HTMLInputElement;
    assert.ok(idInput());
    const tokenInput = () => [...card().querySelectorAll('input')].find((i) => i !== idInput())!;
    await setInput(tokenInput(), key);
    await act(async () => button('Tester / Valider').click());
    assert.match(card().textContent!, /Account ID requis/);
    assert.match(card().textContent!, /La clé n’a pas été testée/);
    assert.doesNotMatch(card().textContent!, /Erreur de validation/);
    assert.equal(calls.length, 0);
    await setInput(idInput(), 'incorrect');
    await act(async () => button('Enregistrer').click());
    assert.match(card().textContent!, /32 caractères hexadécimaux/);
    assert.notEqual(loadLocalAccountSettings('compte-test').cloudflareAccountId, 'incorrect');
    await setInput(idInput(), account);
    assert.doesNotMatch(card().textContent!, /La clé n’a pas été testée/);
    await act(async () => button('Enregistrer').click());
    assert.equal(loadLocalAccountSettings('compte-test').cloudflareAccountId, account);
    assert.deepEqual(calls.filter((c) => c.url === '/api/account/state').at(-1)?.body.settings, { cloudflareAccountId: account });
    assert.equal(idInput().value, account, 'l’identifiant survit à la mise à jour des clés');
    await act(async () => button('Tester / Valider').click());
    const checks = calls.filter((c) => c.url === '/api/health/provider');
    assert.equal(checks.length, 1);
    assert.equal(checks[0].body.cloudflareAccountId, account);
    assert.equal(checks[0].body.apiKey, key);
    assert.match(card().textContent!, /Accès lecture confirmé/);
    assert.match(card().textContent!, /Permission Write non vérifiée/);
    await setInput(idInput(), '');
    assert.doesNotMatch(card().textContent!, /Accès lecture confirmé/);
    await act(async () => button('Enregistrer').click());
    assert.equal(loadLocalAccountSettings('compte-test').cloudflareAccountId, '');
    assert.deepEqual(calls.filter((c) => c.url === '/api/account/state').at(-1)?.body.settings, { cloudflareAccountId: '' });
    await act(async () => button('Tester / Valider').click());
    assert.equal(calls.filter((c) => c.url === '/api/health/provider').length, 1, 'un identifiant vide ne doit pas utiliser un ancien identifiant serveur');
    assert.match(card().textContent!, /Account ID requis/);
    const account2 = 'fedcba9876543210fedcba9876543210';
    await setInput(idInput(), account2);
    await act(async () => button('Tester / Valider').click());
    assert.equal(loadLocalAccountSettings('compte-test').cloudflareAccountId, account2, 'tester sauvegarde aussi l’identifiant pour le chat');
    assert.deepEqual(calls.filter((c) => c.url === '/api/account/state').at(-1)?.body.settings, { cloudflareAccountId: account2 });
    assert.equal(calls.filter((c) => c.url === '/api/health/provider').at(-1)?.body.cloudflareAccountId, account2);
    await act(async () => root.render(<App key="reouverture" />));
    assert.equal(idInput().value, account2, 'identifiant restauré à la réouverture');
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
  }
});

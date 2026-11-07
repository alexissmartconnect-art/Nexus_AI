import { test } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { JSDOM } from 'jsdom';
import { GithubProjectsPanel } from '../src/components/GithubProjectsPanel';

test('interface GitHub : dépôt, branche, fichier et annulation de confirmation', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost', pretendToBeVisual: true });
  const prev = { window: globalThis.window, document: globalThis.document, fetch: globalThis.fetch, navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator'), act: (globalThis as any).IS_REACT_ACT_ENVIRONMENT };
  (globalThis as any).window = dom.window; (globalThis as any).document = dom.window.document;
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  const calls: any[] = [];
  (globalThis as any).fetch = async (_url: string, init: RequestInit) => {
    const data = JSON.parse(String(init.body)); calls.push(data);
    const result: Record<string, unknown> = {
      github_list_repos: [{ repo: 'alice/site', private: true, default_branch: 'main' }],
      github_list_branches: [{ name: 'main', protected: true }, { name: 'feature/demo', protected: false }],
      github_update_file: { sha: 'b'.repeat(40) },
      github_read_file: data.args.path === '.' ? [{ name: 'README.md', path: 'README.md', type: 'file' }] : { path: 'README.md', sha: 'a'.repeat(40), content: 'Ancien texte\n', truncated: false },
    };
    return new Response(JSON.stringify({ ok: true, data: result[data.tool] }), { status: 200 });
  };
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(dom.window.document.getElementById('root')!);
  const click = async (name: string) => { const button = [...dom.window.document.querySelectorAll('button')].find(b => b.textContent?.includes(name)); assert.ok(button, name); await act(async () => { button.click(); await new Promise(r => setTimeout(r, 0)); }); };
  try {
    await act(async () => { root.render(<GithubProjectsPanel />); });
    await click('Charger mes dépôts'); await click('alice/site'); await click('README.md');
    assert.equal((dom.window.document.querySelector('textarea[aria-label="Contenu du fichier"]') as HTMLTextAreaElement).value, 'Ancien texte\n');
    assert.equal((dom.window.document.querySelector('select[aria-label="Branche"]') as HTMLSelectElement).value, 'main');
    const textarea = dom.window.document.querySelector('textarea')!;
    const input = dom.window.document.querySelector('input[aria-label="Message de commit"]')!;
    const setValue = (el: Element, value: string) => Object.getOwnPropertyDescriptor(el.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype, 'value')!.set!.call(el, value);
    await act(async () => { setValue(textarea, 'Nouveau'); textarea.dispatchEvent(new dom.window.Event('input', { bubbles: true })); setValue(input, 'Modifier'); input.dispatchEvent(new dom.window.Event('input', { bubbles: true })); });
    const saveButton = [...dom.window.document.querySelectorAll('button')].find(b => b.textContent?.includes('Enregistrer sur GitHub'))!;
    assert.equal(saveButton.disabled, false);
    let prompted = false; dom.window.confirm = () => { prompted = true; return false; };
    await click('Enregistrer sur GitHub');
    assert.equal(prompted, true);
    assert.ok(!calls.some(c => c.tool === 'github_update_file'));
    dom.window.confirm = () => true;
    await click('Enregistrer sur GitHub');
    const write = calls.find(c => c.tool === 'github_update_file');
    assert.equal(write.confirmed, true);
    assert.deepEqual({ repo: write.args.repo, branch: write.args.branch, sha: write.args.sha, content: write.args.content }, { repo: 'alice/site', branch: 'main', sha: 'a'.repeat(40), content: 'Nouveau' });
    assert.ok(calls.some(c => c.tool === 'github_read_file' && c.args.ref === 'main'));
  } finally {
    await act(async () => root.unmount()); dom.window.close();
    (globalThis as any).window = prev.window; (globalThis as any).document = prev.document; (globalThis as any).fetch = prev.fetch;
    if (prev.navigator) Object.defineProperty(globalThis, 'navigator', prev.navigator); else delete (globalThis as any).navigator;
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = prev.act;
  }
});

/**
 * ChatConnectorsBar — la liste des connecteurs branchés doit être visible dans le chat
 * (comme dans Arena), isolée par compte, sans jetons, et renvoyer vers la page Connecteurs.
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChatConnectorsBar } from '../src/components/chat/ChatConnectorsBar';
import { getMcpServersStorageKey } from '../src/lib/userStorageKeys';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

const GH = {
  id: 'mcp_gh',
  name: 'GitHub',
  url: 'https://api.githubcopilot.com/mcp/',
  enabled: true,
  status: 'ok',
  authToken: 'ghp_super_secret_never_show',
  tools: [
    { name: 'search_repos', readOnly: true },
    { name: 'create_issue', readOnly: false },
  ],
};

describe('ChatConnectorsBar — connecteurs visibles dans le chat', () => {
  beforeEach(() => {
    (globalThis as any).localStorage = new MemoryStorage();
  });

  it('affiche les connecteurs branchés du compte (nom + compteurs)', () => {
    localStorage.setItem(getMcpServersStorageKey('uid-alice'), JSON.stringify([GH]));
    const html = renderToStaticMarkup(<ChatConnectorsBar userId="uid-alice" />);
    assert.match(html, /GitHub/);
    assert.match(html, /1 connecteur/);
    assert.match(html, /2 outils/);
    assert.match(html, /data-testid="chat-connectors-bar"/);
  });

  it('n’affiche JAMAIS les jetons (même présents dans le cache local)', () => {
    localStorage.setItem(getMcpServersStorageKey('uid-alice'), JSON.stringify([GH]));
    const html = renderToStaticMarkup(<ChatConnectorsBar userId="uid-alice" />);
    assert.doesNotMatch(html, /ghp_super_secret_never_show/);
  });

  it('isolation stricte : ne montre pas les connecteurs d’un autre compte', () => {
    localStorage.setItem(
      getMcpServersStorageKey('uid-bob'),
      JSON.stringify([{ ...GH, id: 'mcp_bob', name: 'NotionBob' }])
    );
    const html = renderToStaticMarkup(<ChatConnectorsBar userId="uid-alice" />);
    assert.doesNotMatch(html, /NotionBob/);
  });

  it('exclut les connecteurs en pause de la liste « branchés »', () => {
    localStorage.setItem(
      getMcpServersStorageKey('uid-alice'),
      JSON.stringify([GH, { ...GH, id: 'mcp_paused', name: 'EnPause', enabled: false }])
    );
    const html = renderToStaticMarkup(<ChatConnectorsBar userId="uid-alice" />);
    assert.match(html, /GitHub/);
    assert.doesNotMatch(html, /EnPause/);
    assert.match(html, /1 connecteur/);
  });

  it('compte plusieurs connecteurs et le total d’outils', () => {
    localStorage.setItem(
      getMcpServersStorageKey('uid-alice'),
      JSON.stringify([GH, { ...GH, id: 'mcp_n', name: 'Notion', tools: [{ name: 'search_pages', readOnly: true }] }])
    );
    const html = renderToStaticMarkup(<ChatConnectorsBar userId="uid-alice" />);
    assert.match(html, /2 connecteurs/);
    assert.match(html, /3 outils/);
    assert.match(html, /Notion/);
  });
});

describe('ChatConnectorsBar — câblage (contrôle source)', () => {
  const src = fs.readFileSync('src/components/chat/ChatConnectorsBar.tsx', 'utf8');

  it('se met à jour sur cockpit_mcp_changed et au focus, et lit le serveur comme source de vérité', () => {
    assert.match(src, /cockpit_mcp_changed/);
    assert.match(src, /addEventListener\('focus'/);
    assert.match(src, /\/api\/mcp\/servers/);
  });

  it('marque les outils écriture (ambre) et rappelle la confirmation', () => {
    assert.match(src, /readOnly === false/);
    assert.match(src, /demandent toujours votre accord/);
  });

  it('renvoie vers la page Connecteurs pour gérer / connecter', () => {
    assert.match(src, /onNavigateTab\('connecteurs'\)/);
  });

  it('le panneau Connecteurs prévient le chat après chaque changement', () => {
    const panel = fs.readFileSync('src/components/McpConnectorsPanel.tsx', 'utf8');
    assert.match(panel, /dispatchEvent\(new CustomEvent\('cockpit_mcp_changed'\)\)/);
  });

  it('le chat monte bien la barre au-dessus de la zone de saisie', () => {
    const view = fs.readFileSync('src/components/OrchestratorView.tsx', 'utf8');
    assert.match(view, /<ChatConnectorsBar userId=\{userId\} onNavigateTab=\{onNavigateTab\} \/>/);
  });
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PROMPTS } from '../src/data/defaultData';
import { MEDIA_MUSIC_CARDS } from '../src/data/mediaPromptCards';
import {
  promptFunctionKey, promptTextSimilarity, migrateDuplicatePrompts, withDefaultPrompts, type PromptWithTime,
} from '../src/lib/workspaceSync';

// La carte musique unique (Suno/Udio) : un seul preset, plus de doublons à exclure.
const MUSIC = new Set(['p_music_unified']);

describe('Bibliothèque : une seule carte par fonction', () => {
  it('aucun titre-fonction en double parmi les cartes par défaut', () => {
    const keys = DEFAULT_PROMPTS.map((p) => promptFunctionKey(p.title));
    assert.equal(new Set(keys).size, keys.length);
  });
  it('aucune paire de cartes (hors carte musique) au texte proche', () => {
    const list = DEFAULT_PROMPTS.filter((p) => !MUSIC.has(p.id));
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const s = promptTextSimilarity(list[i].text, list[j].text);
        assert.ok(s < 0.5, `${list[i].id} ~ ${list[j].id} (${s.toFixed(2)})`);
      }
  });
  it('une seule carte vidéo, une seule carte musique', () => {
    assert.deepEqual(DEFAULT_PROMPTS.filter((p) => p.cat === 'video' || p.cat === 'wangp').map((p) => p.id), ['p_video_unified']);
    assert.deepEqual(MEDIA_MUSIC_CARDS.map((c) => c.id), ['p_music_unified']);
    assert.deepEqual(DEFAULT_PROMPTS.filter((p) => p.cat === 'musique').map((p) => p.id), ['p_music_unified']);
  });
});

describe('Migration des prompts persistés', () => {
  const d = DEFAULT_PROMPTS;
  const audit = d.find((p) => p.id === 'p1')!;
  it('copie perso d’une carte par défaut (titre « (copie) » ou texte retouché) → supprimée', () => {
    const custom: PromptWithTime[] = [
      { ...audit, id: 'prompt_1', title: 'Audit & Refactoring Senior (copie)', isCustom: true, updatedAt: 1 },
      { ...audit, id: 'prompt_2', title: 'Mon audit', text: audit.text + ' Merci.', isCustom: true, updatedAt: 2 },
      { id: 'p_ltx_tiktok_15s', cat: 'video', title: 'old', text: 'x', updatedAt: 3 } as PromptWithTime,
    ];
    assert.deepEqual(migrateDuplicatePrompts(d, custom.slice(0, 2)), []);
    assert.ok(!withDefaultPrompts(d, custom).some((p) => p.id.startsWith('prompt_') || p.id === 'p_ltx_tiktok_15s'));
  });
  it('plusieurs copies perso de la même fonction → la plus récente seulement ; contenus différents gardés', () => {
    const base = 'Rédige une fiche produit Shopify persuasive avec bénéfices, caractéristiques, FAQ et appel à l action pour [PRODUIT]';
    const custom: PromptWithTime[] = [
      { id: 'a', cat: 'custom', model: 'm', title: 'Fiche produit', text: base, updatedAt: 1 },
      { id: 'b', cat: 'custom', model: 'm', title: 'Fiche produit 2', text: base + ' en français', updatedAt: 5 },
      { id: 'c', cat: 'custom', model: 'm', title: 'Fiche produit', text: 'Totalement autre chose : planning de tournage hebdomadaire détaillé pour équipe vidéo', updatedAt: 3 },
    ];
    assert.deepEqual(migrateDuplicatePrompts(d, custom).map((p) => p.id), ['b', 'c']);
  });
});

describe('Fusion des 3 doublons prompts / workflows / équipes de chat', () => {
  it('workflows doublons retirés, équipes de chat enrichies, p2 fusionnée dans p1', async () => {
    const { DEFAULT_AGENT_WORKFLOWS } = await import('../src/data/defaultData');
    const { DEFAULT_CHAT_TEAM_PRESETS, migrateChatTeamMembers } = await import('../src/data/chatTeamPresets');
    const wf = DEFAULT_AGENT_WORKFLOWS.map((w) => w.id);
    for (const id of ['web-avengers', 'deep-research', 'code-auditor']) assert.ok(!wf.includes(id), id);
    const av = DEFAULT_CHAT_TEAM_PRESETS.find((p) => p.id === 'squad-avengers-fullstack')!;
    // Défaut = escouade GRATUITE ; Avengers (payante) reste un preset optionnel.
    assert.equal(DEFAULT_CHAT_TEAM_PRESETS[0].id, 'squad-free-relay');
    assert.ok(DEFAULT_CHAT_TEAM_PRESETS.indexOf(av) > 0);
    assert.equal(av.members.length, 4);
    const rs = DEFAULT_CHAT_TEAM_PRESETS.find((p) => p.id === 'research-squad')!;
    assert.ok(rs.members.some((m) => /SWOT/.test(m.systemInstruction ?? '')));
    const p1 = DEFAULT_PROMPTS.find((p) => p.id === 'p1')!;
    assert.match(p1.text, /OWASP/);
    assert.match(p1.text, /cas limites/);
    assert.ok(!DEFAULT_PROMPTS.some((p) => p.id === 'p2'));
    assert.ok(!withDefaultPrompts(DEFAULT_PROMPTS, [{ id: 'p2', cat: 'code', model: 'm', title: 'Tests', text: 'x', updatedAt: 1 }]).some((p) => p.id === 'p2'));
    // équipe sauvegardée = ancien preset → version fusionnée ; équipe perso → intacte
    const oldAv = ['member-architect', 'member-dev', 'member-qa'].map((id) => ({ id, roleName: id, modelId: 'x', provider: 'x', emoji: '' }));
    assert.equal(migrateChatTeamMembers(oldAv).length, 4);
    const custom = [{ id: 'mine', roleName: 'r', modelId: 'x', provider: 'x', emoji: '' }];
    assert.deepEqual(migrateChatTeamMembers(custom), custom);
  });
});

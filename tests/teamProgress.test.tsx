/**
 * Barre de progression d'équipe : uniquement des données réelles (tâches finies / total, fournisseur servi,
 * temps mesuré). Aucun pourcentage ni valeur ARIA sans total réel ; « Arrêté » après Stop.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TeamProgressPanel } from '../src/components/progress/TeamProgressPanel';
import { applyTeamEvent, createTeamProgress, finishTeamProgress, settleStaleTeamProgress, summarizeTeamProgress } from '../src/lib/teamProgress';

const T0 = 1_000_000;
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

function sample() {
  let s = createTeamProgress(T0);
  s = applyTeamEvent(s, { taskId: 'plan', status: 'running', provider: 'gemini', elapsedMs: 0 }, T0);
  s = applyTeamEvent(s, { taskId: 'plan', status: 'done', provider: 'gemini', elapsedMs: 2000 }, T0 + 2000);
  for (const [id, title] of [['t1', 'Maquette'], ['t2', 'API'], ['t3', 'Tests']]) s = applyTeamEvent(s, { taskId: id, title, status: 'waiting', elapsedMs: 0 }, T0 + 2000);
  s = applyTeamEvent(s, { taskId: 't1', title: 'Maquette', status: 'running', provider: 'groq', model: 'openai/gpt-oss-120b', elapsedMs: 0 }, T0 + 2000);
  s = applyTeamEvent(s, { taskId: 't1', title: 'Maquette', status: 'done', provider: 'groq', model: 'openai/gpt-oss-120b', elapsedMs: 4000 }, T0 + 6000);
  s = applyTeamEvent(s, { taskId: 't2', title: 'API', status: 'running', provider: 'groq', elapsedMs: 0 }, T0 + 6000);
  s = applyTeamEvent(s, { taskId: 't2', title: 'API', status: 'reassigned', provider: 'groq', elapsedMs: 300, error: '429' }, T0 + 6300);
  s = applyTeamEvent(s, { taskId: 't2', title: 'API', status: 'running', provider: 'gemini', model: 'gemini-3.5-flash-lite', elapsedMs: 0 }, T0 + 6300);
  return s;
}

describe('teamProgress : état construit depuis les événements réels', () => {
  it('compte les tâches réelles (plan exclu), suit le relais après 429 et le fournisseur servi', () => {
    const s = sample();
    assert.equal(s.phase, 'work');
    assert.deepEqual(summarizeTeamProgress(s), { done: 1, total: 3 });
    const api = s.tasks.find((t) => t.id === 't2')!;
    assert.equal(api.status, 'running');
    assert.equal(api.provider, 'gemini');
    assert.equal(api.relayFrom, 'groq');
    assert.equal(s.tasks.find((t) => t.id === 't1')!.elapsedMs, 4000);
  });

  it('sans tâche planifiée, aucun total n’est inventé', () => {
    assert.deepEqual(summarizeTeamProgress(createTeamProgress(T0)), { done: 0, total: null });
  });

  it('Stop : les tâches en cours / en attente passent « Arrêté », la durée se fige', () => {
    const s = finishTeamProgress(sample(), 'stopped', T0 + 9000);
    assert.equal(s.state, 'stopped');
    assert.equal(s.endedAt, T0 + 9000);
    assert.ok(s.tasks.filter((t) => t.id !== 't1').every((t) => t.status === 'cancelled'));
  });

  it('progression orpheline (page rechargée) : affichée arrêtée, sans chrono qui tourne dans le vide', () => {
    const s = settleStaleTeamProgress(sample());
    assert.equal(s.state, 'stopped');
    assert.ok((s.endedAt ?? 0) <= T0 + 6300);
  });
});

describe('TeamProgressPanel : rendu', () => {
  it('en cours : barre chiffrée réelle « 1/3 tâches · 8 s », phases, badge fournisseur servi, relais visible, Stop', () => {
    const html = renderToStaticMarkup(<TeamProgressPanel snapshot={sample()} onStop={() => {}} now={T0 + 8000} />);
    const t = text(html);
    assert.match(t, /1\/3 tâches · 8 s/);
    assert.match(html, /role="progressbar"/);
    assert.match(html, /aria-valuenow="1"/);
    assert.match(html, /aria-valuemax="3"/);
    assert.match(t, /Plan/);
    assert.match(t, /Travail en parallèle/);
    assert.match(t, /Relecture/);
    assert.match(t, /Assemblage/);
    assert.match(t, /Relais vers/);
    assert.match(t, /Fini/);
    assert.match(t, /En attente/);
    assert.match(html, />\s*(?:<[^>]+>\s*)*Stop</);
    assert.doesNotMatch(t, /%/, 'aucun pourcentage affiché en texte');
    assert.match(html, /motion-safe:animate-spin/, 'animation légère, coupée si « réduire les animations »');
  });

  it('avant le plan : aucune valeur ARIA ni pourcentage (total inconnu)', () => {
    const html = renderToStaticMarkup(<TeamProgressPanel snapshot={createTeamProgress(T0)} onStop={() => {}} now={T0 + 3000} />);
    assert.doesNotMatch(html, /role="progressbar"/);
    assert.doesNotMatch(html, /aria-valuenow/);
    assert.match(text(html), /Préparation… · 3 s/);
    assert.doesNotMatch(text(html), /%/);
  });

  it('après Stop : « Arrêté », plus de bouton Stop', () => {
    const html = renderToStaticMarkup(<TeamProgressPanel snapshot={finishTeamProgress(sample(), 'stopped', T0 + 9000)} onStop={() => {}} now={T0 + 20000} />);
    const t = text(html);
    assert.match(t, /Arrêté/);
    assert.match(t, /9 s/);
    assert.doesNotMatch(html, /<button/);
  });

  it('mobile 360 px : conteneurs bornés et textes tronqués (pas de débordement horizontal)', () => {
    const html = renderToStaticMarkup(<TeamProgressPanel snapshot={sample()} onStop={() => {}} now={T0 + 8000} />);
    assert.match(html, /max-w-full min-w-0 overflow-hidden/);
    assert.match(html, /truncate/);
  });
});

describe('Recette : une seule barre, en-tête « Équipe », bouton photo en français', () => {
  it('en-tête du message d’équipe : « Équipe » + fournisseurs servis, jamais un modèle seul', async () => {
    const { teamHeaderLabel } = await import('../src/lib/heavyTeamChat');
    assert.equal(teamHeaderLabel(createTeamProgress(T0)), 'Équipe');
    assert.equal(teamHeaderLabel(sample()), 'Équipe · Groq, Gemini');
  });

  it('pendant une équipe, l’ancien indicateur générique est masqué (une seule barre)', async () => {
    const fs = await import('node:fs');
    const view = fs.readFileSync('src/components/OrchestratorView.tsx', 'utf8');
    assert.match(view, /<AiActivityProgress\s+\/\/[^\n]*\n\s*isActive=\{isGenerating && !\(currentConv\.messages \|\| \[\]\)\.some\(\(m\) => m\.teamProgress\?\.state === 'running'\)\}/);
  });

  it('champ image Maestro : bouton « Choisir une photo » / « Aucun fichier », champ réel accessible', async () => {
    const fs = await import('node:fs');
    const panel = fs.readFileSync('src/components/videoStudio/H3StoryPrefillPanel.tsx', 'utf8');
    assert.match(panel, /Choisir une photo/);
    assert.match(panel, /'Aucun fichier'/);
    assert.match(panel, /type="file"[\s\S]{0,200}aria-labelledby=/);
    assert.match(panel, /className="peer sr-only"/, 'le vrai champ reste focalisable au clavier');
  });
});

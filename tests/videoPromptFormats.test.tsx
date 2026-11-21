import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { VIDEO_PROMPT_FORMATS, buildModelPrompt, formatForCopy, getVideoPromptFormat } from '../src/lib/videoPromptFormats';
import { VideoPromptGeneratorWidget } from '../src/components/videoStudio/VideoPromptGeneratorWidget';

const IDEA = 'A lone surfer paddles out at dawn as a huge wave rises behind him';
const base = { idea: IDEA, camera: 'push_in' as const, style: 'golden hour, 35mm film', aspect: '16:9', durationSec: 5 };

describe('calibreur : gabarits par modèle', () => {
  it('couvre les modèles demandés, chacun avec source https et date', () => {
    for (const id of ['veo-3.1', 'kling-4.0', 'kling-3.0', 'kling-2.1', 'runway-gen-4.5', 'luma-ray3', 'minimax-h3', 'wan-3.0', 'wan-2.6', 'wan-2.2', 'sora-2', 'pika-2.5', 'seedance-2.5', 'ltx-2.5', 'ltx-2.3', 'agnes-video-2.5', 'krea-video']) {
      const f = VIDEO_PROMPT_FORMATS.find((x) => x.id === id);
      assert.ok(f, id);
      assert.ok(f!.sources.length && f!.sources.every((s) => s.url.startsWith('https://')), id);
      assert.match(f!.checkedAt, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(f!.why.length > 20);
    }
  });
  it('les sorties diffèrent visiblement d’un modèle à l’autre (LTX-2.3 et 2.5 partagent la même syntaxe officielle)', () => {
    // LTX-2.3 et LTX-2.5 utilisent le MÊME formalisme officiel (docs.ltx.io : « même syntaxe de
    // prompt que LTX-2.5 ») : à entrée égale, leurs prompts sont identiques — on les exclut du
    // contrôle d'unicité et on vérifie explicitement ce partage.
    const outs = VIDEO_PROMPT_FORMATS.filter((f) => f.id !== 'ltx-2.3').map((f) => buildModelPrompt(f.id, base).prompt);
    assert.equal(new Set(outs).size, outs.length);
    assert.equal(buildModelPrompt('ltx-2.3', base).prompt, buildModelPrompt('ltx-2.5', base).prompt);
  });
  it('Veo : caméra en tête, dialogue après « says: » sans guillemets, SFX / Ambient, durées 4/6/8', () => {
    const r = buildModelPrompt('veo-3.1', { ...base, dialogue: 'We have to leave now.' });
    assert.match(r.prompt, /^Smooth push in/);
    assert.match(r.prompt, /The character says: We have to leave now\./);
    assert.doesNotMatch(r.prompt, /says: "/); // best-practice API : pas de guillemets (texte incrusté)
    assert.match(r.prompt, /SFX:.*Ambient noise:/);
    assert.equal(r.params.duration, 4);
    assert.ok(r.warnings.some((w) => /Durée 5 s/.test(w)));
  });
  it('MiniMax H3 : six cases officielles, caméra type+amplitude+vitesse, réplique <d>[Langue]', () => {
    const r = buildModelPrompt('minimax-h3', { ...base, dialogue: 'La mer reviendra.', dialogueLang: 'French' });
    assert.match(r.prompt, /^summary:\n/);
    assert.match(r.prompt, /\ndetailed_description:\n\[Shot 1\] /);
    assert.match(r.prompt, /\n\noverall_soundscape:\n/);
    assert.match(r.prompt, /\n\nnon_diegetic_music:\nN\/A/);
    assert.match(r.prompt, /The camera pushes in\./); // amplitude/vitesse moyennes = défauts implicites, omis
    assert.match(r.prompt, /\(S1\) says: <d>\[French\] La mer reviendra\.<\/d>/);
    const slow = buildModelPrompt('minimax-h3', { ...base, motion: 'low' });
    assert.match(slow.prompt, /The camera pushes in with small amplitude at slow speed\./);
    const i2va = buildModelPrompt('minimax-h3', { ...base, hasImage: true });
    assert.match(i2va.prompt, /^For the target video, at 0\.00 seconds into the target video, <Picture 1> \(from \[Shot 1\]\) is fully referenced\.\n\nsubject_definitions:/);
    assert.match(i2va.prompt, /\ndetailed_description:\n\[Shot 1\] /);
  });
  it('LTX-2.5 : un seul paragraphe au présent, audio, durées paires 6–20, formats 3:2/2:3', () => {
    const r = buildModelPrompt('ltx-2.5', { ...base, durationSec: 8, aspect: '9:16' });
    assert.doesNotMatch(r.prompt, /\n/);
    assert.match(r.prompt, /The camera performs a smooth push in/);
    assert.match(r.prompt, /Natural ambient sound accompanies the action/);
    assert.equal(r.params.duration, 8);
    assert.equal(r.params.aspect_ratio, '9:16');
    assert.ok(buildModelPrompt('ltx-2.5', { ...base, durationSec: 5 }).warnings.some((w) => /Durée 5 s/.test(w)));
  });
  it('Wan : negative_prompt séparé, limité à 500, seed, prompt_extend=false', () => {
    const r = buildModelPrompt('wan-2.6', { ...base, negative: 'x'.repeat(600), seed: 42 });
    assert.equal(r.negativePrompt!.length, 500);
    assert.ok(r.warnings.some((w) => /600\/500/.test(w)));
    assert.equal(r.params.seed, 42);
    assert.equal(r.params.prompt_extend, false);
    assert.match(formatForCopy(r), /Negative prompt: x+/);
  });
  it('Kling 2.1 : camera_control simple, une seule valeur non nulle ; Kling 3/4 refusent le négatif', () => {
    const r = buildModelPrompt('kling-2.1', { ...base, negative: 'blur', motion: 'high' });
    const cc = r.params.camera_control as { type: string; config: Record<string, number> };
    assert.equal(cc.type, 'simple');
    assert.deepEqual(Object.entries(cc.config).filter(([, v]) => v !== 0), [['zoom', 8]]);
    assert.doesNotMatch(r.prompt, /Camera:/);
    assert.equal(r.negativePrompt, 'blur');
    const k4 = buildModelPrompt('kling-4.0', { ...base, negative: 'blur' });
    assert.equal(k4.negativePrompt, undefined);
    assert.ok(k4.warnings.some((w) => /ne prend pas de prompt négatif/.test(w)));
  });
  it('Runway : phrases positives, alerte sur négation, limite 1 000 caractères, pas de son', () => {
    const r = buildModelPrompt('runway-gen-4.5', { ...base, idea: `${IDEA}, no birds`, dialogue: 'Hi' });
    assert.match(r.prompt, /The camera moves in a smooth push in/);
    assert.ok(r.warnings.some((w) => /négations/.test(w)));
    assert.ok(r.warnings.some((w) => /muette/.test(w)));
    const long = buildModelPrompt('runway-gen-4.5', { idea: 'a'.repeat(1200) });
    assert.ok(long.warnings.some((w) => /1\d{3}\/1000/.test(w)));
  });
  it('Luma : caméra au début, formats et durées 5/10', () => {
    const r = buildModelPrompt('luma-ray3', { ...base, aspect: '21:9', durationSec: 10 });
    assert.match(r.prompt, /^Smooth push in/);
    assert.equal(r.params.aspect_ratio, '21:9');
    assert.deepEqual(r.warnings, []);
  });
  it('Seedance : résumé, Shot 1, notes ; « sans sous-titres » devient « No subtitles. »', () => {
    const r = buildModelPrompt('seedance-2.5', { ...base, negative: 'sous-titres' });
    assert.match(r.prompt, /^Summary: .*\nShot 1 \(0-5s\): .*\nNotes: .*No subtitles\./s);
  });
  it('Sora : format storyboard et avertissement d’arrêt', () => {
    const r = buildModelPrompt('sora-2', base);
    assert.match(r.prompt, /Cinematography:\nCamera shot: smooth push in/);
    assert.ok(r.warnings.some((w) => /arrêtée/.test(w)));
  });
  it('Pika muet, LTX paragraphe unique, Agnes mode, Krea caméra explicite', () => {
    assert.ok(buildModelPrompt('pika-2.5', { ...base, dialogue: 'x' }).warnings.some((w) => /muette/.test(w)));
    assert.doesNotMatch(buildModelPrompt('ltx-2.3', base).prompt, /\n/);
    assert.equal(buildModelPrompt('agnes-video-2.5', { ...base, hasImage: true }).params.mode, 'keyframe');
    assert.match(buildModelPrompt('krea-video', base).prompt, /camera performs a smooth push in/);
  });
  it('Pika : 5 s en texte seul, 5/10 s avec image (durées conditionnelles vérifiées)', () => {
    const t2v = buildModelPrompt('pika-2.5', { ...base, durationSec: 10 });
    assert.equal(t2v.params.duration, 5);
    assert.ok(t2v.warnings.some((w) => /Durée 10 s/.test(w)));
    const i2v = buildModelPrompt('pika-2.5', { ...base, durationSec: 10, hasImage: true });
    assert.equal(i2v.params.duration, 10);
    assert.ok(!i2v.warnings.some((w) => /Durée 10 s/.test(w)));
  });
  it('Agnes : seed supporté, paramètre seconds (chaîne), 6 formats, mode reference documenté', () => {
    const r = buildModelPrompt('agnes-video-2.5', { ...base, seed: 1101, aspect: '21:9' });
    assert.equal(r.params.seed, 1101);
    assert.equal(r.params.seconds, '5');
    assert.equal(r.params.duration, undefined);
    assert.equal(r.params.aspect_ratio, '21:9');
    const f = getVideoPromptFormat('agnes-video-2.5');
    assert.deepEqual(f.aspects, ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16']);
    assert.ok(f.why.includes('<Picture N>'));
  });
  it('Krea : hub, durées 5–12 s, pas d’avertissement « muet » (audio selon le modèle sous-jacent)', () => {
    const f = getVideoPromptFormat('krea-video');
    assert.equal(f.audio, true);
    const r = buildModelPrompt('krea-video', { ...base, durationSec: 12, dialogue: 'Hello' });
    assert.equal(r.params.duration, 12);
    assert.ok(!r.warnings.some((w) => /muette/.test(w)));
    assert.ok(buildModelPrompt('krea-video', { ...base, durationSec: 4 }).warnings.some((w) => /Durée 4 s/.test(w)));
  });
  it('Runway : image→vidéo caméra en tête (guide Gen-4.5), texte seul sujet en tête (guide Gen-4)', () => {
    const i2v = buildModelPrompt('runway-gen-4.5', { ...base, hasImage: true });
    assert.match(i2v.prompt, /^Smooth push in/);
    const t2v = buildModelPrompt('runway-gen-4.5', base);
    assert.match(t2v.prompt, /The camera moves in a smooth push in/);
  });
  it('format non supporté : avertit et retient le premier', () => {
    const r = buildModelPrompt('minimax-h3', { ...base, aspect: '3:2' });
    assert.equal(r.params.aspect_ratio, '21:9');
    assert.ok(r.warnings.some((w) => /3:2 non pris en charge/.test(w)));
    // 1:1 est désormais supporté par H3 (model card officiel) : pas d'avertissement.
    assert.equal(buildModelPrompt('minimax-h3', { ...base, aspect: '1:1' }).params.aspect_ratio, '1:1');
  });
  it('seed ignoré (avec avertissement) quand le modèle ne l’expose pas', () => {
    const r = buildModelPrompt('kling-4.0', { ...base, seed: 7 });
    assert.equal(r.params.seed, undefined);
    assert.ok(r.warnings.some((w) => /seed/.test(w)));
  });
  it('identifiant inconnu → Veo par défaut', () => {
    assert.equal(getVideoPromptFormat('nope').id, 'veo-3.1');
  });
});

describe('calibreur : interface', () => {
  it('une idée, un sélecteur, réglages avancés, une carte de sortie avec « pourquoi ce format »', () => {
    const html = renderToStaticMarkup(<VideoPromptGeneratorWidget onSendToOrchestrator={() => {}} />);
    assert.equal(html.match(/data-testid="video-idea"/g)?.length, 1);
    assert.equal(html.match(/data-testid="cine-target"/g)?.length, 1);
    assert.match(html, /Réglages avancés/);
    assert.match(html, /Pourquoi ce format/);
    assert.equal(html.match(/Envoyer au studio/g)?.length, 1);
    assert.doesNotMatch(html, /Mode expert|Scènes d.exemple|Envoyer au Chat/);
  });
});

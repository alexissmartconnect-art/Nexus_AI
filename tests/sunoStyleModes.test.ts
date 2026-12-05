import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  HUMAN_VOICE_AND_INSTRUMENTS_RULES,
  SUNO_COPYRIGHT_EXCLUDE_ADDITIONS,
  SUNO_HIT_LYRICS_RULES,
  checkSunoLyricCraft,
  countSyllables,
  repairSunoLyricsFormatting,
  rhymeKey,
  SUNO_COPYRIGHT_SAFETY_RULES,
  SUNO_TRANSFORM_TARGETS,
  SUNO_TRANSFORM_TARGET_IDS,
  buildSunoAnalysisSystemInstruction,
  buildSunoTransformSystemInstruction,
  buildSunoSystemInstruction,
  composeSunoStyleForTransform,
  getSunoTransformTarget,
  parseSunoAnalysisPack,
  sanitizeSunoPackForSuno,
  validateSunoPack,
} from '../src/lib/promptStructures';
import {
  buildFallbackSunoModePack,
  buildSunoModeUserPrompt,
  cleanSunoModeResponse,
  generateSunoStylePack,
  sunoPackToText,
  validateSunoModeRequest,
  presetGuidance,
  sunoOptionPreset,
  sunoReferenceLabels,
} from '../src/lib/sunoStylePrompt';
import {
  SUNO_PRESET_FAMILIES,
  SUNO_STYLE_PRESETS,
  getSunoStylePreset,
  presetExcludeText,
  presetStyleText,
  sunoPresetLabels,
  sunoPresetsByFamily,
} from '../src/lib/sunoStylePresets';
import { MUSIC_MODES, MEDIA_MUSIC_CARDS, MUSIC_MODE_EXTRA_VARS } from '../src/data/mediaPromptCards';

const GOOD_PACK_MD = `### Analyse du style
\`\`\`text
Genre : chanson de Noël française des années 1940.
Voix : homme chaleureux, souffle audible, micro proche.
Instruments : piano droit, cordes discrètes, chœur léger.
Structure : intro, deux couplets, refrain répété.
Gardé : époque, timbre, instrumentation. Recréé : mélodie et paroles.
\`\`\`
### Title
\`\`\`text
La Nuit des Petits Souliers
\`\`\`
### Style of Music
\`\`\`text
1940s French Christmas ballad, warm male vocals with audible breath, close-miked, upright piano, brushed drums, 95 BPM
\`\`\`
### Exclude Styles
\`\`\`text
autotune, vocoder, robotic vocals, riser, whoosh, glitch noise, bitcrush, plastic drums, fake strings
\`\`\`
### Lyrics
\`\`\`text
[Intro]

[Verse 1]
La neige tombe sur le toit
Les enfants rêvent tout bas

[Chorus]
Petits souliers, petits souliers
Gardez la nuit pour nous

[Outro]
[End]
\`\`\`
`;

describe('Suno — mode Analyse (inspiration ultra-proche)', () => {
  it('l’instruction système interdit le clonage et exige la voix humaine', () => {
    const s = buildSunoAnalysisSystemInstruction();
    assert.match(s, /INSPIRATION ULTRA-PROCHE/);
    assert.match(s, /INTERDIT/);
    assert.match(s, /in the style of/);
    assert.match(s, /RESPIRATION EST AUDIBLE/);
    assert.match(s, /Analyse du style/);
    assert.ok(s.includes(HUMAN_VOICE_AND_INSTRUMENTS_RULES));
    // Le type d'instruction historique reste compatible (mode libre par défaut).
    assert.match(buildSunoSystemInstruction(), /FORMAT SUNO v6/);
  });

  it('refuse une analyse sans référence', () => {
    assert.equal(validateSunoModeRequest('analyse', {}).length, 1);
    assert.equal(validateSunoModeRequest('analyse', { reference: 'Petit Papa Noël' }).length, 0);
  });

  it('le prompt utilisateur demande l’analyse internet sans paroles complètes', () => {
    const u = buildSunoModeUserPrompt('analyse', { reference: 'Petit Papa Noël', keep: 'voix chaude' }, true);
    assert.match(u, /Petit Papa Noël/);
    assert.match(u, /internet/);
    assert.match(u, /jamais les paroles complètes/);
    assert.match(u, /voix chaude/);
    assert.match(u, /ULTRA-PROCHE/);
  });

  it('génère un pack validé, avec analyse et recherche web', async () => {
    const calls: Array<{ model: string; system: string; user: string }> = [];
    const r = await generateSunoStylePack({
      mode: 'analyse',
      reference: 'Petit Papa Noël',
      llm: async (a) => { calls.push(a); return GOOD_PACK_MD; },
      models: ['agnes/agnes-2.5-flash'],
    });
    assert.equal(r.mode, 'analyse');
    assert.equal(r.webSearch, true);
    assert.equal(r.pack.title, 'La Nuit des Petits Souliers');
    assert.match(r.analysis, /Gardé : époque/);
    assert.equal(r.check.ok, true, r.check.errors.join(' | '));
    assert.equal(calls.length, 1);
    assert.match(calls[0].system, /SANS CLONAGE/);
  });

  it('relance une fois quand le format est faux, puis accepte', async () => {
    let n = 0;
    const r = await generateSunoStylePack({
      mode: 'analyse',
      reference: 'Petit Papa Noël',
      llm: async () => (n++ === 0 ? 'Voici un style : pop de Noël sympa.' : GOOD_PACK_MD),
      models: ['auto'],
    });
    assert.equal(n, 2);
    assert.equal(r.retried, true);
    assert.equal(r.check.ok, true);
  });

  it('repli déterministe valide quand aucun modèle ne répond', async () => {
    const r = await generateSunoStylePack({
      mode: 'analyse',
      reference: 'Petit Papa Noël',
      llm: async () => { throw new Error('réseau'); },
      models: ['auto', 'agnes/agnes-3.0-flash'],
    });
    assert.equal(r.check.ok, true, r.check.errors.join(' | '));
    assert.match(r.analysis, /Référence : Petit Papa Noël/);
    assert.ok(r.log.some((l) => /gabarit de secours/.test(l)));
  });
});

describe('Suno — mode Transforme (garder l’original, changer le mode)', () => {
  it('11 modes cibles, tous avec descripteurs réels et exclusions', () => {
    assert.equal(SUNO_TRANSFORM_TARGETS.length, 11);
    assert.deepEqual(SUNO_TRANSFORM_TARGET_IDS, SUNO_TRANSFORM_TARGETS.map((t) => t.id));
    for (const t of SUNO_TRANSFORM_TARGETS) {
      assert.ok(t.label && t.styleDescriptors && t.excludeAdditions && t.productionNote, t.id);
      assert.match(t.styleDescriptors, /audible breath/, `${t.id} : voix humaine avec souffle`);
      assert.match(t.styleDescriptors, /\b(live|real|analog|played|piano|guitar|bass|drums|orchestra)\b/, `${t.id} : instruments réels`);
      assert.doesNotMatch(t.styleDescriptors, /[[\]]/, `${t.id} : pas de crochets`);
    }
    const techno = getSunoTransformTarget('techno-electro')!;
    assert.match(techno.styleDescriptors, /live kick drum and real bass guitar/);
    assert.equal(getSunoTransformTarget('inconnu'), null);
  });

  it('l’instruction système rappelle de garder l’original et les instruments réels même en électro', () => {
    const s = buildSunoTransformSystemInstruction('techno-electro');
    assert.match(s, /CONSERVE de l'original/);
    assert.match(s, /MÊME EN ÉLECTRO/);
    assert.match(s, /live kick drum and real bass guitar/);
    assert.match(s, /plastic drums/);
    assert.match(s, /Analyse du style/);
  });

  it('exige un mode cible', () => {
    assert.equal(validateSunoModeRequest('transform', { originalStyle: 'Papa Noël' }).length, 1);
    assert.equal(validateSunoModeRequest('transform', { originalStyle: 'Papa Noël', targetId: 'classique' }).length, 0);
  });

  it('composeSunoStyleForTransform reste court, sans crochets, avec BPM', () => {
    const s = composeSunoStyleForTransform('chanson de Noël', 'classique', 90);
    assert.ok(s.length <= 300, s);
    assert.match(s, /classical orchestral/);
    assert.match(s, /90 BPM/);
    assert.doesNotMatch(s, /[[\]]/);
  });

  it('génère un pack de transformation validé et conserve des paroles fournies', async () => {
    const lyrics = '[Verse 1]\nMon petit traîneau\nGlisse sur la neige\n\n[Chorus]\nVole, vole au ciel\n\n[End]';
    const md = GOOD_PACK_MD
      .replace('La Nuit des Petits Souliers', 'Petit Papa Noël en techno')
      .replace(
        '1940s French Christmas ballad, warm male vocals with audible breath, close-miked, upright piano, brushed drums, 95 BPM',
        'live techno electro, warm male vocals with audible breath, live kick drum and real bass guitar, analog synths played by hand, 128 BPM',
      )
      .replace(/\[Verse 1\][\s\S]*\[End\]/, lyrics.replace(/^\[Verse 1\]\n/, '[Verse 1]\n'));
    let sentUser = '';
    const r = await generateSunoStylePack({
      mode: 'transform',
      originalStyle: 'Petit Papa Noël',
      targetId: 'techno-electro',
      lyrics,
      llm: async (a) => { sentUser = a.user; return md; },
      models: ['auto'],
    });
    assert.equal(r.webSearch, false);
    assert.equal(r.check.ok, true, r.check.errors.join(' | '));
    assert.match(r.pack.style, /live techno electro/);
    assert.match(sentUser, /techno/);
    assert.match(sentUser, /Mode cible demandé/);
    assert.match(sentUser, /mot pour mot/);
  });

  it('ancre la transformation dans les mesures réelles du fichier audio analysé', () => {
    const u = buildSunoModeUserPrompt('transform', {
      originalStyle: 'chanson de Noël',
      targetId: 'house',
      sourceHint: '118 BPM estimés, énergie high, 187 s',
    });
    assert.match(u, /118 BPM estimés/);
    assert.match(u, /Mesures du fichier audio analysé/);
    assert.match(u, /deep house/);
  });

  it('le pack de secours est toujours valide et parle du mode cible', () => {
    for (const t of SUNO_TRANSFORM_TARGETS) {
      const fb = buildFallbackSunoModePack('transform', { originalStyle: 'Papa Noël', targetId: t.id });
      const c = validateSunoPack(fb.pack, { mode: 'transform', targetId: t.id });
      assert.equal(c.ok, true, `${t.id} : ${c.errors.join(' | ')}`);
      assert.ok(fb.analysis.length > 0);
    }
    const inst = buildFallbackSunoModePack('analyse', { reference: 'Petit Papa Noël', instrumental: true });
    assert.equal(validateSunoPack(inst.pack, { instrumental: true }).ok, true);
  });
});

describe('Suno — anti-blocage copyright', () => {
  const pack = {
    title: 'Petit Papa Noël en techno',
    style: 'live techno electro, in the style of Petit Papa Noël, warm male vocals with audible breath, live kick drum and real bass guitar, 128 BPM',
    excludeStyles: 'autotune, vocoder, robotic vocals',
    lyrics: '[Verse 1]\nMon petit traîneau glisse\n\n[Chorus]\nVole au ciel\n\n[End]',
  };

  it('les règles anti-copyright sont injectées dans les trois modes', () => {
    for (const system of [buildSunoAnalysisSystemInstruction(), buildSunoTransformSystemInstruction('classique'), buildSunoSystemInstruction()]) {
      assert.match(system, /ANTI-BLOCAGE COPYRIGHT/);
      assert.match(system, /« in the style of »/);
      assert.match(system, /Titre généré est original|titre généré est original/);
    }
    assert.match(SUNO_COPYRIGHT_SAFETY_RULES, /NULLE PART/);
    assert.match(SUNO_COPYRIGHT_SAFETY_RULES, /domaine public/);
  });

  it('le filtre efface la référence, retire « in the style of » et remplace un titre trop proche', () => {
    const r = sanitizeSunoPackForSuno(pack, { references: ['Petit Papa Noël'] });
    const norm = (x: string) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    assert.ok(!norm(r.pack.title).includes('petit papa noel'), r.pack.title);
    assert.ok(!norm(r.pack.style).includes('petit papa noel'), r.pack.style);
    assert.doesNotMatch(r.pack.style, /in the style of/i);
    assert.match(r.pack.style, /live techno electro/);
    assert.match(r.pack.style, /audible breath/);
    assert.match(r.pack.excludeStyles, new RegExp(SUNO_COPYRIGHT_EXCLUDE_ADDITIONS));
    assert.equal(validateSunoPack(r.pack).ok, true);
    assert.ok(r.changes.length >= 2, r.changes.join(' | '));
  });

  it('un titre qui n’est pas la référence est conservé tel quel', () => {
    const r = sanitizeSunoPackForSuno({ ...pack, title: 'Traîneau de néon' }, { references: ['Petit Papa Noël'] });
    assert.equal(r.pack.title, 'Traîneau de néon');
  });

  it('aucune fuite de la référence dans le pack final, même si le modèle la cite partout', async () => {
    const leaky = GOOD_PACK_MD
      .replace('La Nuit des Petits Souliers', 'Petit Papa Noël revisited')
      .replace('1940s French Christmas ballad', '1940s French Christmas ballad like Petit Papa Noël, cover version');
    const r = await generateSunoStylePack({
      mode: 'analyse',
      reference: 'Petit Papa Noël',
      llm: async () => leaky,
      models: ['auto'],
    });
    const text = sunoPackToText(r.pack).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    assert.ok(!text.includes('petit papa noel'), text);
    assert.doesNotMatch(text, /cover|remix|in the style of/);
    assert.equal(r.check.ok, true, r.check.errors.join(' | '));
    assert.ok(r.safety.length > 0);
  });

  it('le repli de secours ne contient jamais la référence', () => {
    for (const o of [{ reference: 'Petit Papa Noël' }, { originalStyle: 'Petit Papa Noël', targetId: 'classique' }] as const) {
      const fb = buildFallbackSunoModePack('reference' in o ? 'analyse' : 'transform', o as never);
      const text = `${fb.pack.title} ${fb.pack.style} ${fb.pack.lyrics}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      assert.ok(!text.includes('petit papa noel'), text);
    }
  });

  it('la carte bibliothèque porte les règles anti-copyright', () => {
    assert.match(MEDIA_MUSIC_CARDS[0].text, /ANTI-BLOCAGE COPYRIGHT/);
    assert.match(MEDIA_MUSIC_CARDS[0].text, /aucun nom d'artiste ni aucun titre existant/);
  });
});

describe('Suno — paroles « machine à tube »', () => {
  const GOOD = [
    '[Intro]', '',
    '[Verse 1]',
    'On allume la lumière',
    'On avance dans la nuit',
    'On écoute les rivières',
    'Qui parlent dans la nuit', '',
    '[Pre-Chorus]',
    'Le jour se rallume',
    'On sort de la brume', '',
    '[Chorus]',
    'On chante plus fort',
    'On chante plus fort',
    'On y croit encore',
    'On y croit encore', '',
    '[Verse 2]',
    'On empile les habitudes',
    'On oublie les certitudes',
    'On regarde passer les jours',
    'En parlant de nos amours', '',
    '[Bridge]',
    'Si tout s’écroule autour',
    'On tiendra jusqu’au bout', '',
    '[Chorus]',
    'On chante plus fort',
    'On chante plus fort',
    'On y croit encore',
    'On y croit encore', '',
    '[Outro]', '[End]',
  ].join('\n');

  const status = (lyrics: string) => Object.fromEntries(checkSunoLyricCraft(lyrics).map((i) => [i.id, i.ok]));

  it('les règles d’écriture sont injectées dans les trois modes et dans le format', () => {
    for (const system of [buildSunoAnalysisSystemInstruction(), buildSunoTransformSystemInstruction('jazz'), buildSunoSystemInstruction()]) {
      assert.ok(system.includes(SUNO_HIT_LYRICS_RULES));
      assert.match(system, /MACHINE À TUBE/);
      assert.match(system, /refrain répété à l’identique|REFRAIN RÉPÉTÉ À L'IDENTIQUE/);
    }
    assert.match(SUNO_HIT_LYRICS_RULES, /rime/i);
    assert.match(SUNO_HIT_LYRICS_RULES, /LANGUE IA/);
    assert.match(SUNO_HIT_LYRICS_RULES, /m'envole vers l'infini/);
    assert.match(SUNO_HIT_LYRICS_RULES, /balise \[Section\] est SEULE/);
  });

  it('un texte de tube passe la checklist complète', () => {
    const st = status(GOOD);
    assert.deepEqual(Object.values(st).every(Boolean), true, JSON.stringify(st));
  });

  it('détecte absence de refrain répété, pas d’accroche, pas de rimes, cliché IA', () => {
    const plat = ['[Verse 1]', 'Je m’envole vers l’infini', 'Briser les chaînes du temps', '[Chorus]', 'Un océan de larmes', '[Outro]'].join('\n');
    const st = status(plat);
    assert.equal(st['structure'], false);
    assert.equal(st['chorus-repeat'], false);
    assert.equal(st['hook'], false);
    assert.equal(st['no-cliche'], false);
    const crof = checkSunoLyricCraft(plat).filter((i) => !i.ok).map((i) => i.hint).join(' | ');
    assert.match(crof, /je m’envole vers l’infini|briser les chaînes/);
  });

  it('signale les vers trop longs', () => {
    const long = '[Verse 1]\n' + 'Je marche dans les rues désertes de cette ville abandonnée pour toujours et encore'.repeat(2) + '\n[Chorus]\nOn chante plus fort\nOn chante plus fort\n[End]';
    assert.equal(status(long)['line-length'], false);
  });

  it('validateSunoPack remonte la checklist en avertissements (sans bloquer)', () => {
    const c = validateSunoPack({ title: 'Essai', style: 'folk, warm vocals with audible breath, guitar and piano, 90 BPM', excludeStyles: 'autotune, vocoder, riser, glitch', lyrics: '[Verse 1]\nJe m’envole vers l’infini\n[End]' });
    assert.equal(c.ok, true);
    assert.ok(c.warnings.some((w) => /Paroles \(/.test(w)), c.warnings.join(' | '));
  });

  it('compte les syllabes et les rimes comme au chant', () => {
    assert.equal(countSyllables('On chante plus fort'), 5);
    assert.equal(rhymeKey('On chante plus fort'), rhymeKey('On y croit encore'));
    assert.equal(rhymeKey('On avance dans la nuit'), 'i');
    assert.equal(rhymeKey('En parlant de nos amours'), 'ur');
    assert.equal(countSyllables('Les murs se souviennent') > 0, true);
  });

  it('répare les balises collées au vers (format Suno)', () => {
    const bad = '[Verse 1] On allume la lumière\nOn avance dans la nuit [Chorus]\n(Refrain)\nOn chante plus fort';
    const r = repairSunoLyricsFormatting(bad);
    assert.equal(r.changed, true);
    const lines = r.lyrics.split('\n').map((l) => l.trim()).filter(Boolean);
    assert.ok(lines.includes('[Verse 1]'));
    assert.ok(lines.includes('[Chorus]'));
    assert.ok(lines.includes('[Refrain]'));
    assert.ok(lines.every((l) => !/\[[^\]]+\]\s*\S/.test(l)), r.lyrics);
  });

  it('le gabarit de secours respecte le format et la checklist', async () => {
    const r = await generateSunoStylePack({ mode: 'analyse', reference: 'Petit Papa Noël', theme: 'la nuit de Noël', llm: async () => { throw new Error('x'); }, models: ['a'] });
    assert.equal(r.check.ok, true, r.check.errors.join(' | '));
    const failed = r.lyricCraft.filter((i) => !i.ok).map((i) => i.id);
    assert.deepEqual(failed, [], failed.join(','));
  });

  it('le contenu affiché porte la checklist dans le studio', () => {
    const src = readFileSync(new URL('../src/components/audioStudio/SunoStylePromptWidget.tsx', import.meta.url), 'utf8');
    assert.match(src, /data-testid="suno-lyric-craft"/);
    assert.match(src, /Machine à tube/);
  });
});

describe('Suno — styles pré-enregistrés (modernes + légendes FR/US)', () => {
  it('catalogue complet : familles, identifiants uniques, 40 presets', () => {
    assert.equal(SUNO_PRESET_FAMILIES.length, 4);
    assert.deepEqual(SUNO_PRESET_FAMILIES.map((f) => f.id), ['moderne-fr', 'moderne-us', 'legende-fr', 'legende-us']);
    assert.equal(SUNO_STYLE_PRESETS.length, 40);
    assert.equal(new Set(SUNO_STYLE_PRESETS.map((p) => p.id)).size, 40);
    assert.equal(new Set(SUNO_STYLE_PRESETS.map((p) => p.label)).size, 40);
    // 40 presets répartis sur les 4 familles, aucune famille vide.
    for (const f of SUNO_PRESET_FAMILIES) assert.ok(sunoPresetsByFamily(f.id).length >= 8, f.id);
    assert.equal(SUNO_PRESET_FAMILIES.reduce((n, f) => n + sunoPresetsByFamily(f.id).length, 0), 40);
    assert.equal(sunoPresetLabels().length, 40);
  });

  it('chaque preset est propre : Style court, voix humaine, instruments réels, sans nom d’artiste', () => {
    for (const p of SUNO_STYLE_PRESETS) {
      const style = presetStyleText(p);
      assert.ok(style.length <= 300, `${p.id} : ${style.length}`);
      assert.doesNotMatch(style, /[[\]]/, p.id);
      assert.doesNotMatch(style, /\n/, p.id);
      assert.match(style, /audible breath/, `${p.id} : souffle audible`);
      assert.match(style, /\b(real|live|analog|played|upright|acoustic|nylon|brass|string)\b/i, `${p.id} : instruments réels`);
      assert.match(style, /\d{2,3} BPM/, `${p.id} : tempo`);
      // Le nom d'artiste de la référence ne doit jamais être dans le Style.
      for (const name of p.reference.split(/,\s*/)) {
        const n = name.toLowerCase();
        if (n.length < 4) continue;
        assert.ok(!style.toLowerCase().includes(n), `${p.id} : « ${name} » ne doit pas apparaître dans le Style`);
      }
      assert.ok(p.productionNote.length > 10, p.id);
      assert.ok(p.excludeAdditions.length > 5, p.id);
    }
  });

  it('les 4 familles couvrent bien modernes et légendes, FR et US', () => {
    const byId = (id: string) => getSunoStylePreset(id)!;
    assert.equal(byId('moderne-pop-urbaine-fr').family, 'moderne-fr');
    assert.equal(byId('moderne-pop-us').family, 'moderne-us');
    assert.equal(byId('legende-chanson-realiste').family, 'legende-fr');
    assert.equal(byId('legende-soul-motown').family, 'legende-us');
    assert.equal(getSunoStylePreset('nexiste-pas'), null);
    // Exclusions propres au preset
    assert.match(presetExcludeText(byId('legende-crooner'), 'autotune, vocoder'), /synthetic choir/);
  });

  it('le preset alimente le prompt utilisateur sans jamais nommer l’artiste', () => {
    const preset = getSunoStylePreset('legende-soul-motown')!;
    const guidance = presetGuidance(preset);
    assert.match(guidance, /STYLE PRÉ-ENREGISTRÉ/);
    assert.match(guidance, /Motown soul|1960s US Motown soul/);
    assert.doesNotMatch(guidance.split('Descripteurs musicaux')[1] || '', /Aretha|Supremes/);
    assert.match(guidance, /ne jamais la nommer/);
    const u = buildSunoModeUserPrompt('analyse', { presetId: 'legende-soul-motown', reference: '' }, false);
    assert.match(u, /1960s US Motown soul/);
    assert.doesNotMatch(u, /Aretha Franklin/);
    assert.equal(sunoOptionPreset({ presetId: 'legende-soul-motown' })?.id, 'legende-soul-motown');
  });

  it('un preset seul suffit à lancer une génération et le repli reprend son Style', async () => {
    assert.equal(validateSunoModeRequest('analyse', { presetId: 'moderne-pop-us' }).length, 0);
    assert.equal(validateSunoModeRequest('analyse', {}).length, 1);
    const r = await generateSunoStylePack({
      mode: 'analyse',
      presetId: 'legende-crooner',
      llm: async () => { throw new Error('hors ligne'); },
      models: ['auto'],
    });
    assert.match(r.pack.style, /crooner|big band/i);
    assert.doesNotMatch(`${r.pack.title} ${r.pack.style}`, /Sinatra/i);
    assert.equal(r.check.ok, true, r.check.errors.join(' | '));
  });

  it('le filtre anti-copyright protège aussi la référence du preset', () => {
    const preset = getSunoStylePreset('legende-metal-80s')!;
    const labels = sunoReferenceLabels({ presetId: 'legende-metal-80s' });
    assert.ok(labels.some((l) => /Metallica/i.test(l)));
    assert.ok(labels.some((l) => /Metallica/i.test(l)));
    void preset;
  });

  it('la carte bibliothèque liste le catalogue et sa variable à choix fini', () => {
    const card = MEDIA_MUSIC_CARDS[0].text;
    assert.match(card, /CATALOGUE DE STYLES PRÉ-ENREGISTRÉS/);
    assert.ok(card.includes('[STYLE PRÉ-ENREGISTRÉ]'));
    for (const p of SUNO_STYLE_PRESETS) assert.ok(card.includes(p.label), p.id);
    const view = readFileSync(new URL('../src/components/PromptLibraryView.tsx', import.meta.url), 'utf8');
    assert.match(view, /sunoPresetLabels/);
  });

  it('le studio propose le sélecteur de presets groupé par famille', () => {
    const src = readFileSync(new URL('../src/components/audioStudio/SunoStylePromptWidget.tsx', import.meta.url), 'utf8');
    assert.match(src, /data-testid="suno-preset"/);
    assert.match(src, /SUNO_PRESET_FAMILIES/);
    assert.match(src, /sunoPresetsByFamily/);
    assert.match(src, /anti-blocage Suno/);
  });
});

describe('Suno — garde-fous qualité par mode', () => {
  const pack = {
    title: 'Essai',
    style: 'dark electro, female vocals, analog synth played by hand, 120 BPM',
    excludeStyles: 'autotune, vocoder, robotic vocals, riser, whoosh, glitch, bitcrush, plastic drums, fake strings',
    lyrics: '[Verse 1]\nUn vers court\nUn autre vers\n\n[Chorus]\nRefrain ici\n\n[End]',
  };

  it('signale un bruit IA demandé dans le Style', () => {
    const c = validateSunoPack({ ...pack, style: 'techno with riser and whoosh, female vocals, real drums, 130 BPM' });
    assert.ok(c.warnings.some((w) => /bruit reconnaissable « IA »/.test(w)), c.warnings.join(' | '));
  });

  it('signale un Exclude qui n’écarte pas les bruits IA', () => {
    const c = validateSunoPack({ ...pack, excludeStyles: 'acoustic guitar, spoken word' });
    assert.ok(c.warnings.some((w) => /bruits IA/.test(w)), c.warnings.join(' | '));
  });

  it('en transformation, exige le genre cible et des instruments réels', () => {
    const c = validateSunoPack(
      { ...pack, style: 'female vocals with audible breath, analog synth, 120 BPM' },
      { mode: 'transform', targetId: 'classique' },
    );
    assert.ok(c.warnings.some((w) => /genre cible/.test(w)), c.warnings.join(' | '));
    assert.ok(c.warnings.some((w) => /instruments réels/.test(w)), c.warnings.join(' | '));
  });

  it('nettoie les artefacts markdown et produit un texte de collage lisible', () => {
    const clean = cleanSunoModeResponse('```markdown\n**Title** :\nNeon\n```');
    assert.ok(!/```/.test(clean));
    const text = sunoPackToText(pack);
    assert.match(text, /^TITRE : Essai/);
    assert.match(text, /STYLE OF MUSIC : dark electro/);
    assert.match(text, /EXCLUDE STYLES : autotune/);
    assert.match(text, /\[Verse 1\]/);
    assert.doesNotMatch(text, /```/);
    assert.ok(!sunoPackToText(pack, { withTitle: false }).startsWith('TITRE'));
  });

  it('parseSunoAnalysisPack tolère l’absence d’analyse', () => {
    const md = GOOD_PACK_MD.replace(/### Analyse du style\n```text\n[\s\S]*?```\n/, '');
    const parsed = parseSunoAnalysisPack(md)!;
    assert.equal(parsed.analysis, '');
    assert.equal(parsed.pack.title, 'La Nuit des Petits Souliers');
  });
});

describe('Suno — bibliothèque et studio', () => {
  it('les deux nouveaux modes sont proposés dans la liste déroulante avec leurs variables', () => {
    assert.deepEqual([...MUSIC_MODES].slice(3), ['Analyse style connu (inspiration ultra-proche)', "Transformation de style (garder l'original, changer le mode)"]);
    const card = MEDIA_MUSIC_CARDS[0].text;
    assert.match(card, /## MODE D/);
    assert.match(card, /## MODE E/);
    for (const mode of MUSIC_MODES) {
      for (const v of MUSIC_MODE_EXTRA_VARS[mode]) assert.ok(card.includes(`[${v}]`), `${mode} → [${v}]`);
    }
  });

  it('le studio audio expose le sélecteur Analyse / Transforme', () => {
    const src = readFileSync(new URL('../src/components/audioStudio/SunoStylePromptWidget.tsx', import.meta.url), 'utf8');
    assert.match(src, /suno-mode-\$\{m\.id\}/);
    assert.match(src, /id: 'analyse'/);
    assert.match(src, /id: 'transform'/);
    assert.match(src, /SUNO_TRANSFORM_TARGETS/);
    assert.match(src, /data-testid="suno-style-output"/);
    const studio = readFileSync(new URL('../src/components/audioStudio/SunoAudioLtxStudioView.tsx', import.meta.url), 'utf8');
    assert.match(studio, /<SunoStylePromptWidget/);
    // L'accès aux deux modes depuis la bibliothèque de prompts (bandeau Suno v6).
    const library = readFileSync(new URL('../src/components/PromptLibraryView.tsx', import.meta.url), 'utf8');
    assert.match(library, /Mode Analyse/);
    assert.match(library, /Mode Transforme/);
    assert.match(library, /onNavigateTab\('suno_audio'\)/);
  });
});

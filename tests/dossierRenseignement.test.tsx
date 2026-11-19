/**
 * Dossier Renseignement — tests unitaires du module lib/dossier + rendu fumée de la vue.
 * Aucun appel réseau : seules la logique pure et le montage statique sont vérifiés.
 */
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// localStorage en mémoire AVANT tout import de la lib (les helpers y lisent/écrivent).
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => { store.set(k, String(v)); },
  removeItem: (k: string) => { store.delete(k); },
  clear: () => store.clear(),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
} as Storage;
after(() => { store.clear(); });

const { countWords, extractJsonObject, normalizeDossierJson, resolveTextModel } = await import('../src/lib/dossier/generate');
const { upsertLibraryEntry, removeLibraryEntry, loadLibrary, saveSlots, loadSlots } = await import('../src/lib/dossier/library');
const { dossierToMarkdown } = await import('../src/lib/dossier/exports');
const { DEFAULT_API_SLOTS, IMAGE_MODEL_PRESETS } = await import('../src/lib/dossier/constants');
const { DossierRenseignementView } = await import('../src/components/DossierRenseignementView');

test('countWords compte les mots français, apostrophes incluses', () => {
  assert.equal(countWords(''), 0);
  assert.equal(countWords("L'homme qui rit est content."), 5);
  assert.equal(countWords('un  deux\ntrois   quatre'), 4);
});

test('extractJsonObject tolère fences, préambule et accolades dans les chaînes', () => {
  assert.equal(extractJsonObject('```json\n{"a": 1}\n```'), '{"a": 1}');
  assert.equal(extractJsonObject('Voici le dossier : {"a": "} pas ici", "b": 2} fin'), '{"a": "} pas ici", "b": 2}');
  assert.equal(extractJsonObject('pas de json'), null);
  assert.equal(extractJsonObject('{"a": {"b": {"c": 3}}}'), '{"a": {"b": {"c": 3}}}');
});

test('normalizeDossierJson clamp les scores, complète les 4 compétences et reconstruit des beats', () => {
  const d = normalizeDossierJson({
    fullName: 'Alan Turing',
    title: 'Pionnier de l’informatique',
    skills: [
      { name: 'Génie mathématique', score: 142, impact: 'x' },
      { name: 'Cryptanalyse', score: '88', impact: 'y' },
    ],
    strengths: ['a', 'b', 'c', 'd'],
    weaknesses: [],
    accomplishments: [{ label: 'Enigma', metric: 'Succès allié', year: '1941' }, { label: 'Machine de Turing' }, 'invalide'],
    legal: { proven: [{ title: 'Condamnation 1952', detail: 'Gross indécence' }], ongoing: [], unproven: [{ title: 'Murmure', detail: 'd' }, { detail: 'ignoré' }] },
    voiceOff: { script: 'mot '.repeat(120).trim() },
  }, 'Turing');

  assert.equal(d.fullName, 'Alan Turing');
  assert.equal(d.skills.length, 4, 'toujours exactement 4 compétences');
  assert.equal(d.skills[0].score, 100, 'clampé à 100');
  assert.equal(d.skills[1].score, 88, 'chaîne numérique convertie');
  assert.equal(d.strengths.length, 3, 'forces limitées à 3');
  assert.equal(d.accomplishments.length, 2, 'entrées invalides filtrées');
  assert.equal(d.legal.proven.length, 1);
  assert.equal(d.legal.unproven.length, 1, 'entrée sans titre filtrée');
  assert.ok(d.voiceOff.beats.face.length > 0, 'beats reconstruits par découpe de secours');
  assert.ok(d.generatedAt);
});

test('resolveTextModel préfixe le moteur Agnes quand nécessaire', () => {
  const base = structuredClone(DEFAULT_API_SLOTS);
  assert.equal(resolveTextModel({ ...base, text: { ...base.text, engine: 'agnes', model: 'agnes-3.0-flash' } }), 'agnes/agnes-3.0-flash');
  assert.equal(resolveTextModel({ ...base, text: { ...base.text, engine: 'agnes', model: 'agnes/agnes-2.5-flash' } }), 'agnes/agnes-2.5-flash');
  assert.equal(resolveTextModel({ ...base, text: { ...base.text, engine: 'gemini', model: 'gemini-3.5-flash' } }), 'gemini-3.5-flash');
  assert.equal(resolveTextModel({ ...base, text: { ...base.text, engine: 'auto', model: 'agnes/agnes-3.0-flash' } }), 'agnes/agnes-3.0-flash');
});

const fakeDossier = normalizeDossierJson({
  fullName: 'Marie Curie', title: 'Physicienne & chimiste',
  voiceOff: { script: 'phrase de test. '.repeat(30).trim() },
}, 'Marie Curie');

test('upsertLibraryEntry fusionne par nom (insensible à la casse) et préserve les clips', () => {
  store.clear();
  let lib = loadLibrary();
  lib = upsertLibraryEntry(lib, { id: 'a', name: 'Marie Curie', title: 't', portraitUrl: null, createdAt: '2026-01-01T00:00:00.000Z', clips: 2, dossier: fakeDossier });
  lib = upsertLibraryEntry(lib, { id: 'b', name: 'marie curie', title: 't2', portraitUrl: 'https://x/y.png', createdAt: '2026-02-01T00:00:00.000Z', clips: 0, dossier: fakeDossier });
  assert.equal(lib.length, 1, 'pas de doublon pour le même nom');
  assert.equal(lib[0].clips, 2, 'compteur de clips conservé');
  assert.equal(lib[0].portraitUrl, 'https://x/y.png', 'portrait mis à jour');
  lib = removeLibraryEntry(lib, lib[0].id);
  assert.equal(lib.length, 0);
});

test('saveSlots/loadSlots bouclent sur les valeurs personnalisées', () => {
  store.clear();
  const slots = structuredClone(DEFAULT_API_SLOTS);
  slots.video.seconds = 6;
  slots.text.model = 'gemini-3.5-flash';
  saveSlots(slots);
  const back = loadSlots();
  assert.equal(back.video.seconds, 6);
  assert.equal(back.text.model, 'gemini-3.5-flash');
  assert.equal(back.voice.voiceName, DEFAULT_API_SLOTS.voice.voiceName, 'les sections non touchées reviennent aux défauts fusionnés');
});

test('IMAGE_MODEL_PRESETS couvre chaque moteur avec des identifiants non vides', () => {
  const agnes = IMAGE_MODEL_PRESETS.agnes.map((m) => m.id);
  assert.deepEqual(agnes, ['agnes-image-2.0-flash', 'agnes-image-2.1-flash']);
  assert.deepEqual(IMAGE_MODEL_PRESETS.minimax.map((m) => m.id), ['image-01']);
  assert.equal(IMAGE_MODEL_PRESETS.banana.length, 1);
  assert.equal(IMAGE_MODEL_PRESETS.auto.length, 0, 'auto = chaîne serveur, aucun modèle saisi');
  for (const [engine, presets] of Object.entries(IMAGE_MODEL_PRESETS)) {
    for (const m of presets) assert.ok(m.id.trim().length > 3, `${engine}: identifiant de modèle valide`);
  }
});

test('saveSlots/loadSlots préservent le moteur OpenRouter vidéo (catalogue serveur)', () => {
  store.clear();
  const slots = structuredClone(DEFAULT_API_SLOTS);
  slots.video.engine = 'openrouter-video';
  slots.video.model = 'x-ai/grok-imagine-video-1.5-lite';
  saveSlots(slots);
  const back = loadSlots();
  assert.equal(back.video.engine, 'openrouter-video');
  assert.equal(back.video.model, 'x-ai/grok-imagine-video-1.5-lite');
});

test('dossierToMarkdown produit les 6 cartes et le script', () => {
  const md = dossierToMarkdown(fakeDossier);
  for (const needle of [
    'DOSSIER DE RENSEIGNEMENT — Marie Curie',
    'CARTE SUPÉRIEURE',
    'CLOISONNEMENT JURIDIQUE',
    'SCRIPT VOIX OFF',
    '[PROUVÉ / CONDAMNÉ]',
    '[NON PROUVÉ / FORTE SUSPICION]',
    'FACE (0–12,5 s)',
    'DESSUS (37,5–50 s)',
  ]) assert.ok(md.includes(needle), `markdown contient ${needle}`);
});

test('la vue se monte et expose recherche, onglets et emplacements API', () => {
  const html = renderToStaticMarkup(React.createElement(DossierRenseignementView, { apiKeys: [] }));
  for (const needle of [
    'Dossier Renseignement',
    'Générer le dossier',
    'Vidéo TikTok',
    'Duel',
    'Lancement',
    'Personnages',
    'Configuration API',
    'Alan Turing',
    'Marie Curie',
  ]) assert.ok(html.includes(needle), `la vue contient ${needle}`);
});

const { dossierToPlainText } = await import('../src/lib/dossier/exports');
const { buildFlowPrompts, buildVideoScenePrompt } = await import('../src/lib/dossier/flowPrompts');
const { ensureExampleLibrary } = await import('../src/lib/dossier/library');
const { EXAMPLE_PERSONA_ENTRIES } = await import('../src/lib/dossier/presets');

test('normalizeDossierJson honore entityType fictional et purge le legal', () => {
  const fiction = normalizeDossierJson({
    entityType: 'fictional',
    fullName: 'Sherlock Holmes',
    legal: { proven: [{ title: 'Affaire X', detail: 'd' }], ongoing: [{ title: 'Y', detail: 'd' }], unproven: [] },
    voiceOff: { script: 'mot '.repeat(120).trim() },
  }, 'Holmes');
  assert.equal(fiction.entityType, 'fictional');
  assert.equal(fiction.legal.proven.length, 0, 'aucune entrée juridique pour un personnage fictif');
  assert.equal(fiction.legal.ongoing.length, 0);

  const real = normalizeDossierJson({ fullName: 'Alan Turing', voiceOff: { script: 'mot '.repeat(120).trim() } }, 'Turing');
  assert.equal(real.entityType, 'real', 'défaut : réel');
});

test('les personas d’exemple sont des fiches complètes valides', () => {
  assert.equal(EXAMPLE_PERSONA_ENTRIES.length, 3, 'Turing, Curie, Holmes');
  const [turing, curie, holmes] = EXAMPLE_PERSONA_ENTRIES;
  assert.equal(turing.dossier.entityType, 'real');
  assert.equal(curie.dossier.entityType, 'real');
  assert.equal(holmes.dossier.entityType, 'fictional');
  assert.ok(EXAMPLE_PERSONA_ENTRIES.every((e) => e.example === true));
  for (const entry of EXAMPLE_PERSONA_ENTRIES) {
    assert.equal(entry.dossier.skills.length, 4);
    const words = countWords(entry.dossier.voiceOff.script);
    assert.ok(words >= 115 && words <= 130, `${entry.name} : script ${words} mots (115–130)`);
    assert.ok(entry.dossier.voiceOff.beats.face.length > 0);
  }
  assert.equal(holmes.dossier.legal.proven.length, 0);
});

test('ensureExampleLibrary sème une seule fois et ne ressuscite pas un exemple supprimé', () => {
  store.clear();
  let lib = ensureExampleLibrary([]);
  assert.equal(lib.length, 3, '3 exemples semés au premier appel');
  assert.ok(lib.every((e) => e.example));
  const turing = lib.find((e) => e.name === 'Alan Turing')!;
  lib = removeLibraryEntry(lib, turing.id);
  assert.equal(lib.length, 2);
  const again = ensureExampleLibrary(loadLibrary());
  assert.equal(again.length, 2, 'pas de réensemencement (drapeau persistant)');
  assert.ok(!again.some((e) => e.name === 'Alan Turing'));
});

test('ensureExampleLibrary n’écrase pas une fiche utilisateur de même nom', () => {
  store.clear();
  const userEntry = {
    id: 'user-turing', name: 'Alan Turing', title: 'Ma fiche', portraitUrl: 'https://x/turing.png',
    createdAt: '2026-01-01T00:00:00.000Z', clips: 4, dossier: fakeDossier,
  };
  const lib = ensureExampleLibrary([userEntry]);
  const found = lib.filter((e) => e.name === 'Alan Turing');
  assert.equal(found.length, 1, 'une seule fiche Turing');
  assert.equal(found[0].id, 'user-turing', 'la fiche utilisateur est conservée');
  assert.equal(lib.length, 3, 'Currier et Holmes ajoutés');
});

test('buildFlowPrompts produit le fichier externe complet et sans texte dans les cartes', () => {
  const d = EXAMPLE_PERSONA_ENTRIES[0].dossier;
  const txt = buildFlowPrompts(d);
  for (const needle of [
    'PROMPTS GOOGLE FLOW',
    'Alan Turing',
    '1 · PROMPT PRINCIPAL',
    '2 · VARIANTE IMAGE-TO-VIDEO',
    '3 · RAPPEL DES EMPLACEMENTS',
    '4 · « EXTEND » CLIP PAR CLIP',
    '5 · ADAPTATION VERS D',
    '6 · CONFIGURATION RECOMMANDÉE',
    'zero text',
    'zero numbers',
    'zero symbols',
    '9:16',
    'Orbit Left',
    '--ar 9:16',
  ]) assert.ok(txt.includes(needle), `prompts Flow contiennent ${needle}`);
});

test('buildVideoScenePrompt impose les cartes vierges et le format vertical', () => {
  const scene = buildVideoScenePrompt(EXAMPLE_PERSONA_ENTRIES[1].dossier);
  assert.ok(scene.includes('Marie Curie'));
  assert.ok(scene.includes('9:16'));
  assert.ok(scene.includes('zero text, zero numbers, zero symbols'));
});

test('dossierToPlainText rend la fiche complète sans Markdown', () => {
  const txt = dossierToPlainText(fakeDossier);
  for (const needle of [
    'DOSSIER DE RENSEIGNEMENT — Marie Curie',
    'BIOMÉTRIE',
    'PROFIL PSYCHOLOGIQUE',
    'COMPÉTENCES /100',
    'CLOISONNEMENT JURIDIQUE',
    'SCRIPT VOIX OFF',
  ]) assert.ok(txt.includes(needle), `texte brut contient ${needle}`);
  assert.ok(!txt.includes('##'), 'pas de titres Markdown');
});

const { parseImageDataUrl, resolveReference, formatBytes } = await import('../src/lib/dossier/referenceImage');

test('parseImageDataUrl accepte un PNG/JPEG/WebP valide et rejette le reste', () => {
  const png = `data:image/png;base64,${Buffer.from('fakepngbytes_with_enough_length_to_pass_the_minimum_check').toString('base64')}`;
  const parsed = parseImageDataUrl(png);
  assert.ok(parsed);
  assert.equal(parsed!.mime, 'image/png');
  assert.ok(parsed!.bytes > 0);
  assert.equal(parseImageDataUrl('data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='), null, 'gif refusé');
  assert.equal(parseImageDataUrl('data:text/html;base64,PHNjcmlwdD4='), null, 'mime non image refusé');
  assert.equal(parseImageDataUrl('pas un data url'), null);
  assert.equal(parseImageDataUrl(''), null);
});

test('resolveReference n’a jamais de repli silencieux', () => {
  const custom = { dataUrl: 'data:image/jpeg;base64,xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', name: 'moi.jpg', bytes: 1234 };
  // préférence custom, image dispo → custom
  assert.deepEqual(resolveReference(true, custom, 'https://x/p.png'), { source: 'custom', notice: null });
  // préférence custom, pas d’image → portrait + notice
  const r1 = resolveReference(true, null, 'https://x/p.png');
  assert.equal(r1.source, 'portrait');
  assert.ok(r1.notice && r1.notice.includes('portrait IA'));
  // préférence portrait, portrait dispo → portrait
  assert.deepEqual(resolveReference(false, custom, 'https://x/p.png'), { source: 'portrait', notice: null });
  // préférence portrait, pas de portrait → custom + notice
  const r2 = resolveReference(false, custom, null);
  assert.equal(r2.source, 'custom');
  assert.ok(r2.notice && r2.notice.includes('votre image'));
  // rien des deux côtés → null + notice
  const r3 = resolveReference(true, null, null);
  assert.equal(r3.source, null);
  assert.ok(r3.notice && r3.notice.includes('Aucune image'));
});

test('formatBytes affiche Ko/Mo en français', () => {
  assert.equal(formatBytes(512), '512 o');
  assert.equal(formatBytes(2048), '2 Ko');
  assert.equal(formatBytes(1_500_000), '1,4 Mo');
  assert.equal(formatBytes(0), '—');
});

// ══════════════════════════════════════════════════════════════════════
// A — Mode « Télémétrie HUD » (anti-filtre) + détection de refus
// ══════════════════════════════════════════════════════════════════════
const { TELEMETRY_HUD_PROMPT, looksLikeContentRefusal } = await import('../src/lib/dossier/sanitize');
const { computeAutoSeconds } = await import('../src/lib/dossier/autoDuration');

test('TELEMETRY_HUD_PROMPT est un prompt aseptisé (zéro identité, zéro texte à l’écran)', () => {
  assert.ok(TELEMETRY_HUD_PROMPT.length > 80);
  assert.match(TELEMETRY_HUD_PROMPT, /zero text/i);
  assert.match(TELEMETRY_HUD_PROMPT, /no likeness of any real person/i);
  assert.doesNotMatch(TELEMETRY_HUD_PROMPT, /einstein|turing|musk|curie|gates/i, 'aucun nom de personne réelle');
  assert.doesNotMatch(TELEMETRY_HUD_PROMPT, /procès|fraude|condamnation|crime/i, 'aucun terme juridique');
});

test('looksLikeContentRefusal détecte les refus de politique, jamais les erreurs techniques', () => {
  const refusals = [
    'Content policy violation: this request cannot be fulfilled',
    'Request refused by safety filter',
    'Blocked by the safety system',
    'This content is prohibited by our guidelines',
    'cannot generate this video',
    'Filtre de sécurité : génération refusée pour des raisons de contenu',
    'contenu interdit',
  ];
  for (const msg of refusals) assert.ok(looksLikeContentRefusal(msg), `refus détecté: ${msg}`);

  const nonRefusals = [
    'quota exceeded for this month',
    'HTTP 429 Too Many Requests',
    'authentication failed: invalid API key',
    'network timeout after 30000ms',
    'Error: fetch failed',
    'task status: failed (rendering)',
    'Erreur inconnue',
    '',
  ];
  for (const msg of nonRefusals) assert.ok(!looksLikeContentRefusal(msg), `pas un refus de contenu: ${msg}`);
});

// ══════════════════════════════════════════════════════════════════════
// Durée auto — 4/5/6 s selon la densité de la fiche
// ══════════════════════════════════════════════════════════════════════
const sparseDossier = normalizeDossierJson({ fullName: 'Test Sparse', voiceOff: { script: 'court. ' .repeat(10) } }, 'Test Sparse');
const denseAccomps = normalizeDossierJson({
  fullName: 'Test Accomplissements',
  accomplishments: [
    { label: 'a', metric: '1' }, { label: 'b', metric: '2' }, { label: 'c', metric: '3' },
    { label: 'd', metric: '4' }, { label: 'e', metric: '5' },
  ],
  voiceOff: { script: 'court. '.repeat(10) },
}, 'Test Accomplissements');
const denseScript = normalizeDossierJson({
  fullName: 'Test Script',
  voiceOff: { script: 'analyse voix off très dense. '.repeat(30) },
}, 'Test Script');
const denseLegal = normalizeDossierJson({
  fullName: 'Test Legal',
  legal: {
    proven: [{ title: 'P1', detail: 'd' }],
    ongoing: [{ title: 'O1', detail: 'd' }],
    unproven: [{ title: 'U1', detail: 'd' }],
  },
  voiceOff: { script: 'court. '.repeat(10) },
}, 'Test Legal');
const everythingDense = normalizeDossierJson({
  fullName: 'Test Complet',
  accomplishments: [
    { label: 'a', metric: '1' }, { label: 'b', metric: '2' }, { label: 'c', metric: '3' },
    { label: 'd', metric: '4' }, { label: 'e', metric: '5' }, { label: 'f', metric: '6' },
  ],
  legal: {
    proven: [{ title: 'P1', detail: 'd' }],
    ongoing: [{ title: 'O1', detail: 'd' }],
    unproven: [{ title: 'U1', detail: 'd' }, { title: 'U2', detail: 'd' }],
  },
  voiceOff: { script: 'analyse voix off très dense et très détaillée. '.repeat(30) },
}, 'Test Complet');

test('computeAutoSeconds retourne 4 s pour une fiche clairsemée et 5 s sans dossier', () => {
  assert.equal(computeAutoSeconds(sparseDossier), 4);
  assert.equal(computeAutoSeconds(null), 5, 'pas de fiche : valeur médiane honnête');
  assert.equal(computeAutoSeconds(undefined), 5);
});

test('computeAutoSeconds ajoute +1 par critère de densité, borné à 6 s', () => {
  assert.equal(computeAutoSeconds(denseAccomps), 5, '≥ 5 accomplissements → +1');
  assert.equal(computeAutoSeconds(denseScript), 5, 'voix off > 124 mots → +1');
  assert.equal(computeAutoSeconds(denseLegal), 5, '≥ 3 entrées juridiques → +1');
  assert.equal(computeAutoSeconds(everythingDense), 6, 'tous les critères → plafond 6 s');
});

// ══════════════════════════════════════════════════════════════════════
// C — Format « Duel » (exports documentaires, jamais un gagnant)
// ══════════════════════════════════════════════════════════════════════
const { duelToMarkdown, duelToPlainText, avgSkillScore, legalEntryCount } = await import('../src/lib/dossier/duel');
const duelA = normalizeDossierJson({
  fullName: 'Marie Curie', title: 'Physicienne & chimiste',
  entityType: 'real',
  identityLine: '1867–1934 · Polonaise · Physique nucléaire',
  psychology: { dominantProfile: 'stratège persévérante', philosophicalCurrent: 'empirisme' },
  skills: [
    { name: 'Recherche', score: 98, impact: 'x' }, { name: 'Rigueur', score: 95, impact: 'y' },
    { name: 'Pédagogie', score: 80, impact: 'z' }, { name: 'Politique', score: 55, impact: 'w' },
  ],
  legal: { proven: [{ title: 'Fait établi', detail: 'd' }], ongoing: [], unproven: [] },
  accomplishments: [{ label: 'Nobel x2', metric: '2 prix', year: '1903/1911' }],
}, 'Marie Curie');
const duelB = normalizeDossierJson({
  fullName: 'Alan Turing', title: 'Pionnier de l’informatique',
  entityType: 'real',
  identityLine: '1912–1954 · Britannique · Mathématiques',
  psychology: { dominantProfile: 'stratège rationnel', philosophicalCurrent: 'logicisme' },
  skills: [
    { name: 'Logique', score: 99, impact: 'x' }, { name: 'Cryptanalyse', score: 96, impact: 'y' },
    { name: 'Ingénierie', score: 84, impact: 'z' }, { name: 'Diplomatie', score: 40, impact: 'w' },
  ],
  legal: { proven: [], ongoing: [], unproven: [{ title: 'Condamnation (conditionnel)', detail: 'd' }] },
  accomplishments: [{ label: 'Enigma', metric: 'Tournant allié', year: '1941' }],
}, 'Alan Turing');

test('duelToMarkdown contient les deux fiches, le script et la clause sans vainqueur', () => {
  const md = duelToMarkdown(duelA, duelB, 'Duel : Marie Curie contre Alan Turing. Deux visions de la science.');
  for (const needle of [
    'DUEL — Marie Curie vs Alan Turing',
    'Marie Curie',
    'Alan Turing',
    'Aucun gagnant désigné',
    'SCRIPT VOIX OFF DUEL',
    'Nobel x2',
    'Enigma',
    'PROUVÉ',
    'PERSONNE RÉELLE',
  ]) assert.ok(md.includes(needle), `markdown Duel contient ${needle}`);
  assert.doesNotMatch(md, /vainqueur\s*:\s*(Marie|Alan)/i, 'aucun gagnant déclaré');
});

test('duelToMarkdown sans script signale honnêtement l’absence de script', () => {
  const md = duelToMarkdown(duelA, duelB, null);
  assert.match(md, /Script non généré/);
});

test('duelToPlainText contient les deux noms, les jauges et la clause éthique', () => {
  const txt = duelToPlainText(duelA, duelB, 'script de duel');
  for (const needle of ['DUEL — Marie Curie vs Alan Turing', 'MARIE CURIE', 'ALAN TURING', '98/100', 'Aucun gagnant désigné']) {
    assert.ok(txt.includes(needle), `plain text Duel contient ${needle}`);
  }
});

test('avgSkillScore et legalEntryCount agrègent correctement', () => {
  assert.equal(avgSkillScore(duelA), Math.round((98 + 95 + 80 + 55) / 4));
  assert.equal(avgSkillScore(duelB), Math.round((99 + 96 + 84 + 40) / 4));
  assert.equal(legalEntryCount(duelA), 1);
  assert.equal(legalEntryCount(duelB), 1);
});

// ══════════════════════════════════════════════════════════════════════
// D — « Lancement » (playbook local : calendrier, moyennes, hashtags)
// ══════════════════════════════════════════════════════════════════════
const {
  LAUNCH_STORAGE_KEY, MAX_LAUNCH_POSTS, STATUS_ORDER, nextStatus, newPost, defaultLaunchState,
  loadLaunch, saveLaunch, buildSchedule, averages, retentionAdvice, suggestHashtags, launchToMarkdown,
} = await import('../src/lib/dossier/launchPlan');

test('nextStatus cycle dans l’ordre défini et revient au départ', () => {
  assert.equal(nextStatus('a-generer'), 'fiche');
  assert.equal(nextStatus('fiche'), 'video');
  assert.equal(nextStatus('video'), 'programmee');
  assert.equal(nextStatus('programmee'), 'publiee');
  assert.equal(nextStatus('publiee'), 'a-generer');
  assert.deepEqual([...STATUS_ORDER], ['a-generer', 'fiche', 'video', 'programmee', 'publiee']);
});

test('newPost génère des identifiants uniques et un statut initial', () => {
  const p1 = newPost('Sujet A');
  const p2 = newPost('Sujet B');
  assert.notEqual(p1.id, p2.id);
  assert.equal(p1.status, 'a-generer');
  assert.equal(p1.views, null);
});

test('buildSchedule dates consécutives (1 vidéo/jour) et borne les entrées', () => {
  const state = { ...defaultLaunchState(), startDate: '2026-03-01', time: '18:30', posts: [newPost('Un'), newPost('Deux'), newPost('Trois')] };
  const rows = buildSchedule(state);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((r) => r.index), [1, 2, 3]);
  assert.equal(rows[1].date.getTime() - rows[0].date.getTime(), 24 * 3600 * 1000);
  assert.equal(rows[0].date.getHours(), 18);
  assert.equal(rows[0].date.getMinutes(), 30);
  assert.equal(rows[0].subject, 'Un');
  assert.deepEqual(buildSchedule({ ...state, startDate: 'pas-une-date' }), []);
});

test('averages ignore les non-publiées et calcule les moyennes arrondies', () => {
  const posts = [
    { ...newPost('A'), status: 'publiee' as const, views: 1000, retention: 50, comments: 10 },
    { ...newPost('B'), status: 'publiee' as const, views: 3000, retention: 70, comments: 30 },
    { ...newPost('C'), status: 'video' as const, views: 999000, retention: 1, comments: 999 },
    { ...newPost('D'), status: 'publiee' as const, views: null, retention: null, comments: null },
  ];
  const avg = averages(posts);
  assert.equal(avg.published, 3);
  assert.equal(avg.views, 2000, 'seule les publiées avec métrique comptent');
  assert.equal(avg.retention, 60);
  assert.equal(avg.comments, 20);
  assert.deepEqual(averages([]), { published: 0, views: null, retention: null, comments: null });
});

test('retentionAdvice adapte le diagnostic au seuil moyen', () => {
  assert.match(retentionAdvice(null), /saisissez/);
  assert.match(retentionAdvice(35), /< 40/);
  assert.match(retentionAdvice(50), /correcte/);
  assert.match(retentionAdvice(75), /excellente/);
});

test('suggestHashtags combine base plateforme + thème, borné à 8', () => {
  const turing = suggestHashtags('Alan Turing', ['tiktok']);
  assert.ok(turing.includes('#analyse'), 'base plateforme conservée');
  assert.ok(turing.includes('#science'), 'thème scientifique détecté');
  const ronaldo = suggestHashtags('Cristiano Ronaldo', ['reels']);
  assert.ok(ronaldo.includes('#sport'), 'thème sport détecté');
  assert.ok(suggestHashtags('Cléopâtre', ['tiktok', 'reels', 'shorts', 'facebook']).length <= 8);
});

test('loadLaunch/saveLaunch bouclent et survivent à un stockage corrompu', () => {
  store.clear();
  const state = { ...defaultLaunchState(), handle: '@MonCompte', posts: [newPost('Sujet X')] };
  saveLaunch(state);
  const back = loadLaunch();
  assert.equal(back.handle, '@MonCompte');
  assert.equal(back.posts.length, 1);
  assert.equal(back.posts[0].subject, 'Sujet X');
  store.set(LAUNCH_STORAGE_KEY, '{json cassé');
  const repaired = loadLaunch();
  assert.equal(repaired.posts.length, 10, 'stockage corrompu → état par défaut (10 sujets du brief)');
  assert.equal(repaired.handle, '@NomDuCompte');
});

test('defaultLaunchState propose les 10 sujets du brief et launchToMarkdown exporte le calendrier', () => {
  const state = defaultLaunchState();
  assert.equal(state.posts.length, 10);
  assert.ok(state.posts.some((p) => p.subject === 'Alan Turing'));
  assert.ok(MAX_LAUNCH_POSTS >= 10);
  const md = launchToMarkdown(state);
  assert.match(md, /PLAN DE LANCEMENT/);
  assert.match(md, /Calendrier éditorial/);
  assert.match(md, /Conseils du playbook/);
  assert.doesNotMatch(md, /TikTok API|instagram\.com\/api/i, 'aucune revendication d’appel API aux plateformes');
});

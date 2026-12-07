import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyzeAssistantIntent, detectWebBuildRequest, INTENT_ROUTES } from '../src/lib/assistantIntentRouter';
import { NEXUS_ROUTE_EVENT, isRouteRequest, requestRoute, routeForIntent, type RouteRequest } from '../src/lib/toolRouting';
import { SPECIAL_DESTINATIONS, TAB_ALIASES } from '../src/lib/navigationTargets';
import { SYSTEM_TOOLS_CATALOG } from '../src/lib/toolsCatalog';

const app = readFileSync('src/App.tsx', 'utf8');
const RENDERED_TABS = new Set([...app.matchAll(/activeTab === '([a-z_]+)'(?: && [(<]|\})/g)].map((m) => m[1]));
const resolves = (dest: string) => SPECIAL_DESTINATIONS.includes(dest as never) || RENDERED_TABS.has(TAB_ALIASES[dest]);

// ---------------------------------------------------------------- site / appli : un seul chemin

const SITE = [
  'fais-moi un site', 'Fais moi un site pour ma boulangerie', 'crée un site vitrine pour un plombier',
  'Je veux une landing page pour mon SaaS', 'génère une boutique en ligne de kiwis', 'construis-moi un portfolio photo',
  'tu peux me faire un site ?', "j'aimerais un nouveau site pour mon garage", 'Bonjour, fais-moi un site pour mon resto',
  'clone ce site https://exemple.fr', 'code moi une page web', 'monte un blog de cuisine',
];
const APP = [
  'crée une appli', 'Crée-moi une appli de tâches', 'fais une app mobile pour mon club', 'développe une application web de devis',
  'je voudrais une application pour gérer mes rendez-vous', 'génère un tableau de bord des ventes', 'construis une petite app React',
];
const NOT_WEB = [
  'salut', 'comment créer un site web ?', "c'est quoi une landing page", 'fais une recherche web sur la météo',
  'génère une image pour mon site', 'résume ce site https://exemple.fr', 'quel est le meilleur site pour acheter un vélo',
  'crée une vidéo de présentation de mon app', 'explique-moi comment coder une appli',
];

for (const p of SITE) {
  test(`site → Usine Web « Nouveau site » : ${p}`, () => {
    assert.deepEqual(detectWebBuildRequest(p), { kind: 'site', mode: 'create' });
    const intent = analyzeAssistantIntent(p);
    assert.equal(intent.targetTool, 'web_studio_live');
    assert.equal(intent.routeTab, 'project_auditor');
    assert.deepEqual(routeForIntent(intent, p), { type: 'web_studio', kind: 'site', mode: 'create', prompt: p });
  });
}
for (const p of APP) {
  test(`appli → Usine Web « Créer une appli » : ${p}`, () => {
    assert.deepEqual(detectWebBuildRequest(p), { kind: 'app', mode: 'create' });
    assert.deepEqual(routeForIntent(analyzeAssistantIntent(p), p), { type: 'web_studio', kind: 'app', mode: 'create', prompt: p });
  });
}
for (const p of NOT_WEB) {
  test(`pas de studio web : ${p}`, () => {
    assert.equal(detectWebBuildRequest(p), null);
    assert.notEqual(analyzeAssistantIntent(p).targetTool, 'web_studio_live');
  });
}
test('« modifie mon site » → Usine Web, onglet Modifier', () => {
  assert.deepEqual(detectWebBuildRequest('modifie mon site : ajoute un bouton contact'), { kind: 'site', mode: 'edit' });
  assert.deepEqual(detectWebBuildRequest('améliore mon appli'), { kind: 'app', mode: 'edit' });
});
test('message de redirection : français simple, aucune promesse de génération automatique', () => {
  const i = analyzeAssistantIntent('fais-moi un site');
  assert.match(i.displayMessage, /Usine Web/);
  assert.match(i.assistantSpokenPhrase, /clique sur Créer/);
  assert.doesNotMatch(i.displayMessage, /Wan 2\.2|React\/HTML5|Live Sandbox/);
});

// ---------------------------------------------------------------- table intention → fonction

const EXPECTED: [string, RouteRequest][] = [
  ['compose une chanson sur la mer', { type: 'tab', tab: 'suno_audio', studioTab: undefined }],
  ['génère une vidéo de mon chat', { type: 'tab', tab: 'creative_studio', studioTab: 'video' }],
  ['fais-moi un PDF de mon CV', { type: 'tab', tab: 'creative_studio', studioTab: 'document' }],
  ['crée une présentation sur le climat', { type: 'tab', tab: 'creative_studio', studioTab: 'document' }],
  ['génère une image de chat', { type: 'tab', tab: 'creative_studio', studioTab: 'image' }],
  ['ouvre mes notes', { type: 'tab', tab: 'notes', studioTab: undefined }],
  ['prends une note', { type: 'tab', tab: 'notes', studioTab: undefined }],
  ['lance une équipe multi-API', { type: 'tab', tab: 'arena', studioTab: undefined }],
  ['ouvre le coffre de clés api', { type: 'tab', tab: 'api_vault', studioTab: undefined }],
  ['écris une fonction regex pour les emails', { type: 'chat', prompt: 'écris une fonction regex pour les emails', modelId: undefined, autoSend: true }],
];
for (const [prompt, expected] of EXPECTED) {
  test(`intention → fonction : ${prompt}`, () => {
    assert.deepEqual(routeForIntent(analyzeAssistantIntent(prompt), prompt), expected);
  });
}
test('conversation et questions : aucune redirection', () => {
  for (const p of ['bonjour', 'merci', 'pourquoi le ciel est bleu', 'que peux-tu faire']) {
    assert.equal(routeForIntent(analyzeAssistantIntent(p), p), null, p);
  }
});

test('chaque intention pointe vers une fonction qui existe réellement dans l’application', () => {
  assert.ok(RENDERED_TABS.size > 10, 'onglets rendus détectés');
  for (const r of INTENT_ROUTES) assert.ok(resolves(r.tab), `${r.tool} → ${r.tab} inexistant`);
  assert.ok(RENDERED_TABS.has(TAB_ALIASES[analyzeAssistantIntent('fais-moi un site').routeTab]));
});
test('aucune intention en double (même outil + même sous-onglet + même destination)', () => {
  const keys = INTENT_ROUTES.map((r) => `${r.tool}|${r.tab}|${r.studioTab ?? ''}`);
  assert.equal(new Set(keys).size, keys.length);
});
test('hub d’outils, palette, raccourcis : chaque cible du catalogue existe', () => {
  for (const t of SYSTEM_TOOLS_CATALOG) {
    if (t.actionType === 'tab') assert.ok(RENDERED_TABS.has(TAB_ALIASES[t.target]), `${t.id} → ${t.target}`);
  }
  assert.equal(SYSTEM_TOOLS_CATALOG.filter((t) => t.target === 'project_auditor').length, 1, 'un seul outil « site / appli »');
});
test('tous les alias de navigation mènent à un onglet rendu (pas de fonction retirée)', () => {
  for (const [alias, tab] of Object.entries(TAB_ALIASES)) assert.ok(RENDERED_TABS.has(tab), `${alias} → ${tab}`);
  assert.equal(TAB_ALIASES.video_studio, 'creative_studio');
});

// ---------------------------------------------------------------- un seul envoi par demande

test('requestRoute : UN événement par demande, lu par un seul écouteur', () => {
  const bus = new EventTarget();
  const seen: RouteRequest[] = [];
  bus.addEventListener(NEXUS_ROUTE_EVENT, (e) => { const d = (e as CustomEvent).detail; if (isRouteRequest(d)) seen.push(d); });
  const intent = analyzeAssistantIntent('crée une appli de recettes');
  const route = routeForIntent(intent, 'crée une appli de recettes')!;
  assert.equal(requestRoute(route, bus), true);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].type, 'web_studio');
  // Un outil (non chat) n'envoie jamais le message dans le chat en plus.
  const tool = routeForIntent(analyzeAssistantIntent('compose une chanson'), 'compose une chanson')!;
  assert.equal(tool.type, 'tab');
});
test('isRouteRequest refuse les demandes mal formées', () => {
  for (const bad of [null, {}, { type: 'web_studio', kind: 'x' }, { type: 'tab', tab: '' }, { type: 'chat', prompt: 1 }]) {
    assert.equal(isRouteRequest(bad), false);
  }
});

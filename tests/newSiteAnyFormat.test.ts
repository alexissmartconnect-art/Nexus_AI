import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSiteFilesAnyFormat } from '../src/components/webStudio/webStudioParser';
import { parsePlanJson } from '../src/components/webStudio/localProSite';
import { generateSiteFromPrompt } from '../src/components/webStudio/webStudioSimpleGenerator';
import { parseLooseJson } from '../src/lib/looseJson';
import { extractWebFilesFromMessage } from '../src/lib/webArtifactExtractor';

const html = '<!DOCTYPE html>\n<html lang="fr">\n<head><title>Banane Néon Punk</title></head>\n<body>\n  <h1>BANANE NÉON PUNK</h1>\n  <p>Le fruit le plus rock.</p>\n</body>\n</html>';
const idx = (t: string) => parseSiteFilesAnyFormat(t).files.get('index.html') ?? '';
const assertSite = (t: string, label: string) => {
  const c = idx(t);
  assert.match(c, /<h1>BANANE NÉON PUNK<\/h1>/, label);
  assert.ok(!c.includes('\\n'), `${label} : pas de \\n littéral`);
};

test('Nouveau site : tous les formats des modèles gratuits donnent un index.html propre', () => {
  assertSite('Voici :\n```html\n' + html + '\n```', '```html');
  assertSite('=== FILE: index.html ===\n' + html + '\n=== END FILE ===', '=== FILE ===');
  assertSite('```json\n' + JSON.stringify({ files: [{ path: 'index.html', content: html }, { path: 'style.css', content: 'h1{color:#ff0}' }] }) + '\n```', 'JSON {files:[]}');
  assertSite(JSON.stringify({ 'index.html': html }), 'JSON {"index.html"}');
  assertSite('```json\n' + JSON.stringify({ taskId: 't', agentId: 'a', userId: 'u', steps: [{ stepId: 1, capability: 'execute', action: 'write_file', params: { path: '~/.cockpit/index.html', content: html } }] }) + '\n```', 'plan agent');
  assertSite(JSON.stringify(html).slice(1, -1), 'HTML échappé');
  assertSite(JSON.stringify(html), 'chaîne JSON-stringifiée');
  assertSite(html, 'HTML brut');
  assertSite('<body>\n  <h1>BANANE NÉON PUNK</h1>\n</body>', 'HTML sans DOCTYPE');
  assert.equal(parseSiteFilesAnyFormat('Désolé, je ne peux pas.').files.size, 0);
});

test('plan JSON presque valide (sortie réelle Agnes : "label="98") est réparé', () => {
  const broken = '```json\n{"businessName":"Paléosite","services":[{"title":"Visite","period "/kg"},],"stats":[{"value":"98","label="% de visiteurs recommandent"}],\n"tagline":"Voyage\nau cœur","x" "y"}\n```';
  const plan = parsePlanJson(broken);
  assert.equal(plan.businessName, 'Paléosite');
  assert.equal(plan.stats[0].label, '% de visiteurs recommandent');
  assert.equal(plan.services[0].period, '/kg');
  assert.equal(plan.x, 'y');
  assert.equal((parseLooseJson('{"a":[1,2,{"b":"c"') as any).a[0], 1, 'réponse tronquée refermée');
});

test('Nouveau site : un modèle qui renvoie un plan JSON cassé, puis du HTML échappé → site utilisable', async () => {
  let n = 0;
  const chat = async () => {
    n++;
    return { text: n <= 2 ? '{"businessName": oups' : JSON.stringify(html), model: 'free', provider: 'test' };
  };
  const site = await generateSiteFromPrompt({ prompt: 'site banane neon punk', chat });
  const index = site.files.find((f) => f.path === 'index.html')!.content;
  assert.match(index, /BANANE NÉON PUNK/);
  assert.ok(!index.includes('\\n'));
});

test('Nouveau site : le mode direct accepte un plan JSON (le modèle ignore la consigne)', async () => {
  const plan = { businessName: 'Dino Club', services: [{ title: 'Fouilles', description: 'Chasse aux fossiles' }] };
  let n = 0;
  const chat = async () => ({ text: ++n <= 2 ? 'pas de json' : '```json\n' + JSON.stringify(plan) + '\n```', model: 'free', provider: 'test' });
  const site = await generateSiteFromPrompt({ prompt: 'un site de dinosaure', chat });
  assert.match(site.files.find((f) => f.path === 'index.html')!.content, /Dino Club/);
});

test('#84 intact : le Chat décode toujours le plan agent', () => {
  const msg = '```json\n' + JSON.stringify({ taskId: 't', agentId: 'a', userId: 'u', steps: [{ stepId: 1, capability: 'execute', action: 'write', params: { path: 'index.html', content: html } }] }) + '\n```';
  const f = extractWebFilesFromMessage(msg).find((x) => x.path === 'index.html')!;
  assert.ok(!f.content.includes('\\n'));
});

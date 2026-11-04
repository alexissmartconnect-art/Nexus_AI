import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractWebFilesFromMessage, decodeEscapedContent } from '../src/lib/webArtifactExtractor';

const html = '<!DOCTYPE html>\n<html>\n<head><title>NEXUS SHOP</title></head>\n<body>\n  <h1>NEXUS SHOP</h1>\n  <span id="cart">0</span>\n</body>\n</html>';
const plan = {
  taskId: 't1', agentId: 'a', userId: 'u',
  steps: [
    { stepId: 1, capability: 'execute', action: 'write_file', params: { path: '~/.cockpit/shop/index.html', content: html } },
    { stepId: 2, capability: 'execute', action: 'write_file', params: { path: '~/.cockpit/shop/style.css', content: 'body {\n  margin: 0;\n}' } },
  ],
};
const message = "## 🎯 Plan d'Action Agent\n\nVoici le plan :\n\n```json\n" + JSON.stringify(plan, null, 2) + '\n```';

test("réponse « Plan d'Action Agent » : aucun « \\n » littéral dans l'Aperçu LIVE", () => {
  const files = extractWebFilesFromMessage(message);
  const index = files.find((f) => f.path === 'shop/index.html');
  assert.ok(index, 'index.html extrait du plan agent');
  assert.ok(!index.content.includes('\\n'), 'pas de \\n littéral');
  assert.match(index.content, /<h1>NEXUS SHOP<\/h1>\n/);
  assert.match(index.content, /<span id="cart">0<\/span>/);
  assert.ok(!index.content.includes('"steps"'), "pas le JSON du plan dans l'aperçu");
  assert.equal(files.find((f) => f.path === 'shop/style.css')?.content, 'body {\n  margin: 0;\n}');
});

test('contenu double-échappé (chaîne JSON-stringifiée) décodé', () => {
  const doubled = { ...plan, steps: [{ ...plan.steps[0], params: { path: 'index.html', content: JSON.stringify(html) } }] };
  const files = extractWebFilesFromMessage('```json\n' + JSON.stringify(doubled) + '\n```');
  const index = files.find((f) => f.path === 'index.html')!;
  assert.ok(!index.content.includes('\\n'));
  assert.match(index.content, /^<!DOCTYPE html>\n<html>/);
});

test('HTML brut échappé (hors JSON) décodé, HTML normal intact', () => {
  const raw = 'Voici : ' + JSON.stringify(html).slice(1, -1);
  const index = extractWebFilesFromMessage(raw).find((f) => f.path === 'index.html')!;
  assert.ok(!index.content.includes('\\n'));
  assert.match(index.content, /<h1>NEXUS SHOP<\/h1>/);
  assert.equal(decodeEscapedContent(html), html);
  const md = extractWebFilesFromMessage('```html\n' + html + '\n```');
  assert.match(md[0].content, /<h1>NEXUS SHOP<\/h1>\n/);
});

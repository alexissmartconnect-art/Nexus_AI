import test from 'node:test';
import assert from 'node:assert/strict';
import { selectFilesForEdit, EDIT_PROMPT_BUDGET } from '../src/components/webStudio/webStudioAgentOrchestrator';
const big = (path: string, n = 6000) => ({ path, content: '<p>' + 'x'.repeat(n) + '</p>' });
const site = ['index.html', 'about.html', 'contact.html', 'blog.html', 'shop.html', 'faq.html', 'team.html', 'style.css', 'script.js', 'a.html', 'b.html', 'c.html'].map((p) => big(p)) as any;
test('petit site : tout est envoyé', () => {
  const s = [big('index.html', 100), big('style.css', 100)] as any;
  assert.equal(selectFilesForEdit(s, 'change le titre').length, 2);
});
test('gros site : budget respecté, index + css pour le fond', () => {
  const p = selectFilesForEdit(site, 'mets le fond en rose');
  assert.ok(p.reduce((n: number, f: any) => n + f.content.length, 0) <= EDIT_PROMPT_BUDGET);
  const paths = p.map((f: any) => f.path);
  assert.ok(paths.includes('index.html') && paths.includes('style.css'));
});
test('gros site : la page nommée et le fichier ciblé sont choisis', () => {
  assert.ok(selectFilesForEdit(site, 'ajoute une photo sur la page faq').some((f: any) => f.path === 'faq.html'));
  assert.equal(selectFilesForEdit(site, 'change ça', 'team.html')[0].path, 'team.html');
});
import { applyEditBlocks } from '../src/components/webStudio/webStudioAgentOrchestrator';
test('blocs EDIT appliqués, autres fichiers intacts', () => {
  const files = [{ path: 'index.html', content: '<h1>Dino</h1>\n<p>a</p>' }, { path: 'style.css', content: 'body{margin:0}' }] as any;
  const r = applyEditBlocks(files, '=== EDIT: index.html ===\n<<<<<<< SEARCH\n<h1>Dino</h1>\n=======\n<h1>Super Dino</h1>\n>>>>>>> REPLACE\n=== END EDIT ===\n=== EDIT: style.css ===\n<<<<<<< SEARCH\n=======\nbody{background:pink}\n>>>>>>> REPLACE\n=== END EDIT ===');
  assert.equal(r.get('index.html'), '<h1>Super Dino</h1>\n<p>a</p>');
  assert.match(r.get('style.css')!, /margin:0}\nbody\{background:pink\}/);
  assert.equal(applyEditBlocks(files, '=== EDIT: index.html ===\n<<<<<<< SEARCH\nabsent\n=======\nx\n>>>>>>> REPLACE').size, 0);
});

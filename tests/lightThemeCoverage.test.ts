// Garde-fou thème clair : toute couleur sombre codée en dur dans src/ doit être remappée
// en mode clair. Si ce test échoue, lancer `node scripts/gen-light-theme.mjs` (ou utiliser
// une variable de thème) puis commiter la feuille régénérée.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
// @ts-ignore module .mjs sans types
import { collectTokens, renderCss, GENERATED_CSS } from '../scripts/light-theme-lib.mjs';

const root = process.cwd();

test('chaque classe sombre codée en dur a sa règle claire (feuille générée à jour)', () => {
  const tokens: Map<string, string | null> = collectTokens(root);
  const css = readFileSync(join(root, GENERATED_CSS), 'utf8');
  const missing = [...tokens.entries()].filter(([, rule]) => rule && !css.includes(rule)).map(([t]) => t);
  assert.deepEqual(missing, [], `Classes sombres sans équivalent clair : ${missing.join(', ')}`);
  assert.equal(css, renderCss(tokens));
});

test('les classes sombres usuelles sont bien remappées', () => {
  const css = readFileSync(join(root, GENERATED_CSS), 'utf8');
  for (const t of ['bg-black', 'text-white', 'border-white/10', 'bg-white/5']) {
    if (collectTokens(root).has(t)) assert.ok(css.includes(`[class~="${t}"]`), t);
  }
});

test('pas de fond sombre en style inline dans les composants (hors HTML d’aperçu iframe)', () => {
  // Feuilles autoportantes toujours sombres par design : le HTML d’aperçu iframe
  // et la planche d’export 1200×1600 (capturée par html2canvas / imprimée en PDF).
  const allow = new Set(['src/components/MarkdownRenderer.tsx', 'src/components/webStudio/WebAuditorTab.tsx', 'src/components/dossier/DossierExportSheet.tsx']);
  const bad: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d)) {
      const f = join(d, e);
      if (statSync(f).isDirectory()) walk(f);
      else if (/\.tsx$/.test(e)) {
        const rel = f.slice(root.length + 1).split(sep).join('/'); // normaliser en / : allow-list POSIX, checkout Windows
        if (allow.has(rel)) continue;
        const src = readFileSync(f, 'utf8');
        const re = /background(?:Color)?\s*:\s*['"`](#(?:0|1)[0-9a-fA-F]{2,5}|rgba?\(\s*(?:[0-3]?\d)\s*,\s*(?:[0-3]?\d)\s*,)/g;
        for (const m of src.matchAll(re)) bad.push(`${rel}: ${m[0]}`);
      }
    }
  };
  walk(join(root, 'src'));
  assert.deepEqual(bad, [], 'Utiliser une classe (remappée) ou var(--studio-bg) plutôt qu’un fond sombre inline');
});

import { test } from 'node:test';
import assert from 'node:assert';
import vm from 'node:vm';
import { TEMPLATE_PRESETS } from '../src/components/webStudio/webTemplatesData';

/**
 * Régression : le modèle « Neo-Spotlight » contenait des casts TypeScript (`as HTMLElement`)
 * dans script.js → « SyntaxError: Unexpected identifier 'as' » dans l'aperçu ET le site exporté,
 * tous les effets interactifs étaient morts. Chaque .js de modèle doit être du JavaScript valide.
 */
test('chaque fichier .js des modèles est du JavaScript navigateur valide', () => {
  let checked = 0;
  for (const tpl of TEMPLATE_PRESETS) {
    for (const f of tpl.defaultFiles.filter((x) => /\.m?js$/.test(x.path) && !/(?:^|\/)(?:vite|tailwind|postcss)\.config\./.test(x.path))) {
      assert.doesNotThrow(() => new vm.Script(f.content, { filename: `${tpl.id}/${f.path}` }), `${tpl.id}/${f.path}`);
      checked++;
    }
  }
  assert.ok(checked > 0);
});

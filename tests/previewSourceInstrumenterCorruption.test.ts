import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  instrumentHtmlWithSourceMapping,
  instrumentProjectFilesForPreview,
} from '../src/lib/previewSourceInstrumenter';
import { WebProjectFile } from '../src/components/webStudio/webStudioTypes';

/**
 * RÉGRESSION — bug « chat vs création » (panneau « Nouveau site ») :
 * l'iframe du panneau affichait « Uncaught SyntaxError: Invalid or unexpected
 * token » alors que le même HTML rendait parfaitement dans la carte du chat.
 *
 * Cause racine : instrumentHtmlWithSourceMapping appliquait un regex de balises
 * naive à CHAQUE ligne, y compris les lignes de scripts inline multi-lignes
 * (une comparaison `if (a < b && b > c)` était « interprétée » comme une balise
 * et corrompée) et les `>` situés dans des attributs cités
 * (onclick="if (stock > 0) add()").
 *
 * Ces tests verrouillent le comportement sûr :
 *  1. le corps des blocs <script>/<style>/<template>/commentaires est INTACT ;
 *  2. une `>` dans une valeur d'attribut citée ne casse plus la détection ;
 *  3. l'instrumentation des vraies balises HTML continue de fonctionner.
 */
describe('previewSourceInstrumenter — régression corruption iframe (chat → panneau)', () => {
  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <title>Cherry Neon Punk</title>
</head>
<body>
  <header class="site-header">
    <h1 class="brand">Cherry Neon Punk</h1>
  </header>
  <main>
    <section id="cart">
      <p class="stock">Stock disponible</p>
      <button class="add" onclick="if (stock > 0) addToCart('x')">Add</button>
    </section>
  </main>
  <script>
    var items = [1, 2, 3];
    var tpl = '<div class="box">' + 'contenu' + '</div>';
    function updateBadge() {
      if (items.length < 5 && items.length > 0) {
        document.title = items.length + ' items';
      }
      var sorted = items.filter(function (i) { return i < 10 && i > 2; });
      return sorted;
    }
    function arrow() {
      var r = items.map((x) => x < 3 ? x : x);
      return r;
    }
  </script>
</body>
</html>`;

  function instrument(content: string) {
    return instrumentProjectFilesForPreview([{ path: 'index.html', content }] as WebProjectFile[]);
  }

  test('script inline multi-lignes : le JS reste 100% intact (pas de SyntaxError)', () => {
    const { instrumentedFiles } = instrument(html);
    const out = instrumentedFiles[0].content;

    // Les comparaisons JS doivent rester EXACTES.
    assert.ok(
      out.includes('if (items.length < 5 && items.length > 0) {'),
      'la comparaison JS `a < b && b > c` doit être préservée telle quelle',
    );
    assert.ok(
      out.includes('var sorted = items.filter(function (i) { return i < 10 && i > 2; });'),
      'les comparaisons `i < 10 && i > 2` doivent être préservées',
    );
    assert.ok(
      out.includes("var tpl = '<div class=\"box\">' + 'contenu' + '</div>';"),
      'le HTML construit par concaténation de chaînes dans le script doit rester intact',
    );
    assert.ok(
      out.includes('var r = items.map((x) => x < 3 ? x : x);'),
      'les comparaisons dans les flèches doivent être préservées',
    );

    // Aucun attribut d'instrumentation à l'intérieur du bloc <script>.
    const scriptStart = out.indexOf('<script>');
    const scriptEnd = out.indexOf('</script>');
    assert.ok(scriptStart !== -1 && scriptEnd !== -1, 'le bloc <script> doit exister');
    const scriptBody = out.slice(scriptStart, scriptEnd);
    assert.ok(
      !scriptBody.includes('data-nexus-source-id'),
      'aucun data-nexus-source-id ne doit être injecté dans le corps du script',
    );

    // Le corps du script doit être byte-identique à l'original.
    const originalBody = html.slice(html.indexOf('<script>') + '<script>'.length, html.indexOf('</script>'));
    assert.equal(scriptBody.slice('<script>'.length), originalBody, 'corps du <script> identique à l\'original');
  });

  test('attribut onclick contenant ">" : la balise reste valide et instrumentée', () => {
    const { instrumentedFiles } = instrument(html);
    const out = instrumentedFiles[0].content;

    assert.ok(
      out.includes('onclick="if (stock > 0) addToCart(\'x\')"'),
      'l\'attribut onclick avec `>` doit rester intact',
    );
    assert.ok(
      /<button class="add" onclick="if \(stock > 0\) addToCart\('x'\)" data-nexus-source-id="nx_[a-z0-9]+">Add<\/button>/.test(out),
      'le <button> doit être instrumenté APRÈS ses attributs, sans texte parasite',
    );
    // L'attribut ne doit pas être tronqué puis refermé prématurément par une
    // injection de data-nexus-source-id à l'intérieur de la valeur citée.
    assert.ok(
      !/onclick="if \(stock [^"]*data-nexus-source-id/.test(out),
      'l\'attribut onclick ne doit pas être tronqué avant sa fin de citation',
    );
  });

  test('commentaire multi-lignes contenant du pseudo-code : intact', () => {
    const withComment = `<!DOCTYPE html>
<html lang="fr">
<head><title>Test</title></head>
<body>
  <!--
    Exemple : if (a < b && b > c) { console.log('ok'); }
    <div class="inside-comment">ne pas instrumenter</div>
  -->
  <div class="after">Après le commentaire</div>
</body>
</html>`;
    const { instrumentedFiles } = instrument(withComment);
    const out = instrumentedFiles[0].content;

    assert.ok(
      out.includes("if (a < b && b > c) { console.log('ok'); }"),
      'le pseudo-code dans le commentaire doit rester intact',
    );
    assert.ok(
      out.includes('<div class="inside-comment">ne pas instrumenter</div>'),
      'les balises dans le commentaire ne doivent pas être instrumentées',
    );
    assert.ok(
      /<div class="after" data-nexus-source-id="nx_[a-z0-9]+">Après le commentaire<\/div>/.test(out),
      'les balises APRÈS le commentaire doivent être instrumentées normalement',
    );
  });

  test('bloc <template> (Vue/Alpine) : le contenu reste intact', () => {
    const withTemplate = `<!DOCTYPE html>
<html lang="fr">
<head><title>Test</title></head>
<body>
  <template>
    <div class="row">
      <span>{{ a < b ? 'low' : 'high' }}</span>
    </div>
  </template>
  <div class="outside">Hors template</div>
</body>
</html>`;
    const { instrumentedFiles } = instrument(withTemplate);
    const out = instrumentedFiles[0].content;

    assert.ok(
      out.includes('{{ a < b ? \'low\' : \'high\' }}'),
      'les expressions de template doivent rester intactes',
    );
    assert.ok(
      !out.slice(out.indexOf('<template>'), out.indexOf('</template>')).includes('data-nexus-source-id'),
      'aucune instrumentation à l\'intérieur du <template>',
    );
    assert.ok(
      /<div class="outside" data-nexus-source-id="nx_[a-z0-9]+">Hors template<\/div>/.test(out),
      'les balises hors template doivent être instrumentées normalement',
    );
  });

  test('instrumentation des vraies balises : toujours fonctionnelle (manifeste fiable)', () => {
    const { instrumentedFiles, manifest } = instrument(html);
    const out = instrumentedFiles[0].content;

    assert.ok(out.includes('data-nexus-source-id='), 'les vraies balises doivent être instrumentées');
    assert.ok(
      /<h1 class="brand" data-nexus-source-id="nx_[a-z0-9]+">Cherry Neon Punk<\/h1>/.test(out),
      'le <h1> avec attributs cités doit être instrumenté sans casser ses attributs',
    );
    assert.ok(
      /<section id="cart" data-nexus-source-id="nx_[a-z0-9]+">/.test(out),
      'le <section id="cart"> doit être instrumenté',
    );

    const sourceIds = Object.keys(manifest);
    assert.ok(sourceIds.length >= 5, 'le manifeste doit contenir plusieurs entrées');
    for (const id of sourceIds) {
      const entry = manifest[id];
      assert.equal(entry.file, 'index.html');
      assert.ok(entry.line >= 1, 'numéro de ligne valide');
      assert.ok(!entry.tagName.startsWith('script'), 'aucune entrée de manifeste pour du script');
    }
  });

  test('idempotence : ré-instrumenter un HTML déjà instrumenté ne duplique pas l\'attribut', () => {
    const first = instrumentHtmlWithSourceMapping(html, 'index.html');
    const second = instrumentHtmlWithSourceMapping(first.instrumentedHtml, 'index.html');
    const buttonCount = (second.instrumentedHtml.match(/data-nexus-source-id=/g) || []).length;
    const originalCount = (first.instrumentedHtml.match(/data-nexus-source-id=/g) || []).length;
    assert.equal(buttonCount, originalCount, 'le nombre d\'attributs injectés doit rester stable');
  });
});

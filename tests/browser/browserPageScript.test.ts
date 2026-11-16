/**
 * Scripts injectés dans la page : validité, et comportement réel dans un DOM jsdom
 * (instantané, références, centre de clic, saisie). Aucun navigateur ni réseau nécessaire.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import {
  SNAPSHOT_EXPRESSION,
  callPage,
  elementCenterFn,
  extractPageFn,
  existsFn,
  focusFieldFn,
  pageSnapshotFn,
  pageTextFn,
  scrollFn,
  selectOptionFn,
} from '../../server/browser/pageScript';
import { parseBrowserAction } from '../../server/browser/session';

const EXPORTS = { pageSnapshotFn, elementCenterFn, focusFieldFn, scrollFn, existsFn, pageTextFn, selectOptionFn, extractPageFn };

function makeDom() {
  const dom = new JSDOM(
    `<!doctype html><html><head><title>Boutique test</title></head><body>
      <h1>Produits</h1>
      <input id="q" type="search" placeholder="Rechercher un produit" value="ancien" />
      <button id="go" type="button">Valider</button>
      <a id="link" href="/article">Article détaillé</a>
      <select id="country"><option value="fr">France</option><option value="be">Belgique</option></select>
      <div id="hidden" style="display:none"><button>Caché</button></div>
      <p>${'Texte de présentation. '.repeat(20)}</p>
      <table><caption>Tarifs</caption>
        <thead><tr><th>Offre</th><th>Prix</th></tr></thead>
        <tbody><tr><td>Simple</td><td>9 €</td></tr><tr><td>Duo</td><td>19 €</td></tr></tbody>
      </table>
      <form action="/recherche" method="get">
        <label>Ville <input name="ville" placeholder="Lyon" required /></label>
        <select name="rayon"><option value="10">10 km</option></select>
        <button type="submit">Chercher</button>
      </form>
      <h2>Notre sélection</h2>
      <a href="/article">Article détaillé</a><a href="https://exemple.fr/article">Doublon</a>
    </body></html>`,
    { url: 'https://exemple.fr/catalogue' },
  );
  // jsdom ne calcule pas les boîtes : on simule une géométrie réaliste.
  dom.window.Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
    return { left: 10, top: 20, width: 100, height: 30, right: 110, bottom: 50, x: 10, y: 20, toJSON: () => ({}) } as DOMRect;
  };
  dom.window.Element.prototype.scrollIntoView = function scrollIntoView() { /* no-op jsdom */ };
  return dom;
}

function runInPage(fn: (...args: never[]) => unknown, dom: JSDOM, ...args: Array<string | number | boolean>) {
  // Même préambule que le serveur : les helpers de bundler (__name) doivent exister dans la page.
  const factory = new Function(
    'document', 'window', 'location',
    'const { HTMLElement, HTMLInputElement, HTMLTextAreaElement, HTMLAnchorElement, HTMLSelectElement, Event } = window;'
      + 'const __name = (value) => value; return (' + fn.toString() + ').apply(null, ' + JSON.stringify(args) + ')',
  );
  return factory(dom.window.document, dom.window, dom.window.location) as unknown;
}

describe('scripts de page : validité JavaScript', () => {
  it('chaque fonction exécutée dans la page est sérialisable et syntaxiquement valide', () => {
    for (const [name, fn] of Object.entries(EXPORTS)) {
      assert.doesNotThrow(() => new Function(`return (${fn.toString()})`), name);
    }
    assert.doesNotThrow(() => new Function(`return (${SNAPSHOT_EXPRESSION})`));
    assert.ok(SNAPSHOT_EXPRESSION.includes('function pageSnapshotFn'));
  });

  it('callPage transmet des arguments JSON sûrs', () => {
    const expr = callPage(elementCenterFn, 3);
    assert.ok(expr.includes('[3]'));
    assert.doesNotThrow(() => new Function(`return ${expr}`));
    const quoted = callPage(selectOptionFn, 2, 'l\'option "x"');
    assert.ok(quoted.includes('l\'option \\"x\\"'));
  });
});

describe('scripts de page : comportement réel sur un DOM', () => {
  it('l’instantané numérote les éléments visibles et ignore les cachés', () => {
    const dom = makeDom();
    const raw = runInPage(pageSnapshotFn, dom);
    assert.equal(typeof raw, 'string');
    const snap = JSON.parse(raw as string);
    assert.equal(snap.title, 'Boutique test');
    assert.equal(snap.url, 'https://exemple.fr/catalogue');
    assert.ok(snap.text.includes('Produits'));
    const labels = snap.elements.map((e: { name: string }) => e.name);
    assert.ok(labels.some((l: string) => l.includes('Rechercher un produit')), JSON.stringify(labels));
    assert.ok(labels.includes('Valider'));
    assert.ok(labels.some((l: string) => l.includes('Article')));
    assert.ok(!labels.includes('Caché'), 'un bouton display:none ne doit pas être proposé');
    assert.equal(dom.window.document.querySelector('#q')?.getAttribute('data-nexus-ref'), '1');
    assert.deepEqual(snap.scroll, { y: 0, maxY: 0 });
    assert.deepEqual(snap.elements[0].box, { x: 10, y: 20, w: 100, h: 30 }, 'la boîte sert aux repères sur la capture');
  });

  it('n’expose jamais la valeur d’un champ protégé (mot de passe, paiement)', () => {
    const dom = new JSDOM(
      `<!doctype html><html><body>
        <label>Identifiant <input name="user" value="ada" /></label>
        <input type="password" name="secret-code" value="MotDePasse123!" />
        <input type="text" name="cvv" value="123" />
        <input type="text" name="libre" value="visible" />
      </body></html>`,
      { url: 'https://exemple.fr/connexion' },
    );
    dom.window.Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
      return { left: 10, top: 20, width: 100, height: 30, right: 110, bottom: 50, x: 10, y: 20, toJSON: () => ({}) } as DOMRect;
    };
    dom.window.Element.prototype.scrollIntoView = function scrollIntoView() { /* no-op jsdom */ };
    const raw = runInPage(pageSnapshotFn, dom) as string;
    assert.ok(!raw.includes('MotDePasse123!'), 'un mot de passe ne doit jamais apparaître dans l’instantané');
    assert.ok(!raw.includes('123'), 'un code de carte ne doit pas être renvoyé comme valeur');
    const snap = JSON.parse(raw);
    const names = snap.elements.map((e: { name: string }) => e.name);
    assert.ok(names.includes('ada'), 'l’identifiant ordinaire reste observable');
    assert.ok(!snap.elements.some((e: { value?: string }) => e.value === 'MotDePasse123!'));
    assert.ok(!snap.elements.some((e: { value?: string }) => e.value === '123'));
    assert.ok(snap.elements.some((e: { value?: string }) => e.value === 'visible'), 'une saisie ordinaire reste observable');
  });

  it('le centre de clic correspond à la géométrie de l’élément', () => {
    const dom = makeDom();
    runInPage(pageSnapshotFn, dom);
    const point = JSON.parse(runInPage(elementCenterFn, dom, 2) as string);
    assert.equal(point.x, 60);
    assert.equal(point.y, 35);
    assert.equal(runInPage(elementCenterFn, dom, 99), '', 'référence inconnue = chaîne vide');
  });

  it('la saisie vide le champ et le focalise', () => {
    const dom = makeDom();
    runInPage(pageSnapshotFn, dom);
    const out = runInPage(focusFieldFn, dom, 1, true);
    assert.equal(out, 'ok');
    const input = dom.window.document.querySelector('#q') as HTMLInputElement;
    assert.equal(input.value, '');
    assert.equal(dom.window.document.activeElement, input);
    assert.equal(runInPage(focusFieldFn, dom, 42, true), 'missing');
  });

  it('la sélection d’option renvoie un statut explicite', () => {
    const dom = makeDom();
    runInPage(pageSnapshotFn, dom);
    assert.equal(runInPage(selectOptionFn, dom, 4, 'Belgique'), 'ok');
    const select = dom.window.document.querySelector('#country') as HTMLSelectElement;
    assert.equal(select.value, 'be');
    assert.equal(runInPage(selectOptionFn, dom, 4, 'Espagne'), 'not-found');
  });

  it('les utilitaires de lecture et de défilement répondent', () => {
    const dom = makeDom();
    assert.equal(runInPage(existsFn, dom, 'button'), 'yes');
    assert.equal(runInPage(existsFn, dom, 'pas un sélecteur [[ '), 'invalid');
    const text = runInPage(pageTextFn, dom, 120) as string;
    assert.ok(text.length > 0 && text.length <= 120, `longueur ${text.length}`);
    assert.match(text, /Produits/);
    const scroll = JSON.parse(runInPage(scrollFn, dom, 120, 0) as string);
    assert.equal(typeof scroll.y, 'number');
  });
});

describe('scripts de page : extraction structurée', () => {
  const extract = (kind: string, limit = 50) => JSON.parse(runInPage(extractPageFn, makeDom(), kind, limit) as string);

  it('extrait les liens absolus, sans doublon', () => {
    const out = extract('links');
    assert.equal(out.kind, 'links');
    const hrefs = out.links.map((l: { href: string }) => l.href);
    assert.ok(hrefs.includes('https://exemple.fr/article'));
    assert.equal(hrefs.filter((h: string) => h === 'https://exemple.fr/article').length, 1, 'pas de doublon');
    assert.ok(out.links.every((l: { text: string }) => typeof l.text === 'string'));
  });

  it('extrait les tableaux avec en-têtes et lignes', () => {
    const out = extract('tables');
    assert.equal(out.tables.length, 1);
    assert.equal(out.tables[0].caption, 'Tarifs');
    assert.deepEqual(out.tables[0].headers, ['Offre', 'Prix']);
    assert.deepEqual(out.tables[0].rows, [['Simple', '9 €'], ['Duo', '19 €']]);
  });

  it('extrait les formulaires sans lire les valeurs saisies', () => {
    const out = extract('forms');
    assert.equal(out.forms.length, 1);
    const fields = out.forms[0].fields;
    const ville = fields.find((f: { name?: string }) => f.name === 'ville');
    assert.equal(ville.type, 'text');
    assert.equal(ville.placeholder, 'Lyon');
    assert.equal(ville.required, true);
    assert.ok(ville.label.includes('Ville'));
    assert.ok(!('value' in ville), 'aucune valeur de champ ne doit être extraite');
    assert.ok(fields.some((f: { name?: string }) => f.name === 'rayon'));
    assert.equal(out.forms[0].method, 'GET');
  });

  it('extrait les titres et borne le texte', () => {
    const headings = extract('headings');
    assert.ok(headings.headings.some((h: { text: string }) => h.text.includes('Produits')));
    assert.ok(headings.headings.some((h: { text: string }) => h.text.includes('Notre sélection')));
    const text = extract('text', 2);
    assert.ok(text.text.length >= 300, 'au moins 2 × 150 caractères');
    assert.ok(text.text.length <= 1000, 'texte borné');
    assert.equal(typeof text.truncated, 'boolean');
  });

  it('un type inconnu retombe sur le texte (jamais de plantage)', () => {
    const out = extract('captcha');
    assert.equal(typeof out.text, 'string');
  });
});

describe('validation des actions du navigateur', () => {
  it('accepte les actions prévues et borne leurs paramètres', () => {
    assert.deepEqual(parseBrowserAction({ type: 'click', ref: 3 }), { ok: true, action: { type: 'click', ref: 3 } });
    assert.deepEqual(parseBrowserAction({ type: 'click', x: 10, y: 20 }), { ok: true, action: { type: 'click', x: 10, y: 20 } });
    const typed = parseBrowserAction({ type: 'type', ref: 1, text: 'bonjour', submit: true });
    assert.equal(typed.ok && typed.action.type === 'type' && typed.action.submit, true);
    assert.equal(parseBrowserAction({ type: 'scroll' }).ok, true);
    assert.equal(parseBrowserAction({ type: 'press', key: 'Enter' }).ok, true);
    assert.equal(parseBrowserAction({ type: 'press', key: 'a' }).ok, true);
    assert.equal(parseBrowserAction({ type: 'back' }).ok, true);
  });

  it('refuse les actions inconnues et les valeurs hors limites', () => {
    for (const bad of [
      { type: 'exec', code: 'alert(1)' },
      { type: 'click' },
      { type: 'click', ref: 0 },
      { type: 'type', text: '' },
      { type: 'type', text: 'x'.repeat(4001) },
      { type: 'press', key: 'Commande' },
      { type: 'scroll', dy: 999_999 },
      { type: 'wait', ms: 999_999 },
      { type: 'tab_select' },
      {},
      null,
    ]) {
      assert.equal(parseBrowserAction(bad).ok, false, JSON.stringify(bad));
    }
  });
});

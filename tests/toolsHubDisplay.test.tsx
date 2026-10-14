import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { JSDOM } from 'jsdom';

/**
 * Tests d'intégration DOM du Hub des Outils, de la palette ⌘K et de la roue
 * radiale : affichage des raccourcis, disposition par thème, favoris,
 * historiques et lancement clavier réel.
 */

type Win = any;
let dom: JSDOM;
let win: Win;
let container: HTMLElement;
let createRootFn: any;
let actFn: any;
let originals: Record<string, unknown> = {};

function setupDom() {
  dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost:3000/',
    pretendToBeVisual: true,
  });
  win = dom.window as unknown as Win;
  const g = globalThis as unknown as Record<string, unknown>;
  originals = {
    window: g.window,
    document: g.document,
    navigator: g.navigator,
    HTMLElement: g.HTMLElement,
    Element: g.Element,
    Node: g.Node,
    Event: g.Event,
    KeyboardEvent: g.KeyboardEvent,
    MouseEvent: g.MouseEvent,
    CustomEvent: g.CustomEvent,
    localStorage: g.localStorage,
    getComputedStyle: g.getComputedStyle,
    requestAnimationFrame: g.requestAnimationFrame,
    cancelAnimationFrame: g.cancelAnimationFrame,
    IS_REACT_ACT_ENVIRONMENT: g.IS_REACT_ACT_ENVIRONMENT,
    matchMedia: g.matchMedia,
  };

  g.window = win;
  g.document = win.document;
  Object.defineProperty(g, 'navigator', { value: win.navigator, configurable: true });
  for (const key of [
    'HTMLElement',
    'Element',
    'Node',
    'Event',
    'KeyboardEvent',
    'MouseEvent',
    'CustomEvent',
    'localStorage',
    'getComputedStyle',
  ]) {
    g[key] = win[key];
  }
  g.requestAnimationFrame = (cb: (t: number) => void) => setTimeout(() => cb(Date.now()), 0);
  g.cancelAnimationFrame = (id: number) => clearTimeout(id);
  g.IS_REACT_ACT_ENVIRONMENT = true;
  win.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    onchange: null,
    dispatchEvent: () => false,
  });
  win.scrollTo = () => {};
  win.Element.prototype.scrollIntoView = () => {};
  g.matchMedia = win.matchMedia;
  container = win.document.getElementById('root') as HTMLElement;
}

function restoreDom() {
  const g = globalThis as unknown as Record<string, unknown>;
  Object.entries(originals).forEach(([key, value]) => {
    if (key === 'navigator') {
      Object.defineProperty(g, 'navigator', { value, configurable: true });
      return;
    }
    g[key] = value;
  });
  dom.window.close();
}

function pressKey(key: string, init: Record<string, boolean> = {}) {
  win.dispatchEvent(
    new win.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  );
}

function click(node: Element | null | undefined) {
  assert.ok(node, 'élément introuvable pour le clic');
  node.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
}

function findButton(predicate: (button: HTMLButtonElement) => boolean): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll('button')).find((button) =>
    predicate(button as HTMLButtonElement)
  ) as HTMLButtonElement | undefined;
}

function typeInto(node: HTMLInputElement | null, value: string) {
  assert.ok(node, 'champ de recherche introuvable');
  const setter = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')?.set;
  assert.ok(setter, 'setter value indisponible');
  setter.call(node, value);
  node.dispatchEvent(new win.Event('input', { bubbles: true }));
}

describe('Affichage des raccourcis & disposition des outils par thème', () => {
  let hubModule: any;
  let paletteModule: any;
  let radialModule: any;
  let catalog: any;
  let prefs: any;

  before(async () => {
    setupDom();
    const react = await import('react');
    const client = await import('react-dom/client');
    actFn = react.act ?? (react as any).unstable_act;
    createRootFn = client.createRoot;
    hubModule = await import('../src/components/OriginalToolsHubModal.js');
    paletteModule = await import('../src/components/CommandPalette.js');
    radialModule = await import('../src/components/RadialActionWheelModal.js');
    catalog = await import('../src/lib/toolsCatalog.js');
    prefs = await import('../src/lib/toolPreferences.js');
  });

  after(async () => {
    // Laisse les boucles d'animation (motion/react) se terminer avant de
    // refermer la fenêtre jsdom, sinon des callbacks orphelins tournent.
    await new Promise((resolve) => setTimeout(resolve, 60));
    restoreDom();
  });

  test('le Hub affiche une section par thème, une carte par outil et un keycap par raccourci', async () => {
    win.localStorage.clear();
    const root = createRootFn(container);
    await actFn(async () => {
      root.render(
        React.createElement(hubModule.OriginalToolsHubModal, {
          isOpen: true,
          onClose: () => {},
          onNavigateTab: () => {},
          activeTab: 'orchestrator',
        })
      );
    });

    const html = container.innerHTML;
    assert.equal(
      (html.match(/tools-section-/g) || []).length,
      catalog.THEME_ORDER.length,
      'chaque univers thématique doit avoir sa section'
    );
    assert.equal(
      (html.match(/Ouvrir l&#x27;outil|Ouvrir l'outil/g) || []).length,
      catalog.SYSTEM_TOOLS_CATALOG.length,
      'tous les outils doivent être affichés'
    );
    assert.ok((html.match(/<kbd/g) || []).length >= catalog.SYSTEM_TOOLS_CATALOG.length);
    assert.ok(html.includes('Ouvert'), 'l’outil correspondant à l’onglet actif doit être signalé');
    root.unmount();
  });

  test('la touche d’un outil lance son onglet et alimente l’historique des récents', async () => {
    win.localStorage.clear();
    const navigated: string[] = [];
    const root = createRootFn(container);
    await actFn(async () => {
      root.render(
        React.createElement(hubModule.OriginalToolsHubModal, {
          isOpen: true,
          onClose: () => {},
          onNavigateTab: (tab: string) => navigated.push(tab),
        })
      );
    });

    await actFn(async () => {
      pressKey('w');
    });
    assert.deepEqual(navigated, ['project_auditor'], 'Alt+W / W doit ouvrir l’Usine Web 360');
    assert.deepEqual(prefs.getRecentToolIds(), ['project_auditor']);

    navigated.length = 0;
    await actFn(async () => {
      pressKey('k');
    });
    assert.deepEqual(navigated, ['api_vault']);
    assert.deepEqual(prefs.getRecentToolIds(), ['api_vault', 'project_auditor']);

    // Une touche non attribuée ne doit rien déclencher
    navigated.length = 0;
    await actFn(async () => {
      pressKey('z');
    });
    assert.deepEqual(navigated, []);
    root.unmount();
  });

  test('la navigation clavier ↑ ↓ + Entrée ouvre l’outil focalisé', async () => {
    win.localStorage.clear();
    const navigated: string[] = [];
    const root = createRootFn(container);
    await actFn(async () => {
      root.render(
        React.createElement(hubModule.OriginalToolsHubModal, {
          isOpen: true,
          onClose: () => {},
          onNavigateTab: (tab: string) => navigated.push(tab),
        })
      );
    });

    await actFn(async () => {
      pressKey('ArrowDown');
      pressKey('ArrowDown');
      pressKey('Enter');
    });
    assert.equal(navigated.length, 1);
    assert.equal(navigated[0], 'technical_audit', '3e outil de l’ordre catalogue');
    root.unmount();
  });

  test('les préférences de disposition (thème/fonction, densité, tri) sont persistées', async () => {
    win.localStorage.clear();
    const root = createRootFn(container);
    await actFn(async () => {
      root.render(
        React.createElement(hubModule.OriginalToolsHubModal, {
          isOpen: true,
          onClose: () => {},
          onNavigateTab: () => {},
        })
      );
    });

    await actFn(async () => {
      click(findButton((button) => (button.textContent || '').includes('Par fonction')));
    });
    let html = container.innerHTML;
    assert.ok(html.includes('Générer &amp; Créer') || html.includes('Générer & Créer'));
    assert.ok(html.includes('Protéger &amp; Contrôler') || html.includes('Protéger & Contrôler'));

    await actFn(async () => {
      click(findButton((button) => (button.getAttribute('title') || '').includes('densité')));
    });
    await actFn(async () => {
      click(findButton((button) => (button.getAttribute('title') || '').includes('Tri :')));
    });

    const stored = JSON.parse(win.localStorage.getItem('nexus_tools_layout_v1') || '{}');
    assert.equal(stored.groupMode, 'function');
    assert.equal(stored.density, 'compact');
    assert.ok(['catalog', 'alpha', 'shortcut'].includes(stored.sortMode));
    root.unmount();
  });

  test('l’antisèche des raccourcis expose les raccourcis globaux et ceux des outils', async () => {
    win.localStorage.clear();
    const root = createRootFn(container);
    await actFn(async () => {
      root.render(
        React.createElement(hubModule.OriginalToolsHubModal, {
          isOpen: true,
          onClose: () => {},
          onNavigateTab: () => {},
        })
      );
    });

    await actFn(async () => {
      click(findButton((button) => (button.getAttribute('title') || '').includes('antisèche')));
    });
    const html = container.innerHTML;
    assert.ok(html.includes('Palette de commandes'));
    assert.ok(html.includes('Lancement direct des outils'));
    catalog.GLOBAL_SHORTCUTS.forEach((shortcut: any) => {
      const escapedLabel = shortcut.label.replace(/&/g, '&amp;');
      assert.ok(
        html.includes(shortcut.label) || html.includes(escapedLabel),
        `raccourci global manquant: ${shortcut.label}`
      );
    });
    root.unmount();
  });

  test('les favoris épinglés remontent dans le Hub, la roue radiale et la palette', async () => {
    win.localStorage.clear();
    win.localStorage.setItem('nexus_tools_favorites_v1', JSON.stringify(['budget']));
    win.localStorage.setItem('nexus_tools_recents_v1', JSON.stringify(['arena']));

    const root = createRootFn(container);
    await actFn(async () => {
      root.render(
        React.createElement(hubModule.OriginalToolsHubModal, {
          isOpen: true,
          onClose: () => {},
          onNavigateTab: () => {},
        })
      );
    });
    let html = container.innerHTML;
    assert.ok(html.includes('Favoris'), 'rail favoris attendu');
    assert.ok(html.includes('Récents'), 'rail récents attendu');

    await actFn(async () => {
      root.render(
        React.createElement(radialModule.RadialActionWheelModal, {
          isOpen: true,
          onClose: () => {},
          onNavigate: () => {},
          onOpenCommandPalette: () => {},
          activeTab: 'arena',
        })
      );
    });
    html = container.innerHTML;
    assert.ok(html.includes('Finance &amp; Coûts') || html.includes('Finance & Coûts'));
    assert.ok(html.includes('Actif'), 'l’onglet actif doit être marqué dans la roue');
    assert.equal((html.match(/<section/g) || []).length, catalog.THEME_ORDER.length);

    await actFn(async () => {
      root.render(
        React.createElement(paletteModule.CommandPalette, {
          isOpen: true,
          onClose: () => {},
          onNavigate: () => {},
          onSelectPrompt: () => {},
          onSelectModel: () => {},
        })
      );
    });
    html = container.innerHTML;
    assert.ok(html.includes('Favoris &amp; Récents') || html.includes('Favoris & Récents'));
    root.unmount();
  });

  test('la palette ⌘K groupe les outils par thème et ouvre l’outil sélectionné', async () => {
    win.localStorage.clear();
    const navigated: string[] = [];
    const root = createRootFn(container);
    await actFn(async () => {
      root.render(
        React.createElement(paletteModule.CommandPalette, {
          isOpen: true,
          onClose: () => {},
          onNavigate: (tab: string) => navigated.push(tab),
          onSelectPrompt: () => {},
          onSelectModel: () => {},
          onOpenToolsHub: () => navigated.push('__hub__'),
          isAdmin: true,
        })
      );
    });

    const html = container.innerHTML;
    assert.ok(html.includes('Navigation Rapide'));
    assert.ok(html.includes('Web &amp; Code'));
    assert.ok(html.includes('Mod&egrave;les IA') || html.includes('Modèles IA'));
    assert.ok(html.includes('Prompts Recommand'));

    typeInto(container.querySelector('#commandPaletteInput'), 'devis');
    await actFn(async () => {});
    await actFn(async () => {
      pressKey('Enter');
    });
    assert.deepEqual(navigated, ['budget'], '« devis » doit mener au contrôleur de coûts');
    root.unmount();
  });

  test('la roue radiale liste tous les outils du catalogue sans duplication', async () => {
    win.localStorage.clear();
    const navigated: string[] = [];
    const root = createRootFn(container);
    await actFn(async () => {
      root.render(
        React.createElement(radialModule.RadialActionWheelModal, {
          isOpen: true,
          onClose: () => {},
          onNavigate: (tab: string) => navigated.push(tab),
          onOpenCommandPalette: () => navigated.push('__palette__'),
          activeTab: 'home',
          onOpenToolsHub: () => navigated.push('__hub__'),
        })
      );
    });

    const buttons = Array.from(container.querySelectorAll('button[title]')) as HTMLButtonElement[];
    const toolTitles = buttons
      .map((button) => button.getAttribute('title') || '')
      .filter((title) => catalog.SYSTEM_TOOLS_CATALOG.some((tool: any) => title.startsWith(tool.name)));
    assert.equal(toolTitles.length, catalog.SYSTEM_TOOLS_CATALOG.length);

    await actFn(async () => {
      typeInto(container.querySelector('input[aria-label="Filtrer les studios"]'), 'manus');
    });
    await actFn(async () => {});
    const filtered = Array.from(container.querySelectorAll('button[title]'))
      .map((button) => button.getAttribute('title') || '')
      .filter((title) => title.startsWith('Navigateur Autonome'));
    assert.equal(filtered.length, 1);
    root.unmount();
  });
});

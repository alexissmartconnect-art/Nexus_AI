import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { JSDOM } from 'jsdom';

/**
 * Tests d'intégration DOM du Hub des Outils, de la palette ⌘K, de la roue
 * radiale et de la navigation principale : affichage des raccourcis,
 * disposition par thème, favoris, historique et lancement clavier réel.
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
  (win.document.activeElement || win.document.body).dispatchEvent(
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
  let topBarModule: any;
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
    topBarModule = await import('../src/components/NexusTopBar.js');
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
    await actFn(async () => root.unmount());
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
          onNavigateTab: (tab: string) => { navigated.push(tab); },
        })
      );
    });

    (win.document.activeElement as HTMLElement)?.blur();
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
    await actFn(async () => root.unmount());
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
          onNavigateTab: (tab: string) => { navigated.push(tab); },
        })
      );
    });

    await actFn(async () => pressKey('ArrowDown'));
    await actFn(async () => pressKey('ArrowDown'));
    await actFn(async () => pressKey('Enter'));
    assert.equal(navigated.length, 1);
    assert.equal(navigated[0], 'technical_audit', '3e outil de l’ordre catalogue');
    await actFn(async () => root.unmount());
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
    await actFn(async () => root.unmount());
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
    await actFn(async () => root.unmount());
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
    await actFn(async () => root.unmount());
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
          onNavigate: (tab: string) => { navigated.push(tab); },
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

    await actFn(async () => typeInto(container.querySelector('#commandPaletteInput'), 'devis'));
    await actFn(async () => {
      pressKey('Enter');
    });
    assert.deepEqual(navigated, ['budget'], '« devis » doit mener au contrôleur de coûts');
    await actFn(async () => root.unmount());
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
          onNavigate: (tab: string) => { navigated.push(tab); },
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
    await actFn(async () => root.unmount());
  });

  function surfaceComponent(surface: string) {
    return surface === 'hub' ? hubModule.OriginalToolsHubModal
      : surface === 'palette' ? paletteModule.CommandPalette
      : surface === 'roue' ? radialModule.RadialActionWheelModal : topBarModule.NexusTopBar;
  }
  async function mountSurface(surface: string, props: Record<string, unknown> = {}) {
    const root = createRootFn(container);
    await actFn(async () => root.render(React.createElement(surfaceComponent(surface), {
      isOpen: true, onClose: () => {}, activeTab: 'home',
      onNavigate: () => {}, onNavigateTab: () => {},
      onSelectModel: () => {}, onSelectPrompt: () => {}, onOpenCommandPalette: () => {},
      apiKeys: [], isVaultLocked: false, onToggleVaultLock: () => {}, onOpenSettings: () => {},
      ...props,
    })));
    return root;
  }
  function toolNode(id: string): Element {
    const tool = catalog.SYSTEM_TOOLS_CATALOG.find((tool: any) => tool.id === id);
    const node = Array.from(container.querySelectorAll('[role="button"],button')).find((node) =>
      node.getAttribute('aria-label')?.startsWith(tool.name)
      || node.getAttribute('title')?.startsWith(tool.name)
      || node.textContent?.includes(tool.name));
    assert.ok(node, `outil ${id} absent`);
    return node;
  }

  for (const surface of ['hub', 'palette', 'roue']) {
    test(`${surface} : les 16 destinations passent par le lanceur commun`, async () => {
      for (const tool of catalog.SYSTEM_TOOLS_CATALOG) {
        win.localStorage.clear();
        const calls: string[] = [];
        const navigate = (tab: string) => { calls.push(tab); };
        const root = await mountSurface(surface, {
          onNavigate: navigate, onNavigateTab: navigate,
          onOpenJarvis: () => { calls.push('orb_voice'); },
          onOpenJarvisVoice: () => { calls.push('orb_voice'); },
          onOpenTranscriber: () => { calls.push('transcriber'); },
        });
        try {
          await actFn(async () => click(toolNode(tool.id)));
          assert.deepEqual(calls, [tool.target]);
          assert.deepEqual(prefs.getRecentToolIds(), [tool.id]);
        } finally { await actFn(async () => root.unmount()); }
      }
    });

    test(`${surface} : modale indisponible, cause affichée sans fermeture ni récent`, async () => {
      win.localStorage.clear();
      let closed = 0;
      const root = await mountSurface(surface, { onClose: () => { closed++; } });
      try {
        await actFn(async () => click(toolNode('transcriber_audio')));
        assert.match(container.querySelector('[role="alert"]')?.textContent || '', /gestionnaire absent.*transcriber/);
        assert.equal(closed, 0);
        assert.deepEqual(prefs.getRecentToolIds(), []);
        assert.ok(toolNode('transcriber_audio'));
      } finally { await actFn(async () => root.unmount()); }
    });

    test(`${surface} : rejet asynchrone réel, aucun succès fictif`, async () => {
      win.localStorage.clear();
      let closed = 0;
      const reject = async () => { throw new Error('Route indisponible : accès refusé'); };
      const root = await mountSurface(surface, { onClose: () => { closed++; }, onNavigate: reject, onNavigateTab: reject });
      try {
        await actFn(async () => click(toolNode('budget')));
        assert.match(container.querySelector('[role="alert"]')?.textContent || '', /Route indisponible : accès refusé/);
        assert.equal(closed, 0);
        assert.deepEqual(prefs.getRecentToolIds(), []);
      } finally { await actFn(async () => root.unmount()); }
    });

    test(`${surface} : double clic pendant l’ouverture, un seul appel`, async () => {
      win.localStorage.clear();
      let accept: () => void;
      let calls = 0;
      let closed = 0;
      const navigate = () => { calls++; return new Promise<void>((resolve) => { accept = resolve; }); };
      const root = await mountSurface(surface, { onClose: () => { closed++; }, onNavigate: navigate, onNavigateTab: navigate });
      try {
        await actFn(async () => {
          const node = toolNode('arena');
          click(node); click(node);
        });
        assert.equal(calls, 1);
        assert.equal(closed, 0);
        assert.deepEqual(prefs.getRecentToolIds(), []);
        assert.match(container.querySelector('[role="status"]')?.textContent || '', /Ouverture en cours/);
        await actFn(async () => accept());
        assert.deepEqual(prefs.getRecentToolIds(), ['arena']);
        if (surface !== 'barre') assert.equal(closed, 1);
      } finally { await actFn(async () => root.unmount()); }
    });
  }

  test('Barre : destinations principales claires et accès direct au coffre API', async () => {
    const navigated: string[] = [];
    const root = await mountSurface('barre', { onNavigateTab: (tab: string) => { navigated.push(tab); } });
    try {
      await actFn(async () => click(findButton((button) => button.title === 'Aller à l’Orbe NEXUS')));
      await actFn(async () => click(findButton((button) => button.title === 'Chat multi-IA')));
      await actFn(async () => click(findButton((button) => button.title === 'Usine Web')));
      await actFn(async () => click(findButton((button) => button.title === 'Ajouter vos clés API personnelles')));
      assert.deepEqual(navigated, ['home', 'orchestrator', 'project_auditor', 'api_vault']);
    } finally { await actFn(async () => root.unmount()); }
  });

  test('Barre : un seul accès Outils ouvre le Hub organisé', async () => {
    let opened = 0;
    const root = await mountSurface('barre', { onOpenToolsHub: () => { opened++; } });
    try {
      await actFn(async () => click(findButton((button) => button.title === 'Explorer tous les studios et outils')));
      assert.equal(opened, 1);
    } finally { await actFn(async () => root.unmount()); }
  });

  test('Barre : un refus plein écran ne simule pas un état actif', async () => {
    let toggled = 0;
    win.document.documentElement.requestFullscreen = async () => { throw new Error('Permission refusée'); };
    const root = await mountSurface('barre', { onToggleImmersiveMode: () => { toggled++; } });
    try {
      await actFn(async () => click(container.querySelector('[aria-label="Ouvrir les réglages et raccourcis"]')));
      await actFn(async () => click(findButton((button) => button.getAttribute('role') === 'menuitem' && button.textContent?.includes('Mode plein écran'))));
      assert.match(container.querySelector('[role="alert"]')?.textContent || '', /Plein écran indisponible.*Permission refusée/);
      assert.equal(toggled, 0);

      await actFn(async () => click(container.querySelector('[aria-label="Ouvrir les réglages et raccourcis"]')));
      assert.ok(findButton((button) => button.getAttribute('role') === 'menuitem' && button.textContent?.includes('Mode plein écran')));
    } finally {
      delete win.document.documentElement.requestFullscreen;
      await actFn(async () => root.unmount());
    }
  });

  test('Hub : lettres ignorées pendant la saisie, Entrée sur un favori non détournée', async () => {
    win.localStorage.clear();
    let calls = 0;
    const root = await mountSurface('hub', { onNavigateTab: () => { calls++; } });
    try {
      const input = container.querySelector('input')!;
      input.focus();
      await actFn(async () => { pressKey('w'); pressKey('Enter', { isComposing: true }); });
      assert.equal(calls, 0);
      const button = findButton((button) => (button.title || '').includes('favori'))!;
      assert.ok(button);
      button.focus();
      let event: KeyboardEvent;
      await actFn(async () => {
        event = new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
        button.dispatchEvent(event);
      });
      assert.equal(event.defaultPrevented, false, 'le clic natif du bouton reste possible');
      assert.equal(calls, 0);
    } finally { await actFn(async () => root.unmount()); }
  });

  test('Palette : IME, répétition et Entrée sur un bouton ne lancent pas la sélection implicite', async () => {
    win.localStorage.clear();
    let calls = 0;
    const root = await mountSurface('palette', { onNavigate: () => { calls++; } });
    try {
      await actFn(async () => {
        pressKey('Enter', { isComposing: true });
        pressKey('Enter', { repeat: true });
        pressKey('Enter', { ctrlKey: true });
      });
      assert.equal(calls, 0);
      (toolNode('budget') as HTMLElement).focus();
      await actFn(async () => pressKey('Enter'));
      assert.equal(calls, 0);
      // jsdom ne synthétise pas le clic natif Entrée : le déclencher explicitement.
      await actFn(async () => click(toolNode('budget')));
      assert.equal(calls, 1);
      assert.deepEqual(prefs.getRecentToolIds(), ['budget']);
    } finally { await actFn(async () => root.unmount()); }
  });


  test('préférences : synchronisation entre composants et événements de stockage', async () => {
    win.localStorage.clear();
    const states: any[] = [];
    function Probe({ index }: { index: number }) {
      states[index] = prefs.useToolPreferences();
      return null;
    }
    const root = createRootFn(container);
    await actFn(async () => root.render(<><Probe index={0} /><Probe index={1} /></>));
    try {
      await actFn(async () => states[0].toggleFavorite('arena'));
      assert.deepEqual(states[1].favoriteIds, ['arena']);
      await actFn(async () => {
        win.localStorage.setItem(prefs.FAVORITES_KEY, JSON.stringify(['budget']));
        win.dispatchEvent(new win.StorageEvent('storage', { key: prefs.FAVORITES_KEY, storageArea: win.localStorage }));
      });
      assert.deepEqual(states[0].favoriteIds, ['budget']);
      assert.deepEqual(states[1].favoriteIds, ['budget']);
      await actFn(async () => {
        win.localStorage.clear();
        win.dispatchEvent(new win.StorageEvent('storage', { key: null, storageArea: win.localStorage }));
      });
      assert.deepEqual(states[0].favoriteIds, []);
      assert.deepEqual(states[1].favoriteIds, []);
    } finally { await actFn(async () => root.unmount()); }
  });

  test('préférences : écriture refusée, erreur exposée et pas de favori fantôme', async () => {
    win.localStorage.clear();
    const root = await mountSurface('hub');
    const original = win.Storage.prototype.setItem;
    win.Storage.prototype.setItem = () => { throw new Error('Stockage interdit'); };
    try {
      const button = findButton((button) => button.getAttribute('aria-label') === 'Épingler en favori')!;
      await actFn(async () => click(button));
      assert.match(container.querySelector('[role="alert"]')?.textContent || '', /Préférences non enregistrées.*Stockage interdit/);
      assert.equal(button.getAttribute('aria-pressed'), 'false');
      assert.deepEqual(prefs.getFavoriteToolIds(), []);
    } finally {
      win.Storage.prototype.setItem = original;
      await actFn(async () => root.unmount());
    }
  });

  test('historique refusé après ouverture : avertissement visible, menu conservé', async () => {
    win.localStorage.clear();
    let opened = 0;
    let closed = 0;
    const root = await mountSurface('palette', {
      onNavigate: () => { opened++; }, onClose: () => { closed++; },
    });
    const original = win.Storage.prototype.setItem;
    win.Storage.prototype.setItem = () => { throw new Error('Quota dépassé'); };
    try {
      await actFn(async () => click(toolNode('arena')));
      assert.equal(opened, 1);
      assert.equal(closed, 0);
      assert.match(container.querySelector('[role="alert"]')?.textContent || '', /Outil ouvert, mais historique non enregistré.*Quota dépassé/);
      assert.deepEqual(prefs.getRecentToolIds(), []);
    } finally {
      win.Storage.prototype.setItem = original;
      await actFn(async () => root.unmount());
    }
  });

});

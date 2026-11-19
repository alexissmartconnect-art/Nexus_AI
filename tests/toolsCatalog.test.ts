import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SYSTEM_TOOLS_CATALOG,
  TOOL_THEMES,
  TOOL_FUNCTIONS,
  THEME_ORDER,
  FUNCTION_ORDER,
  GLOBAL_SHORTCUTS,
  buildToolSections,
  countToolsByFunction,
  countToolsByTheme,
  findToolByShortcutKey,
  formatToolShortcut,
  getDuplicateShortcuts,
  getToolShortcutList,
  RESERVED_SHORTCUT_KEYS,
  searchTools,
  scoreToolMatch,
} from '../src/lib/toolsCatalog.js';

/**
 * Garde-fous du catalogue d'outils : unicité des raccourcis clavier,
 * cohérence thème / fonction, recherche pondérée et découpage en sections.
 * Ces tests protègent l'affichage des raccourcis et la disposition par thème.
 */
describe('Catalogue des outils — raccourcis, thèmes & fonctions', () => {
  test('chaque outil référence un thème et une fonction existants', () => {
    SYSTEM_TOOLS_CATALOG.forEach((tool) => {
      assert.ok(TOOL_THEMES[tool.theme], `thème inconnu pour ${tool.id}`);
      assert.ok(TOOL_FUNCTIONS[tool.function], `fonction inconnue pour ${tool.id}`);
      assert.equal(tool.themeLabel, TOOL_THEMES[tool.theme].label);
      assert.equal(tool.functionLabel, TOOL_FUNCTIONS[tool.function].label);
      assert.ok(tool.name.trim().length > 2, `nom trop court pour ${tool.id}`);
      assert.ok(tool.shortDescription.trim().length > 20, `description courte insuffisante pour ${tool.id}`);
      assert.ok(tool.tags.length > 0, `aucun tag de recherche pour ${tool.id}`);
    });
  });

  test('les raccourcis clavier sont uniques et couvrent tout le catalogue', () => {
    assert.deepEqual(getDuplicateShortcuts(), [], 'des raccourcis sont dupliqués');
    assert.equal(
      getToolShortcutList().length,
      SYSTEM_TOOLS_CATALOG.length,
      'chaque outil doit exposer un raccourci clavier'
    );
  });

  test('résolution d’un raccourci insensible à la casse et aux touches longues', () => {
    const vault = findToolByShortcutKey('k');
    assert.equal(vault?.id, 'api_vault');
    assert.equal(formatToolShortcut({ shortcut: 'K' }), 'Alt + K');
    assert.equal(findToolByShortcutKey('Escape'), undefined);
    assert.equal(findToolByShortcutKey(undefined), undefined);
  });

  test('les raccourcis globaux système n’entrent pas en collision avec un outil', () => {
    const toolKeys = getToolShortcutList().map((tool) => tool.shortcut);
    RESERVED_SHORTCUT_KEYS.forEach((key) => {
      assert.equal(toolKeys.includes(key), false, `la touche ${key} est réservée à la navigation système`);
    });
    GLOBAL_SHORTCUTS.forEach((shortcut) => {
      assert.ok(shortcut.display.includes('+'), `affichage de raccourci invalide: ${shortcut.display}`);
      assert.ok(shortcut.label.trim().length > 2);
      assert.ok(shortcut.keys.length > 0);
    });
    // Alt+O (hub) et Alt+T (thème) restent attribués au système
    const reservedCombos = GLOBAL_SHORTCUTS.flatMap((shortcut) => shortcut.keys);
    assert.ok(reservedCombos.includes('alt+o'));
    assert.equal(reservedCombos.includes('alt+r'), false, 'la roue radiale a été retirée');
    assert.ok(reservedCombos.includes('alt+t'));
    assert.equal(findToolByShortcutKey('t'), undefined, 'Alt+T reste réservé au thème');
    assert.equal(findToolByShortcutKey('n')?.id, 'transcriber_audio');
    assert.ok(toolKeys.length >= 16);
  });

  test('la recherche est insensible aux accents et à la casse', () => {
    assert.equal(searchTools({ query: 'arène' })[0]?.id, 'arena');
    assert.equal(searchTools({ query: 'ARENE' })[0]?.id, 'arena');
    assert.ok(searchTools({ query: 'Sécurité' }).length > 0);
    assert.ok(searchTools({ query: 'securite' }).some((tool) => tool.id === 'technical_audit'));
  });

  test('le découpage en sections suit l’ordre des thèmes et ignore les sections vides', () => {
    const sections = buildToolSections(SYSTEM_TOOLS_CATALOG, 'theme', 'catalog', true);
    assert.deepEqual(
      sections.map((section) => section.id),
      THEME_ORDER,
      'toutes les sections thématiques doivent apparaître dans l’ordre canonique'
    );
    const total = sections.reduce((sum, section) => sum + section.tools.length, 0);
    assert.equal(total, SYSTEM_TOOLS_CATALOG.length);

    const partial = buildToolSections(searchTools({ theme: 'ai_agents' }), 'theme');
    assert.deepEqual(partial.map((section) => section.id), ['ai_agents']);

    const byFunction = buildToolSections(SYSTEM_TOOLS_CATALOG, 'function');
    assert.deepEqual(
      byFunction.map((section) => section.id),
      FUNCTION_ORDER.filter((id) => SYSTEM_TOOLS_CATALOG.some((tool) => tool.function === id))
    );

    const alpha = buildToolSections(SYSTEM_TOOLS_CATALOG, 'theme', 'alpha');
    alpha.forEach((section) => {
      const names = section.tools.map((tool) => tool.name);
      assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, 'fr')));
    });

    const byShortcut = buildToolSections(SYSTEM_TOOLS_CATALOG, 'theme', 'shortcut');
    byShortcut.forEach((section) => {
      const keys = section.tools.map((tool) => tool.shortcut || '');
      assert.deepEqual(keys, [...keys].sort());
    });
  });

  test('les compteurs par thème et par fonction correspondent au catalogue', () => {
    const themeCounts = countToolsByTheme();
    const functionCounts = countToolsByFunction();
    assert.equal(Object.values(themeCounts).reduce((a, b) => a + b, 0), SYSTEM_TOOLS_CATALOG.length);
    assert.equal(Object.values(functionCounts).reduce((a, b) => a + b, 0), SYSTEM_TOOLS_CATALOG.length);
    THEME_ORDER.forEach((themeId) => {
      assert.equal(
        themeCounts[themeId],
        SYSTEM_TOOLS_CATALOG.filter((tool) => tool.theme === themeId).length
      );
    });
  });

  test('les thèmes exposent des variantes clair/sombre pour l’affichage', () => {
    THEME_ORDER.forEach((themeId) => {
      const theme = TOOL_THEMES[themeId];
      assert.ok(theme.shortLabel && theme.shortLabel.length <= theme.label.length);
      assert.match(theme.hex, /^#[0-9a-f]{6}$/i);
      assert.ok(theme.lightAccentColor && theme.lightBgClass && theme.lightBorderClass);
    });
    FUNCTION_ORDER.forEach((funcId) => {
      const func = TOOL_FUNCTIONS[funcId];
      assert.ok(func.lightAccentColor && func.lightBgClass);
    });
  });

  test('les cibles d’outils sont uniques (pas de doublon de navigation)', () => {
    const targets = SYSTEM_TOOLS_CATALOG.map((tool) => tool.target);
    assert.equal(new Set(targets).size, targets.length);
    const ids = SYSTEM_TOOLS_CATALOG.map((tool) => tool.id);
    assert.equal(new Set(ids).size, ids.length);
  });

  test('le tri catalogue restaure l’ordre canonique même après une recherche alphabétique', () => {
    const sections = buildToolSections(searchTools(), 'theme', 'catalog');
    sections.forEach((section) => {
      assert.deepEqual(section.tools.map((tool) => tool.id),
        SYSTEM_TOOLS_CATALOG.filter((tool) => tool.theme === section.id).map((tool) => tool.id));
    });
  });

});

/**
 * Garde-fou navigation : chaque cible d'onglet du catalogue DOIT être routable
 * par `handleNavigateTab` dans App.tsx (clé de `tabMap` ou branche explicite
 * `rawTab === '…'`), et chaque vue rendue (`activeTab === '…'`) doit être
 * atteignable. Sans cela, l'écran affiche « Navigation impossible :
 * destination inconnue » — régression vécue avec `dossier_renseignement`,
 * présent dans le catalogue, le tiroir et la barre supérieure, mais absent
 * de la table de routage.
 */
describe('Navigation App — le catalogue et App.tsx restent synchronisés', () => {
  const appSrc = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

  const tabMapStart = appSrc.indexOf('const tabMap');
  const tabMapBlock = appSrc.slice(tabMapStart, appSrc.indexOf('\n    };', tabMapStart));
  const tabMapKeys = new Set([...tabMapBlock.matchAll(/^\s+([a-z_]+):/gm)].map((m) => m[1]));
  const tabMapValues = new Set([...tabMapBlock.matchAll(/:\s*'([a-z_]+)'/g)].map((m) => m[1]));
  const explicitBranches = new Set([...appSrc.matchAll(/rawTab === '([a-z_]+)'/g)].map((m) => m[1]));
  const directTabs = new Set([...appSrc.matchAll(/setActiveTab\('([a-z_]+)'\)/g)].map((m) => m[1]));
  const routable = new Set([...tabMapKeys, ...explicitBranches]);
  const reachable = new Set([...tabMapValues, ...directTabs]);

  test('chaque cible d’onglet du catalogue est routable dans App.tsx', () => {
    assert.ok(tabMapKeys.size > 10, 'tabMap introuvable ou vide dans App.tsx — extraction à revoir');
    SYSTEM_TOOLS_CATALOG.filter((tool) => tool.actionType === 'tab').forEach((tool) => {
      assert.ok(
        routable.has(tool.target),
        `cible « ${tool.target} » (outil ${tool.id}) non routable dans App.tsx : « destination inconnue » à l’écran`
      );
    });
  });

  test('chaque vue rendue (activeTab) est atteignable par la navigation', () => {
    const rendered = new Set([...appSrc.matchAll(/activeTab === '([a-z_]+)'/g)].map((m) => m[1]));
    assert.ok(rendered.size > 10, 'aucune branche activeTab trouvée — extraction à revoir');
    rendered.forEach((tab) => {
      assert.ok(reachable.has(tab), `vue « ${tab} » rendue mais inatteignable (absente des destinations de tabMap)`);
    });
  });

  test('régression : dossier_renseignement est routable (Alt + J, tiroir, catalogue)', () => {
    assert.ok(routable.has('dossier_renseignement'), 'dossier_renseignement doit figurer dans tabMap (App.tsx)');
    assert.ok(reachable.has('dossier_renseignement'), 'la vue dossier_renseignement doit être une destination de tabMap');
  });
});

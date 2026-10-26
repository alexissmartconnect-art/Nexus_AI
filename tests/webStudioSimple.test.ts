import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ALL_EXPORT_IDS, MAIN_EXPORTS, OTHER_EXPORTS, exportErrorMessage } from '../src/components/webStudio/webExportChoices';
import { ensureReferencedAssets } from '../src/components/webStudio/webStudioSimpleGenerator';
import { DEFAULT_STARTER_FILES, isStarterProject } from '../src/components/webStudio/webStarter';

const read = (p: string) => readFileSync(new URL(`../src/components/webStudio/${p}`, import.meta.url), 'utf8');
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

describe('Web Studio simplifié : exports', () => {
  it('couvre les 12 formats existants, sans doublon', () => {
    const expected = [
      'hostinger_next_php', 'zip_production', 'wordpress_theme', 'hostinger_cpanel', 'nodejs_express', 'single_html',
      'github_repo', 'react_vite', 'pwa_bundle', 'docker_cloud', 'vercel_netlify', 'markdown_doc',
    ];
    assert.equal(new Set(ALL_EXPORT_IDS).size, ALL_EXPORT_IDS.length);
    assert.deepEqual([...ALL_EXPORT_IDS].sort(), [...expected].sort());
  });
  it('met 3 formats en avant, le reste dans « Autres formats »', () => {
    assert.equal(MAIN_EXPORTS.length, 3);
    assert.equal(OTHER_EXPORTS.length, 9);
    assert.equal(MAIN_EXPORTS[0].id, 'zip_production');
  });
  it('affiche une erreur d’export en français', () => {
    assert.match(exportErrorMessage(new Error('boom')), /L'export a échoué \(boom\)/);
  });
});

describe('Web Studio simplifié : fichiers référencés', () => {
  it('crée style.css et script.js manquants mais référencés par index.html', () => {
    const m = ensureReferencedAssets(new Map([['index.html', '<link rel="stylesheet" href="style.css"><script src="script.js"></script>']]));
    assert.ok(m.has('style.css') && m.has('script.js'));
  });
  it('ne crée rien si rien n’est référencé et n’écrase rien', () => {
    assert.equal(ensureReferencedAssets(new Map([['index.html', '<p>x</p>']])).size, 1);
    const m = ensureReferencedAssets(new Map([['index.html', '<link href="style.css" rel="stylesheet">'], ['style.css', 'a{}']]));
    assert.equal(m.get('style.css'), 'a{}');
  });
});

describe('Web Studio simplifié : projet de départ', () => {
  it('reconnaît le projet de départ et pas un vrai site', () => {
    assert.equal(isStarterProject(DEFAULT_STARTER_FILES), true);
    assert.equal(isStarterProject([]), false);
    assert.equal(isStarterProject([{ path: 'index.html', content: '<html></html>', size: 13, isModified: true }]), false);
  });
});

describe('Web Studio simplifié : interface', () => {
  const studio = read('WebLiveSandboxChat.tsx');
  const hero = read('WebCreateHero.tsx');
  const shell = read('WebFactoryStudioView.tsx');
  const sources = { studio, hero, shell, edit: read('WebEditChat.tsx'), tools: read('WebToolsMenu.tsx'), exp: read('WebExportPanel.tsx') };

  it('un seul bouton « Créer mon site » dans l’écran de création', () => {
    assert.equal((hero.match(/Créer mon site/g) || []).length, 1);
  });
  it('trois onglets seulement : Créer, Modifier, Exporter', () => {
    assert.match(studio, /label: 'Créer'/);
    assert.match(studio, /label: 'Modifier'/);
    assert.match(studio, /label: 'Exporter'/);
    assert.equal((studio.match(/\{ id: '(create|edit|export)', label:/g) || []).length, 3);
  });
  it('toutes les anciennes fonctions restent accessibles depuis « Plus d’outils »', () => {
    for (const label of ['Historique des versions', 'Vérification rapide', 'Analyseur de projet', 'Importer un ZIP', 'Partir d\\\'un modèle', 'Copier un site', 'Assistant de création guidé', 'Site React 19 avec modules', 'Choisir un élément à modifier']) {
      assert.ok(studio.includes(label), `outil manquant : ${label}`);
    }
  });
  it('modèle par défaut automatique et badge du modèle réellement utilisé', () => {
    assert.match(studio, /useState<string>\(AUTO_MODEL\)/);
    assert.match(studio, /modelBadge\(/);
  });
  it('pas d’alert() ni d’emoji dans les écrans du studio', () => {
    for (const [name, src] of Object.entries(sources)) {
      assert.ok(!/\balert\(/.test(src), `alert() dans ${name}`);
      assert.ok(!EMOJI.test(src), `emoji dans ${name}`);
    }
  });
  it('génération réelle : pas de résultat simulé', () => {
    assert.ok(!/setTimeout\(\s*\(\)\s*=>\s*\{?\s*onFilesChange/.test(studio));
    assert.match(studio, /generateSiteFromPrompt/);
    assert.match(studio, /runWithModelChain/);
  });
});

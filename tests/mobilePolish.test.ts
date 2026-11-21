import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { applyVisualViewportInset } from '../src/lib/visualViewportInset';

const root = process.cwd();

describe('adaptations mobile et PWA', () => {
  it('calcule --keyboard-inset depuis visualViewport', () => {
    const styles = new Map<string, string>();
    const win = {
      innerHeight: 740,
      visualViewport: { height: 400, offsetTop: 0 },
      document: {
        documentElement: {
          style: {
            setProperty: (key: string, value: string) => {
              styles.set(key, value);
            },
          },
        },
      },
    } as unknown as Window;
    assert.equal(applyVisualViewportInset(win), 340);
    assert.equal(styles.get('--keyboard-inset'), '340px');
  });

  it('remet --keyboard-inset à 0 sans visualViewport', () => {
    const styles = new Map<string, string>();
    const win = {
      innerHeight: 740,
      document: {
        documentElement: {
          style: {
            setProperty: (key: string, value: string) => {
              styles.set(key, value);
            },
          },
        },
      },
    } as unknown as Window;
    assert.equal(applyVisualViewportInset(win), 0);
    assert.equal(styles.get('--keyboard-inset'), '0px');
  });

  it('le manifeste PWA s’appelle Nexus et a des icônes masquables 192 et 512', () => {
    const src = readFileSync(path.join(root, 'vite.config.ts'), 'utf8');
    assert.match(src, /name:\s*'Nexus'/);
    assert.match(src, /short_name:\s*'Nexus'/);
    assert.ok(src.includes('pwa-maskable-192x192.png'));
    assert.ok(src.includes('pwa-maskable-512x512.png'));
    assert.match(src, /display:\s*'standalone'/);
    assert.match(src, /orientation:\s*'portrait-primary'/);
    assert.equal(existsSync(path.join(root, 'public/pwa-maskable-192x192.png')), true);
    assert.equal(existsSync(path.join(root, 'public/pwa-maskable-512x512.png')), true);
  });

  it('définit les classes safe-area et les variables de chrome mobile', () => {
    const css = readFileSync(path.join(root, 'src/index.css'), 'utf8');
    assert.ok(css.includes('.safe-area-pb'));
    assert.ok(css.includes('--app-header-h'));
    assert.ok(css.includes('--keyboard-inset'));
    assert.ok(css.includes('env(safe-area-inset-bottom'));
  });

  it('la barre du bas utilise le safe-area et suit le clavier', () => {
    const src = readFileSync(path.join(root, 'src/components/studio/LaptekMobileBottomBar.tsx'), 'utf8');
    assert.ok(src.includes('safe-area-pb'));
    assert.ok(src.includes('--keyboard-inset'));
  });

  it('le menu utilitaire devient une feuille en bas sur téléphone', () => {
    const src = readFileSync(path.join(root, 'src/components/NexusTopBar.tsx'), 'utf8');
    assert.ok(src.includes('createPortal'));
    assert.ok(src.includes('max-h-[85dvh]'));
    assert.ok(src.includes('Usine Web'));
    assert.ok(src.includes('Studio vidéo'));
    assert.ok(src.includes('h-11 w-11'));
  });

  it('Digital Asset Links pointe vers le paquet Android Nexus', () => {
    const file = path.join(root, 'public/.well-known/assetlinks.json');
    assert.equal(existsSync(file), true);
    const links = JSON.parse(readFileSync(file, 'utf8')) as Array<{
      target?: { package_name?: string; sha256_cert_fingerprints?: string[] };
    }>;
    assert.equal(links[0]?.target?.package_name, 'com.smartconnect.nexus');
    const fp = links[0]?.target?.sha256_cert_fingerprints?.[0] || '';
    assert.match(fp, /^([A-F0-9]{2}:){31}[A-F0-9]{2}$/);
  });
});

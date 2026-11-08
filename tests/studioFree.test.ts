import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  STUDIO_MAIN_CHOICES,
  STUDIO_MORE_CHOICES,
  DEFAULT_STUDIO_TAB,
  DEFAULT_IMAGE_PREFS,
  IMAGE_PREFS_KEY,
  imageBadge,
  imageRequestExtras,
  isMoreTab,
  loadImagePrefs,
  saveImagePrefs,
} from '../src/lib/studioFree';

const memStore = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), raw: m };
};
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

describe('Studio créatif : menu simplifié', () => {
  it('propose peu de choix principaux, en français simple, Image par défaut', () => {
    assert.ok(STUDIO_MAIN_CHOICES.length <= 3);
    assert.deepEqual(STUDIO_MAIN_CHOICES.map((c) => c.id), ['image', 'document', 'video']);
    assert.equal(DEFAULT_STUDIO_TAB, 'image');
    for (const c of [...STUDIO_MAIN_CHOICES, ...STUDIO_MORE_CHOICES]) {
      assert.ok(c.label.length <= 26, c.label);
      assert.doesNotMatch(c.label + c.hint, /512k|ELO|Asset Factory|Python Motion|Omni/i);
    }
  });

  it('range les outils secondaires sous « Plus d’outils »', () => {
    assert.ok(STUDIO_MORE_CHOICES.every((c) => isMoreTab(c.id)));
    assert.ok(STUDIO_MAIN_CHOICES.every((c) => !isMoreTab(c.id)));
    const ids = [...STUDIO_MAIN_CHOICES, ...STUDIO_MORE_CHOICES].map((c) => c.id);
    assert.equal(new Set(ids).size, ids.length);
  });
});

describe('Préférences image', () => {
  it('par défaut : service public gratuit autorisé (avec filigrane), payant refusé', () => {
    assert.deepEqual(loadImagePrefs(memStore()), DEFAULT_IMAGE_PREFS);
    assert.deepEqual(imageRequestExtras(DEFAULT_IMAGE_PREFS), { allowPublicFree: true, allowPaid: false });
  });

  it('enregistre et relit les choix ; une valeur corrompue retombe sur les défauts', () => {
    const st = memStore();
    saveImagePrefs({ allowPublicFree: false, allowPaid: true }, st);
    assert.deepEqual(loadImagePrefs(st), { allowPublicFree: false, allowPaid: true });
    assert.deepEqual(loadImagePrefs(memStore({ [IMAGE_PREFS_KEY]: '{oups' })), DEFAULT_IMAGE_PREFS);
    // un « payant » non booléen n'active jamais le payant
    assert.equal(loadImagePrefs(memStore({ [IMAGE_PREFS_KEY]: '{"allowPaid":"true"}' })).allowPaid, false);
  });

  it('sans stockage disponible, ne plante pas', () => {
    assert.deepEqual(loadImagePrefs(null), DEFAULT_IMAGE_PREFS);
    saveImagePrefs(DEFAULT_IMAGE_PREFS, null);
  });
});

describe('Badge « Gratuit » sous chaque image', () => {
  it('affiche le fournisseur réellement utilisé', () => {
    const b = imageBadge({ tier: 'free', label: 'Agnes Image 2.0 Flash', model: 'agnes-image-2.0-flash' });
    assert.equal(b?.tone, 'free');
    assert.match(b!.text, /^Gratuit · Agnes Image 2\.0 Flash/);
  });
  it('signale le filigrane du service public', () => {
    const b = imageBadge({ tier: 'free', label: 'Pollinations FLUX', watermark: true });
    assert.match(b!.detail, /filigrane/);
  });
  it('le payant est clairement étiqueté « Payant » avec son coût', () => {
    const b = imageBadge({ tier: 'paid', label: 'Gemini Flash Image', costEur: 0.031 });
    assert.equal(b?.tone, 'paid');
    assert.match(b!.text, /^Payant · Gemini Flash Image \(≈ 0,031 €\)/);
  });
  it('sans information de gratuité (anciennes images), aucun badge trompeur', () => {
    assert.equal(imageBadge({ model: 'x' }), null);
  });
});

describe('Studio créatif : câblage', () => {
  it('toutes les générations d’image transmettent les préférences gratuit/payant', () => {
    for (const f of ['src/components/ImageStudioView.tsx', 'src/components/studio/AssetFactoryView.tsx', 'src/components/studio/OmniProductionFactoryView.tsx', 'src/lib/documentTemplates.ts', 'src/lib/orchestratorEngine.ts']) {
      assert.match(src(f), /imageRequestExtras\(/, f);
    }
  });

  it('plus d’image Pollinations chargée directement par le navigateur ni de fausse galerie « Flux Pro »', () => {
    const v = src('src/components/ImageStudioView.tsx');
    assert.doesNotMatch(v, /image\.pollinations\.ai/);
    assert.doesNotMatch(v, /Flux\.1 Pro/);
  });

  it('les images sont conservées dans IndexedDB plutôt que tronquées pour localStorage', () => {
    const src = readFileSync('src/components/ImageStudioView.tsx', 'utf8');
    assert.match(src, /useCreationDraft<GeneratedImageItem\[\]>/);
    assert.doesNotMatch(src, /gallery\.filter\(\(g\) => !g\.url\.startsWith\('data:'\)\)/);
  });

  it('le serveur accepte le mode automatique et ne dépend d’aucun moteur payant par défaut', () => {
    assert.match(src('server.ts'), /engine === 'auto'/);
    assert.match(src('server/ai/imageKeys.ts'), /allowPaid: body\.allowPaid === true/);
  });

  it('le menu principal ne contient plus le vocabulaire technique', () => {
    const v = src('src/components/CreativeStudioView.tsx');
    assert.doesNotMatch(v, /Asset Factory|Nova Python Motion|512k|ELO/);
    assert.match(src('src/lib/toolsCatalog.ts'), /name: 'Studio créatif/);
  });
});

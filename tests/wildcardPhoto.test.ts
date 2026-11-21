import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isProtectedAccountStorageKey } from '../src/lib/userStorageKeys';
import { applyAntiInventionGuards } from '../src/lib/wildcard/guards';
import { exportablePortraitUrl } from '../src/lib/wildcard/exports';
import {
  loadLibrary,
  removeLibraryEntry,
  upsertLibraryEntry,
} from '../src/lib/wildcard/library';
import {
  APPEARANCE_FROM_PHOTO_PREFIX,
  attachPhotoToProfile,
  extractPaletteFromPixels,
  focusFromPixels,
  isPhotoDataUrl,
  loadPhoto,
  photoStorageKey,
  removePhoto,
  sanitizeAppearanceText,
  savePhoto,
  validatePhotoFile,
} from '../src/lib/wildcard/photo';
import { parseProfileDraft } from '../src/lib/wildcard/schema';

class MemoryStore {
  private map = new Map<string, string>();
  getItem(key: string) { return this.map.has(key) ? this.map.get(key)! : null; }
  setItem(key: string, value: string) { this.map.set(key, value); }
  removeItem(key: string) { this.map.delete(key); }
}

const TINY_JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

function baseProfile(name = 'Lyra Voss') {
  return applyAntiInventionGuards(parseProfileDraft({
    mode: 'fictional',
    isFiction: true,
    identity: { fullName: name, occupation: 'Exploratrice' },
    synthesis: 'Fiction.',
  }, { mode: 'fictional', query: name, id: `id-${name.replace(/\s+/g, '-').toLowerCase()}` }));
}

describe('Wild Card — photo de carte', () => {
  it('accepte une data URL jpeg/png/webp et refuse le reste', () => {
    assert.equal(isPhotoDataUrl(TINY_JPEG), true);
    assert.equal(isPhotoDataUrl('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), true);
    assert.equal(isPhotoDataUrl('https://example.org/a.jpg'), false);
    assert.equal(isPhotoDataUrl('data:text/plain;base64,aaaa'), false);
    assert.equal(isPhotoDataUrl('javascript:alert(1)'), false);
  });

  it('le schéma conserve une photo utilisateur (data URL) et sa palette', () => {
    const parsed = parseProfileDraft({
      mode: 'fictional',
      isFiction: true,
      identity: { fullName: 'Lyra Voss' },
      physical: {
        portraitUrl: TINY_JPEG,
        cardPalette: { accent: '#cc3344', glow: '#88aaff', mid: '#101018', ink: '#ffffff', panel: 'rgba(0,0,0,0.8)' },
        photoFocus: { x: 0.4, y: 0.3 },
        photoSource: 'user',
      },
    }, { mode: 'fictional', query: 'Lyra Voss', id: 'p1' });
    assert.equal(parsed.physical.portraitUrl, TINY_JPEG);
    assert.equal(parsed.physical.photoSource, 'user');
    assert.equal(parsed.physical.cardPalette?.accent, '#cc3344');
    assert.equal(parsed.physical.photoFocus?.x, 0.4);
    const guarded = applyAntiInventionGuards(parsed);
    assert.equal(guarded.physical.portraitUrl, TINY_JPEG);
    assert.equal(exportablePortraitUrl(guarded), TINY_JPEG);
  });

  it('extrait une palette et un focus depuis des pixels', () => {
    const width = 8;
    const height = 8;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 220;
      data[i + 1] = 40;
      data[i + 2] = 50;
      data[i + 3] = 255;
    }
    // tache plus claire en haut à gauche pour le focus
    data[0] = 255; data[1] = 200; data[2] = 180; data[3] = 255;
    const pal = extractPaletteFromPixels(data, width, height);
    assert.match(pal.accent, /^#[0-9a-f]{6}$/i);
    assert.match(pal.ink, /^#fff/i);
    const focus = focusFromPixels(data, width, height);
    assert.ok(focus.x >= 0 && focus.x <= 1);
    assert.ok(focus.y >= 0 && focus.y <= 1);
  });

  it('rejette un fichier non image ou trop lourd', () => {
    const txt = { type: 'text/plain', size: 12, name: 'x.txt' } as File;
    assert.match(validatePhotoFile(txt) || '', /image/i);
    const huge = { type: 'image/jpeg', size: 9 * 1024 * 1024, name: 'h.jpg' } as File;
    assert.match(validatePhotoFile(huge) || '', /volumineuse|8 Mo/i);
  });

  it('isole les photos par compte et les retire avec le dossier', () => {
    const store = new MemoryStore();
    const a = attachPhotoToProfile(baseProfile('Lyra Voss'), {
      dataUrl: TINY_JPEG,
      mime: 'image/jpeg',
      bytes: 64,
      width: 1,
      height: 1,
      palette: { accent: '#cc3344', glow: '#88eeff', mid: '#111', ink: '#fff', panel: 'rgba(0,0,0,0.8)' },
      focus: { x: 0.5, y: 0.4 },
    });
    const listA = upsertLibraryEntry('uid-a', [], a, store);
    assert.equal(isPhotoDataUrl(listA[0].profile.physical.portraitUrl), true);
    assert.equal(loadPhoto('uid-a', a.id, store), TINY_JPEG);
    assert.equal(loadPhoto('uid-b', a.id, store), null);
    assert.notEqual(photoStorageKey('uid-a', a.id), photoStorageKey('uid-b', a.id));
    assert.equal(isProtectedAccountStorageKey(photoStorageKey('uid-a', a.id)), true);
    // Le document bibliothèque ne doit pas embarquer la data URL (quota / cloud 1 Mo).
    const raw = store.getItem('cockpit_usr_uid-a_wildcard_library');
    assert.ok(raw && !raw.includes('data:image/jpeg;base64'));
    assert.equal(loadLibrary('uid-a', store)[0].profile.physical.portraitUrl, TINY_JPEG);
    assert.equal(loadLibrary('uid-b', store).length, 0);
    removeLibraryEntry('uid-a', listA, a.id, store);
    assert.equal(loadPhoto('uid-a', a.id, store), null);
    removePhoto('uid-b', a.id, store);
  });

  it('ne déduit pas une identité à partir du texte d’apparence en mode réel', () => {
    const cleaned = sanitizeAppearanceText('C’est Marie Curie, 47 ans, origine européenne, cheveux attachés.', 'real');
    assert.ok(cleaned.startsWith(APPEARANCE_FROM_PHOTO_PREFIX));
    assert.doesNotMatch(cleaned, /47 ans/i);
    assert.doesNotMatch(cleaned, /origine/i);
    assert.doesNotMatch(cleaned, /Marie Curie/);
    assert.match(cleaned, /cheveux attachés/i);
  });
});

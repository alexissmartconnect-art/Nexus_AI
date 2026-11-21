import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { LIBRARY_MAX_BYTES } from '../src/lib/holospin/constants';
import {
  capLibrary,
  libraryStorageKey,
  loadLibrary,
  sanitizeEntry,
  saveLibrary,
  upsertLibraryEntry,
} from '../src/lib/holospin/library';
import type { HoloLibraryEntry } from '../src/lib/holospin/types';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() { return this.data.size; }
  clear() { this.data.clear(); }
  getItem(key: string) { return this.data.has(key) ? this.data.get(key)! : null; }
  key(index: number) { return [...this.data.keys()][index] ?? null; }
  removeItem(key: string) { this.data.delete(key); }
  setItem(key: string, value: string) { this.data.set(key, value); }
}

function entry(partial: Partial<HoloLibraryEntry> & Pick<HoloLibraryEntry, 'id' | 'type' | 'url'>): HoloLibraryEntry {
  return {
    mimeType: partial.type === 'video' ? 'video/mp4' : 'image/png',
    prompt: 'p',
    promptFr: 'fr',
    subject: 'sujet',
    targetDevice: 'Hélice 65 cm · 4 pales',
    supportType: 'fan',
    aspectRatio: '1:1',
    createdAt: '2026-11-21T17:00:00.000Z',
    ...partial,
  };
}

describe('HoloSpin — bibliothèque isolée par uid', () => {
  it('sépare les créations de deux comptes', () => {
    const store = new MemoryStorage();
    const a = entry({ id: 'a1', type: 'image', url: 'https://cdn.example/a.png' });
    const b = entry({ id: 'b1', type: 'image', url: 'https://cdn.example/b.png' });
    saveLibrary('uid-A', [a], store);
    saveLibrary('uid-B', [b], store);
    assert.notEqual(libraryStorageKey('uid-A'), libraryStorageKey('uid-B'));
    assert.equal(loadLibrary('uid-A', store)[0]?.id, 'a1');
    assert.equal(loadLibrary('uid-B', store)[0]?.id, 'b1');
    assert.equal(loadLibrary('uid-A', store).length, 1);
    assert.equal(loadLibrary(null, store).length, 0);
  });

  it('refuse une vidéo en base64 et une data URL vidéo', () => {
    assert.equal(sanitizeEntry(entry({ id: 'v1', type: 'video', url: 'data:video/mp4;base64,AAAA', mimeType: 'video/mp4' })), null);
    assert.equal(sanitizeEntry(entry({ id: 'v2', type: 'video', url: 'data:video/mp4;base64,AAAA' })), null);
    const ok = sanitizeEntry(entry({ id: 'v3', type: 'video', url: 'https://cdn.example/clip.mp4', mimeType: 'video/mp4' }));
    assert.equal(ok?.url, 'https://cdn.example/clip.mp4');
  });

  it('reste sous la limite de 1 Mo', () => {
    const heavy = entry({
      id: 'img-heavy',
      type: 'image',
      url: `data:image/jpeg;base64,${'A'.repeat(300_000)}`,
    });
    const kept = capLibrary([heavy], 50_000);
    assert.ok(JSON.stringify(kept).length <= 50_000 || kept[0]?.url === '');
    const many: HoloLibraryEntry[] = [];
    for (let i = 0; i < 80; i++) {
      many.push(entry({ id: `n${i}`, type: 'image', url: 'https://cdn.example/' + 'x'.repeat(200) + i + '.png', prompt: 'p'.repeat(200) }));
    }
    const capped = capLibrary(many, LIBRARY_MAX_BYTES);
    assert.ok(new TextEncoder().encode(JSON.stringify(capped)).length <= LIBRARY_MAX_BYTES);
  });

  it('ajoute une entrée en tête sans mélanger les comptes', () => {
    const store = new MemoryStorage();
    const first = entry({ id: 'one', type: 'image', url: 'https://cdn.example/1.png' });
    const second = entry({ id: 'two', type: 'image', url: 'https://cdn.example/2.png' });
    upsertLibraryEntry('u1', [], first, store);
    const next = upsertLibraryEntry('u1', loadLibrary('u1', store), second, store);
    assert.deepEqual(next.map((e) => e.id), ['two', 'one']);
    assert.equal(loadLibrary('u2', store).length, 0);
  });
});

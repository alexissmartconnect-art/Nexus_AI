import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  createPhotoAlbumRecord,
  deletePhotoAlbumPhoto,
  loadPhotoAlbum,
  PHOTO_ALBUM_MAX_FILE_BYTES,
  photoAlbumOwnerId,
  savePhotoAlbumPhoto,
  savePhotoAlbumSettings,
  validatePhotoAlbumFile,
} from '../src/lib/photoAlbum/storage';

describe('Album photo — stockage local et isolation des comptes', () => {
  test('l’identité locale distingue les comptes et le mode invité', () => {
    assert.equal(photoAlbumOwnerId(' uid-a '), 'uid-a');
    assert.equal(photoAlbumOwnerId(null), 'guest');
    assert.equal(photoAlbumOwnerId('   '), 'guest');
    assert.notEqual(photoAlbumOwnerId('uid-a'), photoAlbumOwnerId('uid-b'));
  });

  test('valide les formats pris en charge et bloque les fichiers trop volumineux', () => {
    assert.equal(validatePhotoAlbumFile({ name: 'photo.jpg', type: 'image/jpeg', size: 100 }), null);
    assert.equal(validatePhotoAlbumFile({ name: 'photo.webp', type: '', size: 100 }), null);
    assert.equal(validatePhotoAlbumFile({ name: 'photo.jpg', type: 'application/octet-stream', size: 100 }), null);
    assert.match(validatePhotoAlbumFile({ name: 'image.jpg', type: 'image/svg+xml', size: 100 }) || '', /JPG, PNG, WebP ou GIF/);
    assert.match(validatePhotoAlbumFile({ name: 'document.pdf', type: 'application/pdf', size: 100 }) || '', /JPG, PNG, WebP ou GIF/);
    assert.match(validatePhotoAlbumFile({ name: 'photo.png', type: 'image/png', size: PHOTO_ALBUM_MAX_FILE_BYTES + 1 }) || '', /20 Mo/);
  });

  test('conserve les images et les légendes dans IndexedDB, sans les montrer à un autre compte', async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const ownerA = `album-user-a-${suffix}`;
    const ownerB = `album-user-b-${suffix}`;
    const file = new File([new Uint8Array([1, 2, 3, 4])], 'weekend.jpg', { type: 'image/jpeg' });
    const photo = createPhotoAlbumRecord(ownerA, file, 1_700_000_000_000);
    photo.caption = 'Un week-end au soleil';
    await savePhotoAlbumPhoto(photo);
    await savePhotoAlbumSettings(ownerA, 'Nos vacances', 1_700_000_000_001);

    const albumA = await loadPhotoAlbum(ownerA);
    const albumB = await loadPhotoAlbum(ownerB);
    assert.equal(albumA.photos.length, 1);
    assert.equal(albumA.photos[0].caption, 'Un week-end au soleil');
    assert.equal(albumA.photos[0].blob.type, 'image/jpeg');
    assert.deepEqual([...new Uint8Array(await albumA.photos[0].blob.arrayBuffer())], [1, 2, 3, 4]);
    assert.equal(albumA.settings?.title, 'Nos vacances');
    assert.equal(albumB.photos.length, 0);
    assert.equal(albumB.settings, null);

    assert.equal(await deletePhotoAlbumPhoto(ownerB, photo.id), false);
    assert.equal((await loadPhotoAlbum(ownerA)).photos.length, 1);
    assert.equal(await deletePhotoAlbumPhoto(ownerA, photo.id), true);
    assert.equal((await loadPhotoAlbum(ownerA)).photos.length, 0);
  });
});

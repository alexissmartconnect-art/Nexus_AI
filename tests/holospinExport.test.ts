import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { rawMediaFilename, resolveExportSpec } from '../src/lib/holospin/export';

describe('HoloSpin — formats d’export', () => {
  it('exporte une hélice 65 cm en 1024×1024 carré', () => {
    const spec = resolveExportSpec({ support: 'fan', deviceId: 'fan_65cm', subject: 'Androïde chrome', kind: 'image' });
    assert.equal(spec.aspectRatio, '1:1');
    assert.equal(spec.width, 1024);
    assert.equal(spec.height, 1024);
    assert.equal(spec.mimeType, 'image/png');
    assert.match(spec.filename, /holospin-androide-chrome-1024x1024\.png/);
    assert.match(spec.formatNote, /profil type/i);
  });

  it('exporte le mur 16:9 et le totem 9:16 aux bonnes résolutions', () => {
    const wall = resolveExportSpec({ support: 'fan', deviceId: 'holo_wall_16_9', kind: 'video' });
    assert.equal(wall.aspectRatio, '16:9');
    assert.equal(wall.width, 1280);
    assert.equal(wall.height, 720);
    assert.equal(wall.mimeType, 'video/mp4');
    assert.match(wall.filename, /1280x720\.mp4/);

    const totem = resolveExportSpec({ support: 'fan', deviceId: 'totem_9_16' });
    assert.equal(totem.aspectRatio, '9:16');
    assert.equal(totem.width, 720);
    assert.equal(totem.height, 1280);
  });

  it('exporte un téléphone universel en 1080×1920 (9:16)', () => {
    const spec = resolveExportSpec({ support: 'smartphone', deviceId: 'phone_universal_9_16', subject: 'basket' });
    assert.equal(spec.aspectRatio, '9:16');
    assert.equal(spec.width, 1080);
    assert.equal(spec.height, 1920);
    assert.match(spec.filename, /1080x1920\.png/);
  });

  it('garde la résolution publique d’un grand écran 6,9″', () => {
    const spec = resolveExportSpec({ support: 'smartphone', deviceId: 'phone_69_island' });
    assert.equal(spec.width, 1320);
    assert.equal(spec.height, 2868);
    assert.equal(spec.aspectRatio, '9:16');
  });
});

it('nomme le média original sans prétendre avoir redimensionné ou converti', () => {
  assert.equal(rawMediaFilename('holospin-objet-1024x1024.png', 'image/jpeg'), 'holospin-objet-original.jpg');
  assert.equal(rawMediaFilename('holospin-objet-1280x720.mp4', 'video/webm'), 'holospin-objet-original.webm');
  assert.equal(rawMediaFilename('holospin-objet-1024x1024.png', ''), 'holospin-objet-original.bin');
});

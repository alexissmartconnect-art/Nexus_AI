import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { opaqueSessionId } from '../server/ai/routes';
import { supportsVision } from '../server/ai/chatMedia';

describe('Session opaque et vision Z.ai', () => {
  it('refuse e-mail, uid trop court, espaces ; accepte un identifiant opaque', () => {
    assert.equal(opaqueSessionId('alex@example.com'), undefined);
    assert.equal(opaqueSessionId('uid:abc'), undefined);
    assert.equal(opaqueSessionId('abc'), undefined);
    assert.equal(opaqueSessionId('conv_abc12345'), 'conv_abc12345');
    assert.equal(opaqueSessionId('  conv_abc12345  '), 'conv_abc12345');
  });

  it('GLM-4.6V est le modèle vision Z.ai retenu', () => {
    assert.equal(supportsVision('zai', 'glm-4.6v-flash'), true);
    assert.equal(supportsVision('zai', 'glm-4.7-flash'), false);
    assert.equal(supportsVision('ifm', 'IFM/K2-Horizon-375B-A23B'), false);
  });
});

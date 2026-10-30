import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trustProxySetting } from '../server/runtime/trustProxy';

test('proxy setting preserves existing deployments and allows direct or subnet-trusted hosting', () => {
  assert.equal(trustProxySetting(undefined), 1);
  assert.equal(trustProxySetting('false'), false);
  assert.equal(trustProxySetting('0'), false);
  assert.equal(trustProxySetting('2'), 2);
  assert.deepEqual(trustProxySetting('loopback,10.0.0.0/8'), ['loopback', '10.0.0.0/8']);
  for (const invalid of ['true', '*', '11', '-1', 'https://example.org', 'loopback,', '999.1.1.1', '10.0.0.0/99']) assert.throws(() => trustProxySetting(invalid), /TRUST_PROXY/);
});

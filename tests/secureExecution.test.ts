import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { refuseUnisolatedClientScript } from '../server/ai/secureExecution';

describe('politique d’exécution de scripts clients', () => {
  it('autorise uniquement le chemin preset sans script utilisateur', () => {
    assert.equal(refuseUnisolatedClientScript(undefined), null);
    assert.equal(refuseUnisolatedClientScript(null), null);
  });

  it('refuse tout script client tant que le sandbox OS n’existe pas', () => {
    for (const value of ['', 'print(1)', 'import os; print(os.getcwd())', { code: 'print(1)' }]) {
      const refusal = refuseUnisolatedClientScript(value);
      assert.deepEqual(refusal, {
        status: 501,
        code: 'UNSANDBOXED_SCRIPT_EXECUTION_DISABLED',
        error: 'L’exécution de scripts fournis par le client est désactivée tant qu’un bac à sable OS isolé n’est pas configuré. Aucun script client n’a été exécuté.',
      });
    }
  });
});

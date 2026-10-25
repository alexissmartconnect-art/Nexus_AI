import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';

// Étape 0 de fiabilisation : la suite ne doit jamais joindre Firestore ni un fournisseur réel.
// Ce test échoue si le garde-fou (tests/setup/noExternalNetwork.cjs) n'est pas préchargé.
test('connexion TCP vers un hôte externe bloquée pendant les tests', async () => {
  const err = await new Promise<NodeJS.ErrnoException>((resolve, reject) => {
    const socket = net.connect({ host: 'firestore.googleapis.com', port: 443 });
    socket.once('connect', () => { socket.destroy(); reject(new Error('connexion externe réussie : garde-fou absent')); });
    socket.once('error', (e) => resolve(e as NodeJS.ErrnoException));
  });
  assert.equal(err.code, 'ENETUNREACH_TEST');
});

test('fetch vers un hôte externe échoue sans réseau réel', async () => {
  await assert.rejects(() => fetch('https://firestore.googleapis.com/', { signal: AbortSignal.timeout(3000) }));
});

test('loopback toujours autorisé', async () => {
  const server = net.createServer((s) => s.end());
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as net.AddressInfo;
  await new Promise<void>((resolve, reject) => {
    const s = net.connect({ host: '127.0.0.1', port }, () => { s.destroy(); resolve(); });
    s.once('error', reject);
  });
  server.close();
});

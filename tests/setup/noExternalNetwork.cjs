// Préchargé (node --require) par scripts/run-tests.mjs.
// Garantit que la suite de tests ne contacte JAMAIS un service externe (Firestore, fournisseurs IA…).
// Seules les connexions loopback sont autorisées ; tout le reste échoue immédiatement et bruyamment.
const net = require('node:net');
const dns = require('node:dns');

const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0', '']);
const blocked = [];

function isLoopback(host) {
  if (host == null) return true;
  const h = String(host).toLowerCase();
  return LOOPBACK.has(h) || /^127\./.test(h);
}

const originalConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function patchedConnect(...args) {
  let opts = args[0];
  if (Array.isArray(opts)) opts = opts[0];
  let host;
  if (opts && typeof opts === 'object') {
    if (opts.path) return originalConnect.apply(this, args);
    host = opts.host;
  } else if (typeof opts === 'number') {
    host = typeof args[1] === 'string' ? args[1] : 'localhost';
  } else if (typeof opts === 'string') {
    return originalConnect.apply(this, args); // chemin de socket unix
  }
  if (!isLoopback(host)) {
    blocked.push(String(host));
    const err = new Error(`[tests] Connexion réseau externe interdite pendant les tests : ${host}`);
    err.code = 'ENETUNREACH_TEST';
    process.nextTick(() => this.destroy(err));
    return this;
  }
  return originalConnect.apply(this, args);
};

const originalLookup = dns.lookup;
dns.lookup = function patchedLookup(hostname, ...rest) {
  if (!isLoopback(hostname) && !/^\d+\.\d+\.\d+\.\d+$/.test(String(hostname))) {
    const cb = rest[rest.length - 1];
    const err = new Error(`[tests] Résolution DNS externe interdite pendant les tests : ${hostname}`);
    err.code = 'ENOTFOUND';
    blocked.push(String(hostname));
    if (typeof cb === 'function') return process.nextTick(cb, err);
  }
  return originalLookup.call(dns, hostname, ...rest);
};

if (process.env.NEXUS_TEST_NET_REPORT === '1') {
  process.on('exit', () => {
    if (blocked.length) console.error('[tests] hôtes externes bloqués :', [...new Set(blocked)].join(', '));
  });
}

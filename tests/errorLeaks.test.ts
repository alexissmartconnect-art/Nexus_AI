import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { safeErrorMessage, safeUpstreamMessage, isInternalError } from '../server/security/publicError';
import { globalErrorHandler } from '../server/runtime/errorHandling';

const KEY = 'AIzaSy' + 'A'.repeat(33);

describe('safeErrorMessage', () => {
  it('remplace toute exception interne par le message générique', () => {
    const internals: unknown[] = [
      Object.assign(new Error('connect ECONNREFUSED 10.0.0.12:5432'), { code: 'ECONNREFUSED' }),
      new Error('ENOENT: no such file or directory, open \'/app/.data/accounts/ab12.json\''),
      new TypeError('Cannot read properties of undefined (reading \'apiKeys\')'),
      new Error('getaddrinfo ENOTFOUND internal.service.local'),
      new Error('fetch failed'),
      new Error('Unexpected token < in JSON at position 0'),
      new Error('boom\n    at Object.<anonymous> (/srv/app/server.ts:12:3)'),
      new Error('failed at /home/app/server/account/store.ts:88'),
      new Error('x'.repeat(500)),
      'une chaîne',
      { message: 'objet' },
      undefined,
    ];
    for (const e of internals) {
      assert.equal(safeErrorMessage(e, 'GENERIQUE'), 'GENERIQUE', String((e as Error)?.message ?? e));
    }
  });
  it('laisse passer un message applicatif lisible, secrets masqués', () => {
    assert.equal(safeErrorMessage(new Error('Quota épuisé pour ce fournisseur.'), 'G'), 'Quota épuisé pour ce fournisseur.');
    const out = safeErrorMessage(new Error(`Clé refusée : ${KEY}`), 'G');
    assert.ok(!out.includes(KEY));
  });
  it('isInternalError : erreurs système et natives', () => {
    assert.equal(isInternalError(new RangeError('x')), true);
    assert.equal(isInternalError(new Error('Message clair')), false);
  });
  it('safeUpstreamMessage : masque, borne, retombe sur le défaut', () => {
    assert.ok(!safeUpstreamMessage(`Incorrect API key provided: ${KEY}`, 'd').includes(KEY));
    assert.equal(safeUpstreamMessage('', 'défaut'), 'défaut');
    assert.equal(safeUpstreamMessage(undefined, 'défaut'), 'défaut');
    assert.ok(safeUpstreamMessage('a'.repeat(2000), 'd').length <= 300);
    assert.ok(!/\/home\/app/.test(safeUpstreamMessage('fail in /home/app/server/x.ts', 'd')));
  });
});

describe('gestionnaire d\'erreurs global', () => {
  async function call(err: unknown) {
    const app = express();
    app.get('/boom', (_req, _res, next) => next(err));
    app.use(globalErrorHandler);
    const server = http.createServer(app);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const origErr = console.error; console.error = () => {};
    try {
      const r = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/boom`);
      return { status: r.status, text: await r.text() };
    } finally { console.error = origErr; await new Promise<void>((r) => server.close(() => r())); }
  }
  it('5xx : message générique ; 4xx interne : message générique', async () => {
    const a = await call(Object.assign(new Error('ENOENT /app/.data/x.json'), { status: 500, code: 'ENOENT' }));
    assert.equal(a.status, 500);
    assert.ok(!/ENOENT|\.data/.test(a.text));
    const b = await call(Object.assign(new TypeError('Cannot read properties of undefined'), { status: 400 }));
    assert.equal(b.status, 400);
    assert.ok(!/Cannot read/.test(b.text));
  });
});

/**
 * Garde-fou statique : aucune route ne renvoie `err.message` brut. Les erreurs typées (rédigées pour l'utilisateur)
 * et les messages de fournisseurs passent par des fonctions identifiées ; tout autre usage échoue ici.
 */
describe('analyse statique : pas de fuite d\'exception dans les réponses', () => {
  function listFiles(dir: string, out: string[] = []): string[] {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) listFiles(p, out); else if (p.endsWith('.ts')) out.push(p);
    }
    return out;
  }
  const FILES = ['server.ts', ...listFiles('server')];
  // Erreurs applicatives dont le message est rédigé pour l'utilisateur (classes dédiées).
  const TYPED_OK = /\b(?:err|e|error|pe|classified|ttsErr|pub)\.message\b/;
  const RAW_FORMS = [
    /String\((?:err|error|e)\)/,
    /(?:err|error|e)\??\.stack/,
    /(?:err|error|e) instanceof Error \? (?:err|error|e)\.message/,
    /(?:err|error|e)\??\.message \|\|/,
    /\$\{(?:err|error|e)\.message\}/,
  ];

  it('les formes brutes (err.message || …, String(err), stack) n\'apparaissent pas dans un appel de réponse', () => {
    const offenders: string[] = [];
    for (const f of FILES) {
      const src = fs.readFileSync(f, 'utf8');
      const re = /\b(?:res|response)(?:\.status\([^)]*\))?\.(?:json|send)\(|\bres\.write\(/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src))) {
        let i = m.index + m[0].length, depth = 1;
        while (i < src.length && depth) { const c = src[i++]; if (c === '(') depth++; else if (c === ')') depth--; }
        const span = src.slice(m.index, i);
        if (RAW_FORMS.some((r) => r.test(span))) {
          // tolérées : fonctions d'assainissement, et branches typées déjà filtrées par instanceof d'une classe applicative
          if (/safeErrorMessage|safeUpstreamMessage|instanceof (?:BadRequest|OpenRouterVideoError|AiProviderError)/.test(span)) continue;
          // `e?.message || 'défaut'` des classes typées (OpenRouterVideoError / AiProviderError) : variable assignée par instanceof
          const before = src.slice(Math.max(0, m.index - 400), m.index);
          if (/const (?:e|pe) = err instanceof (?:OpenRouterVideoError|AiProviderError) \? err : null;/.test(before)) continue;
          offenders.push(`${f}:${src.slice(0, m.index).split('\n').length}`);
        }
      }
    }
    assert.deepEqual(offenders, [], 'utiliser safeErrorMessage(err, "message français") + logServerError');
  });

  it('server.ts n\'envoie plus d\'exception brute (catch -> msg -> réponse)', () => {
    const src = fs.readFileSync('server.ts', 'utf8');
    assert.equal(/error: msg \}\);\n\s*\}\n\}\);/.test(src) && /instanceof Error \? err\.message : '[^']+';\n\s*console\.error\([^\n]+\);\n\s*res\.status\(500\)\.json\(\{ ok: false, error: msg/.test(src), false);
  });
});

/**
 * Garde-fous qui lisent le source. Ils échouent si une régression rouvre une fuite ou
 * duplique une décision que la charte réserve à un seul endroit.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
const aiFiles = (): string[] => {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = path.join(dir, e.name);
      if (e.isDirectory()) walk(rel);
      else if (rel.endsWith('.ts')) out.push(rel);
    }
  };
  walk('server/ai');
  return out;
};

/** Plafond de server.ts : le fichier ne doit jamais grossir. Abaisser ce plafond à chaque réduction. */
const SERVER_LINES_CEILING = 8430;

describe('garde-fous de confidentialité (source)', () => {
  it('toute URL Pollinations contenant un prompt est précédée du garde', () => {
    for (const f of ['server.ts', ...aiFiles()]) {
      const src = read(f);
      const re = /pollinations\.ai\/[^`'"\n]*\$\{/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src))) {
        const window = src.slice(Math.max(0, m.index - 400), m.index + 300);
        assert.ok(window.includes('guardThirdPartyPrompt('), `URL Pollinations sans garde : ${f} @${m.index}`);
      }
    }
  });

  it('aucun data_collection:deny en dur ailleurs que dans la politique', () => {
    for (const f of ['server.ts', ...aiFiles().filter((x) => !x.endsWith('policy.ts'))]) {
      assert.equal((read(f).match(/data_collection:\s*'deny'/g) || []).length, 0, `filtre ZDR en dur dans ${f}`);
    }
  });

  it('les adaptateurs ne lisent jamais la préférence client (req.body / zeroRetention brut)', () => {
    for (const f of aiFiles().filter((x) => x.includes('adapters/'))) {
      const src = read(f);
      assert.ok(!/req\.body/.test(src), `${f} lit req.body`);
      const raw = src.match(/zeroRetention/g) || [];
      const viaDecision = src.match(/decision\.zeroRetention/g) || [];
      assert.equal(raw.length, viaDecision.length, `${f} lit zeroRetention autrement que via la décision serveur`);
    }
  });

  it('pas de duplication de la logique admin : server/ai ne décide jamais du rôle admin', () => {
    for (const f of aiFiles()) {
      const src = read(f);
      assert.ok(!/ADMIN_EMAILS|isAdminClaims|markAdminVerified|FIREBASE_PROJECT_ID\s*=/.test(src), `logique admin dupliquée dans ${f}`);
    }
  });

  it('aucun prompt journalisé par le module de politique et les quotas', () => {
    for (const f of ['server/ai/policy.ts', 'server/ai/quota.ts']) {
      const src = read(f);
      const logs = src.match(/console\.(log|warn|error|info)\([^)]*(content|prompt|text|message)/g) || [];
      assert.equal(logs.length, 0, `journalisation potentielle de contenu dans ${f}`);
    }
  });

  it('une seule route publique IA : POST /api/ai/run est la cible de référence du client', () => {
    const client = ['src/lib/aiRouter/routerEngine.ts', 'src/lib/orchestratorEngine.ts', 'src/components/PodcastStudioModal.tsx'];
    for (const f of client) {
      const src = read(f);
      assert.ok(!/fetch\('\/api\/(stream|proxy|gemini\/chat|openrouter\/chat|chat')/.test(src) || src.includes("'/api/stream/agnes'") || src.includes("'/api/stream/anthropic'") || src.includes("'/api/stream/qwen'") || src.includes("'/api/stream/openai'") || src.includes("'/api/stream/deepseek'"),
        `${f} appelle encore une route IA héritée non migrée`);
    }
    assert.ok(read('src/lib/aiRouter/routerEngine.ts').includes("fetch('/api/ai/run'"));
  });
});

describe('ratchet server.ts', () => {
  it(`server.ts ne dépasse jamais ${SERVER_LINES_CEILING} lignes`, () => {
    const src = read('server.ts');
    const lines = src.split('\n').length - (src.endsWith('\n') ? 1 : 0); // même comptage que wc -l
    assert.ok(lines <= SERVER_LINES_CEILING, `server.ts = ${lines} lignes (plafond ${SERVER_LINES_CEILING})`);
  });
});

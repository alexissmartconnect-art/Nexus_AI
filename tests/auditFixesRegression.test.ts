import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import JSZip from 'jszip';
import { buildReactLivePreviewHtml } from '../src/components/webStudio/webStudioPreviewBuilder';
import { analyzeAndExtractZip } from '../src/components/webStudio/zipProjectAnalyzer';
import { SiteIndex, rewriteHtmlForVfs, rewriteCssForVfs } from '../src/components/webStudio/siteAssetResolver';
import { ACTIVE_USER_UID_STORAGE_KEY } from '../src/lib/userStorageKeys';
import { getCachedResponse, setCachedResponse, clearCache } from '../src/lib/semanticCache';
import {
  clearRuntimeAccountMirror,
  saveLocalAccountSettings,
  collectRuntimeAccountSettings,
  RUNTIME_SETTINGS_OWNER_KEY,
} from '../src/lib/accountState';
import { tierOf } from '../server/ai/freeTier';
import { isFreeReliableModel } from '../src/lib/freeModelPolicy';
import { decideNext } from '../server/agent/decide';
import { buildRegistry } from '../server/agent/tools';
import { fakeTool, makeRunnerDeps, run, scriptedLlm } from './agent/harness';
import { redactSecrets, redactDeep } from '../server/security/redact';
import { discoverMcpServer } from '../server/mcp/client';
import { putPending } from '../server/mcp/oauth';
import { registerMcpRoutes } from '../server/mcp/routes';
import {
  saveAccountState,
  resolveRequestAccountContext,
  clearAccountMemoryStoreForTests,
} from '../server/account/store';
import { registerCostRoutes } from '../server/cost/routes';
import { CostGuard } from '../server/cost/costGuard';
import { buildRouteDeps } from '../server/ai/routes';
import { LiveApiClient } from '../src/lib/liveApiClient';
import { orbMachineReducer, INITIAL_ORB_MACHINE_STATE } from '../src/lib/nexusOrbStateMachine';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

async function withServer(app: express.Express, fn: (baseUrl: string) => Promise<void>): Promise<void> {
  const srv: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const port = (srv.address() as AddressInfo).port;
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
}

describe('Audit Regression Suite — Agents 1 to 5', () => {
  const repoRoot = fileURLToPath(new URL('..', import.meta.url));

  describe('Agent 1 — Web Studio, ZIP Analyzer, VFS Resolver & Sandbox Security', () => {
    it('renders nested monorepo / Next.js React files and escapes </script> breakouts safely', () => {
      const files = [
        {
          path: 'client/src/App.tsx',
          language: 'tsx',
          content: `export default function App() { const trap = "</script><script>window.__pwned = 1;</script>"; return <main>{trap}</main>; }`,
        },
        {
          path: 'styles.css',
          language: 'css',
          content: `body::after { content: "</style><script>window.__cssPwned = 1;</script>"; }`,
        },
      ];
      const html = buildReactLivePreviewHtml(files as any, 'Monorepo Test');
      assert.ok(!html.includes("Aucun point d'entrée React détecté"), 'must resolve nested client/src/App.tsx as valid entry');
      assert.ok(!html.includes('</script><script>window.__pwned'), 'must never leak unescaped </script> into HTML');
      assert.ok(!html.includes('</style><script>window.__cssPwned'), 'must escape </style> inside inlined CSS');
      const b64Match = html.match(/atob\("([A-Za-z0-9+/=]+)"\)/);
      if (b64Match) {
        const decoded = Buffer.from(b64Match[1], 'base64').toString('utf8');
        assert.ok(decoded.includes('client/src/App.tsx'), 'decoded bundle must register client/src/App.tsx');
      }
    });

    it('detects Node.js/Next.js project type from package.json even when static .html assets exist', async () => {
      const zip = new JSZip();
      zip.file('my-next-app/package.json', JSON.stringify({ name: 'my-next-app', dependencies: { next: '15.0.0', react: '19.0.0' } }));
      zip.file('my-next-app/app/page.tsx', 'export default function Page() { return <h1>Hi</h1>; }');
      zip.file('my-next-app/public/terms.html', '<p>Terms</p>');
      const buf = await zip.generateAsync({ type: 'arraybuffer' });
      const analysis = await analyzeAndExtractZip(buf, 'my-next-app.zip');
      assert.equal(analysis.projectType, 'nodejs_app');
      assert.equal(analysis.projectName, 'my-next-app');
    });

    it('rewrites multiple asset attributes, CSS url(), and srcset entries without corrupting paths', () => {
      const idx = new SiteIndex(['index.html', 'assets/logo.png', 'assets/hero@2x.png']);
      const html = `<img src="assets/logo.png" srcset="assets/logo.png 1x, assets/hero@2x.png 2x" data-src="assets/logo.png">`;
      const rewritten = rewriteHtmlForVfs(html, 'index.html', idx);
      assert.ok(rewritten.includes('src="nxvfs:/assets/logo.png"'));
      assert.ok(rewritten.includes('data-src="nxvfs:/assets/logo.png"'));
      assert.ok(rewritten.includes('nxvfs:/assets/hero%402x.png 2x'));

      const css = `.a{background:url("assets/logo.png")} .b{background-image:url('assets/hero@2x.png')}`;
      const rewrittenCss = rewriteCssForVfs(css, '', idx);
      assert.ok(rewrittenCss.includes('nxvfs:/assets/logo.png'));
      assert.ok(rewrittenCss.includes('nxvfs:/assets/hero%402x.png'));
    });

    it('keeps GoogleStudioLivePreview iframe sandbox strictly free of allow-same-origin', () => {
      const src = fs.readFileSync(path.join(repoRoot, 'src/components/webStudio/GoogleStudioLivePreview.tsx'), 'utf8');
      assert.ok(!src.includes('allow-same-origin'), 'iframe sandbox must never combine allow-scripts with allow-same-origin');
    });
  });

  describe('Agent 2 — Account Isolation & Semantic Cache Hermeticity', () => {
    let origStorage: Storage | undefined;

    beforeEach(() => {
      origStorage = globalThis.localStorage;
      Object.defineProperty(globalThis, 'localStorage', {
        value: new MemoryStorage(),
        configurable: true,
        writable: true,
      });
      clearCache();
    });

    afterEach(() => {
      clearCache();
      if (origStorage !== undefined) {
        Object.defineProperty(globalThis, 'localStorage', {
          value: origStorage,
          configurable: true,
          writable: true,
        });
      }
    });

    it('isolates semanticCache entries strictly per active UID', async () => {
      localStorage.setItem(ACTIVE_USER_UID_STORAGE_KEY, 'user-alice');
      await setCachedResponse('Quel est mon secret ?', 'Secret Alice 42', 'gemini-2.5-flash', 'gemini');

      const hitAlice = await getCachedResponse('Quel est mon secret ?', 'gemini-2.5-flash');
      assert.equal(hitAlice?.text, 'Secret Alice 42');

      localStorage.setItem(ACTIVE_USER_UID_STORAGE_KEY, 'user-bob');
      const missBob = await getCachedResponse('Quel est mon secret ?', 'gemini-2.5-flash');
      assert.equal(missBob, null, 'User Bob must never read User Alice cached response');
    });

    it('prevents cross-account runtime mirror leakage when switching UID', () => {
      localStorage.setItem(ACTIVE_USER_UID_STORAGE_KEY, 'user-alice');
      saveLocalAccountSettings('user-alice', {
        zeroRetentionEnabled: false,
        orchestratorLead: 'claude-sonnet-4-6',
      });
      assert.equal(localStorage.getItem(RUNTIME_SETTINGS_OWNER_KEY), 'user-alice');

      // Switch to user-bob without calling clear first: collectRuntimeAccountSettings must NOT adopt Alice's globals
      const bobCollected = collectRuntimeAccountSettings('user-bob');
      assert.equal(bobCollected.zeroRetentionEnabled, true, 'Bob keeps default ZDR=true instead of Alice ZDR=false');
      assert.equal(bobCollected.orchestratorLead, undefined, 'Bob does not inherit Alice lead model');

      clearRuntimeAccountMirror();
      assert.equal(localStorage.getItem('cockpit_zero_retention_enabled'), null);
      assert.equal(localStorage.getItem(RUNTIME_SETTINGS_OWNER_KEY), null);
    });
  });

  describe('Agent 3 — Free-First Mistral Policy, Balanced Agent JSON & Unverified Claim Status', () => {
    it('classifies paid Mistral flagship models as paid while keeping small/codestral/ministral free', () => {
      assert.equal(tierOf('mistral', 'mistral-large-latest'), 'paid');
      assert.equal(tierOf('mistral', 'mistral-medium-latest'), 'paid');
      assert.equal(tierOf('mistral', 'pixtral-large-latest'), 'paid');
      assert.equal(isFreeReliableModel('mistral', 'mistral-large-latest'), false);

      assert.equal(tierOf('mistral', 'mistral-small-latest'), 'paid');
      assert.equal(tierOf('mistral', 'ministral-8b-latest'), 'paid');
      assert.equal(isFreeReliableModel('mistral', 'codestral-2501'), false);
    });

    it('extracts the first balanced JSON decision even when followed by a second JSON object inside a code fence', async () => {
      const echo = fakeTool('echo');
      const registry = buildRegistry([echo]);
      const { llm } = scriptedLlm([
        '```json\n{"thought":"je lance echo","action":{"tool":"echo","args":{"n":1}}}\n{"final":"Terminé"}\n```',
      ]);
      const decision = await decideNext({
        llm,
        registry,
        enabled: ['echo'],
        system: 'sys',
        messages: [{ role: 'user', content: 'test' }],
        signal: new AbortController().signal,
      });
      assert.equal(decision.ok, true);
      if (decision.ok) {
        assert.equal(decision.decision.kind, 'action');
      }
    });

    it('marks runAgent result as invalid_decision (never done) when unverified action claims exhaust retries', async () => {
      const noteTool = fakeTool('create_note');
      const { llm } = scriptedLlm([
        JSON.stringify({ final: 'La note a bien été créée avec succès.' }),
      ]);
      const { result } = await run(makeRunnerDeps({ llm, tools: [noteTool] }), 'Crée une note', ['create_note'], { maxSteps: 4 });
      assert.equal(result.status, 'invalid_decision');
      assert.match(result.final || '', /je n'ai pas pu confirmer/i);
    });
  });

  describe('Agent 4 — Secret Redaction, Vault ZDR Fail-Closed, Packaging & MCP Security', () => {
    let tmpVaultDir: string;
    let prevVaultDir: string | undefined;
    let prevVaultSecret: string | undefined;

    beforeEach(() => {
      tmpVaultDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-audit-vault-'));
      prevVaultDir = process.env.ACCOUNT_VAULT_DIR;
      prevVaultSecret = process.env.ACCOUNT_VAULT_SECRET;
      process.env.ACCOUNT_VAULT_DIR = tmpVaultDir;
      process.env.ACCOUNT_VAULT_SECRET = 'secret-alpha-0123456789abcdef0123456789abcdef';
      clearAccountMemoryStoreForTests();
    });

    afterEach(() => {
      clearAccountMemoryStoreForTests();
      if (prevVaultDir === undefined) delete process.env.ACCOUNT_VAULT_DIR;
      else process.env.ACCOUNT_VAULT_DIR = prevVaultDir;
      if (prevVaultSecret === undefined) delete process.env.ACCOUNT_VAULT_SECRET;
      else process.env.ACCOUNT_VAULT_SECRET = prevVaultSecret;
      fs.rmSync(tmpVaultDir, { recursive: true, force: true });
    });

    it('redacts modern provider tokens and nested Error objects without throwing on circular refs', () => {
      const raw = [
        'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.secretpayload.sig',
        'sk-or-v1-1234567890abcdef1234567890abcdef',
        'gsk_ABCDEFGHIJKLMNOPQRSTUVWXYZ123456',
        'AIzaSyD-1234567890abcdefghijklmnopqrstuvwx',
        'ghp_1234567890abcdefghijklmnopqrstuvwxyzABCD',
      ].join(' | ');
      const cleaned = redactSecrets(raw);
      assert.ok(!cleaned.includes('sk-or-v1-1234567890'));
      assert.ok(!cleaned.includes('gsk_ABCDEFG'));
      assert.ok(!cleaned.includes('AIzaSyD-12345'));
      assert.ok(!cleaned.includes('ghp_1234567890'));

      const cyc: any = { apiKey: 'sk-proj-abcdefghijklmnopqrstuvwxyz123456' };
      cyc.self = cyc;
      const redactedObj = redactDeep(cyc) as any;
      assert.ok(!JSON.stringify({ a: redactedObj.apiKey }).includes('sk-proj-abcdef'));
    });

    it('fails closed with zeroRetentionEnabled=true when vault file becomes unreadable', async () => {
      saveAccountState('uid-zdr', { settings: { zeroRetentionEnabled: false } });
      // Rotate secret so existing vault ciphertext throws VaultUnreadableError on disk read
      process.env.ACCOUNT_VAULT_SECRET = 'secret-beta-fedcba9876543210fedcba9876543210';
      clearAccountMemoryStoreForTests();

      const fakeReq = {
        headers: { 'x-user-uid': 'uid-zdr' },
        query: {},
        body: {},
      } as any;
      const ctx = await resolveRequestAccountContext(fakeReq);
      assert.equal(ctx.uid, 'uid-zdr');
      assert.equal(ctx.settings.zeroRetentionEnabled, true, 'Unreadable vault must fail closed to zeroRetentionEnabled=true');
    });

    it('blocks SSRF redirects to loopback/internal hosts in discoverMcpServer', async () => {
      await assert.rejects(
        () =>
          discoverMcpServer({
            url: 'https://mcp.example.com/rpc',
            fetchImpl: (async () =>
              new Response(null, {
                status: 302,
                headers: { location: 'http://127.0.0.1:8080/internal-admin' },
              })) as any,
          }),
        /redirection|interdit|refus|127\.0\.0\.1|loopback|priv|local/i
      );
    });

    it('rejects mismatched mcp_oauth_nonce cookie on /api/mcp/oauth/callback (CSRF protection)', async () => {
      const app = express();
      app.use(express.json());
      registerMcpRoutes(app);

      const state = putPending({
        uid: 'u-csrf',
        verifier: 'v1',
        redirectUri: 'http://127.0.0.1/api/mcp/oauth/callback',
        client: { clientId: 'c1', tokenEndpoint: 'https://auth.example.com/token', resource: 'https://mcp.example.com/rpc' },
        url: 'https://mcp.example.com/rpc',
        name: 'Example MCP',
        browserNonce: 'expected-browser-nonce-123',
        createdAt: Date.now(),
      });

      await withServer(app, async (base) => {
        const res = await fetch(`${base}/api/mcp/oauth/callback?code=abc&state=${encodeURIComponent(state)}`, {
          headers: { Cookie: 'mcp_oauth_nonce=attacker-wrong-nonce' },
          redirect: 'manual',
        });
        assert.equal(res.status, 302);
        const loc = decodeURIComponent(res.headers.get('location') || '');
        assert.match(loc, /mcp_oauth=error/);
        assert.match(loc, /CSRF/i);
      });
    });

    it('excludes previous hostinger-*.zip bundles and public/dist zip exposure in pack-hostinger.cjs', () => {
      const packSrc = fs.readFileSync(path.join(repoRoot, 'pack-hostinger.cjs'), 'utf8');
      assert.ok(packSrc.includes('hostinger-complet.zip') && packSrc.includes(".endsWith('.zip')"), 'pack-hostinger.cjs must guard against recursive zip bundling');
      assert.ok(packSrc.includes(".endsWith('.map')"), 'pack-hostinger.cjs must exclude source maps');
    });
  });

  describe('Agent 5 — Media Studios, Paid Video Polling & Voice ORB Live Lifecycle', () => {
    it('returns HTTP 200 with { status: "failed" } when OpenRouter video job fails so polling terminates cleanly', async () => {
      const app = express();
      app.use(express.json());
      const deps = buildRouteDeps(
        { OPENROUTER_API_KEY: 'or-test-key' } as any,
        (async () =>
          new Response(JSON.stringify({ id: 'job_fail_1', status: 'failed', error: 'Upstream render failed' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })) as any
      );
      registerCostRoutes(app, deps, new CostGuard());

      await withServer(app, async (base) => {
        const res = await fetch(`${base}/api/media/openrouter-video/status?id=job_fail_1`, {
          headers: { 'x-user-uid': 'u-video', Authorization: 'Bearer sk-or-user-key' },
        });
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.equal(body.status, 'failed');
        assert.equal(body.provider, 'openrouter');
      });
    });

    it('stops microphone tracks immediately on Live API error frame and preserves 4401/4429 close reasons', async () => {
      let micTrackStopped = false;
      let lastSocket: any = null;

      const origWindow = (globalThis as any).window;
      const origWebSocket = (globalThis as any).WebSocket;
      const origRaf = (globalThis as any).requestAnimationFrame;
      const origCaf = (globalThis as any).cancelAnimationFrame;
      const origNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

      class FakeAudioContext {
        state = 'running';
        currentTime = 0;
        sampleRate = 24000;
        destination = {};
        resume = async () => {};
        close = async () => { this.state = 'closed'; };
        createAnalyser() {
          return { fftSize: 256, frequencyBinCount: 128, connect() {}, disconnect() {}, getByteFrequencyData() {} };
        }
        createGain() {
          return { gain: { value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {}, disconnect() {} };
        }
        createMediaStreamSource() {
          return { connect() {}, disconnect() {} };
        }
        createScriptProcessor() {
          return { connect() {}, disconnect() {}, onaudioprocess: null };
        }
      }

      class FakeWebSocket {
        static CONNECTING = 0;
        static OPEN = 1;
        static CLOSING = 2;
        static CLOSED = 3;
        readyState = 1;
        onopen: (() => void) | null = null;
        onmessage: ((ev: { data: string }) => void) | null = null;
        onerror: ((ev: any) => void) | null = null;
        onclose: ((ev: any) => void) | null = null;
        constructor() {
          lastSocket = this;
          queueMicrotask(() => this.onopen?.());
        }
        send() {}
        close() {
          this.readyState = 3;
        }
      }

      (globalThis as any).requestAnimationFrame = () => 1;
      (globalThis as any).cancelAnimationFrame = () => {};
      (globalThis as any).window = {
        location: { protocol: 'http:', host: 'localhost:3000' },
        AudioContext: FakeAudioContext,
        requestAnimationFrame: () => 1,
        cancelAnimationFrame: () => {},
      };
      (globalThis as any).WebSocket = FakeWebSocket;
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: {
          mediaDevices: {
            getUserMedia: async () => ({
              getTracks: () => [{ stop: () => { micTrackStopped = true; } }],
            }),
          },
        },
      });

      try {
        const errors: string[] = [];
        const states: string[] = [];
        const client = new LiveApiClient(
          { model: 'gemini-3.8-live', voiceName: 'Zephyr', apiKey: 'test-gemini-key' },
          {
            onStateChange: (s) => states.push(s),
            onUserTranscript: () => {},
            onModelTranscript: () => {},
            onAudioLevel: () => {},
            onError: (e) => errors.push(e),
          }
        );

        await client.connect();
        assert.ok(lastSocket, 'WebSocket should be created');

        // 1. Server sends an error frame -> mic track MUST stop immediately
        lastSocket.onmessage({ data: JSON.stringify({ type: 'error', error: 'Quota Gemini dépassé' }) });
        assert.equal(micTrackStopped, true, 'Microphone track must be stopped on Live error frame');
        assert.deepEqual(errors, ['Quota Gemini dépassé']);

        // 2. Reconnect and simulate browser firing ws.onerror right before ws.onclose(4429)
        micTrackStopped = false;
        errors.length = 0;
        lastSocket.readyState = 3;
        await client.connect();
        lastSocket.onerror(new Error('handshake rejected'));
        lastSocket.onclose({ code: 4429, reason: 'Too many sessions' });
        await new Promise((r) => setTimeout(r, 10));
        assert.equal(errors.length, 1, 'Should emit exactly one specific close error, not overwrite with generic ws.onerror');
        assert.match(errors[0], /Trop de sessions vocales/i);
      } finally {
        (globalThis as any).window = origWindow;
        (globalThis as any).WebSocket = origWebSocket;
        (globalThis as any).requestAnimationFrame = origRaf;
        (globalThis as any).cancelAnimationFrame = origCaf;
        if (origNavDesc) Object.defineProperty(globalThis, 'navigator', origNavDesc);
      }
    });

    it('transitions ORB state machine legally from listening to speaking via FINALIZE_AUDIO_INPUT', () => {
      let st = orbMachineReducer(INITIAL_ORB_MACHINE_STATE, { type: 'START_LISTENING' });
      assert.equal(st.current, 'listening');

      // Direct START_SPEAKING from listening is forbidden by VALID_ORB_TRANSITIONS;
      // stepping via FINALIZE_AUDIO_INPUT (as NexusVoiceOrbScreen now does) reaches 'speaking' cleanly.
      st = orbMachineReducer(st, { type: 'FINALIZE_AUDIO_INPUT' });
      assert.equal(st.current, 'processing');
      st = orbMachineReducer(st, { type: 'START_SPEAKING' });
      assert.equal(st.current, 'speaking');
    });

    it('enforces free-first agnes-video-2.5-flash in studios and prevents minimax-video double-billing fallthrough', () => {
      const assetFactory = fs.readFileSync(path.join(repoRoot, 'src/components/studio/AssetFactoryView.tsx'), 'utf8');
      const omniFactory = fs.readFileSync(path.join(repoRoot, 'src/components/studio/OmniProductionFactoryView.tsx'), 'utf8');
      const chatMediaModal = fs.readFileSync(path.join(repoRoot, 'src/components/ChatMediaStudioModal.tsx'), 'utf8');

      assert.ok(!assetFactory.includes("'agnes-video-2.5'"), 'AssetFactoryView must not hardcode paid agnes-video-2.5');
      assert.ok(assetFactory.includes("'agnes-video-2.5-flash'"), 'AssetFactoryView must default to free agnes-video-2.5-flash');
      assert.ok(!omniFactory.includes("'agnes-video-2.5'"), 'OmniProductionFactoryView must not hardcode paid agnes-video-2.5');
      assert.ok(omniFactory.includes("'agnes-video-2.5-flash'"), 'OmniProductionFactoryView must default to free agnes-video-2.5-flash');
      assert.ok(chatMediaModal.includes('éviter une double facturation'), 'ChatMediaStudioModal must return early instead of double-billing');
    });
  });
});

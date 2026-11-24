/**
 * Découverte et lancement du Chromium du navigateur interne.
 *
 * Deux modes, choisis par configuration :
 *  • local (par défaut) : le serveur lance lui-même un Chrome/Chromium installé sur la machine,
 *    en mode headless, avec un profil TEMPORAIRE et isolé (aucun cookie ni session de l'utilisateur) ;
 *  • distant : `BROWSER_CDP_URL` pointe vers un Chromium déjà démarré (poste de travail,
 *    conteneur dédié, Browserless…), auquel on se connecte via le protocole DevTools.
 *
 * Si aucun binaire n'est trouvé, l'API répond explicitement « indisponible » avec la procédure :
 * aucune capture ni page simulée n'est renvoyée (règle anti-mocking du projet).
 */
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type BrowserEngine = 'local-chromium' | 'remote-cdp';

export class BrowserUnavailableError extends Error {
  readonly hint: string;
  constructor(message: string, hint: string) {
    super(message);
    this.name = 'BrowserUnavailableError';
    this.hint = hint;
  }
}

export const BROWSER_SETUP_HINT =
  'Installez Chrome/Chromium sur la machine du serveur (Debian/Ubuntu : « apt-get install -y chromium » ; Alpine : « apk add chromium ») ' +
  'ou démarrez un Chromium distant puis renseignez BROWSER_CDP_URL (ex. http://127.0.0.1:9222). ' +
  'Vous pouvez aussi indiquer le binaire exact avec BROWSER_CHROMIUM_PATH.';

const EXECUTABLE_NAMES = [
  'chromium',
  'chromium-browser',
  'google-chrome',
  'google-chrome-stable',
  'chrome',
  'microsoft-edge',
  'microsoft-edge-stable',
  'msedge',
  'brave-browser',
];

function isExecutableFile(candidate: string): boolean {
  try {
    const st = fs.statSync(candidate);
    if (!st.isFile()) return false;
    if (process.platform !== 'win32') fs.accessSync(candidate, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

const ABSOLUTE_CANDIDATES = [
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/snap/bin/chromium',
  '/opt/google/chrome/chrome',
  '/opt/chromium/chrome',
  '/opt/chromium.org/chromium/chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
];

const WINDOWS_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Chromium\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

/**
 * Cherche un exécutable Chromium. Ordre : variables d'environnement explicites, puis noms connus
 * dans le PATH, puis emplacements d'installation standards. Aucun shell n'est utilisé.
 */
export function findChromiumExecutable(env: NodeJS.ProcessEnv = process.env): string | null {
  const explicit = [env.BROWSER_CHROMIUM_PATH, env.CHROMIUM_PATH, env.CHROME_PATH, env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, env.PUPPETEER_EXECUTABLE_PATH]
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter(Boolean);
  for (const candidate of explicit) if (isExecutableFile(candidate)) return candidate;

  const names = process.platform === 'win32' ? [...EXECUTABLE_NAMES.map((n) => `${n}.exe`), ...EXECUTABLE_NAMES] : EXECUTABLE_NAMES;
  const dirs = String(env.PATH || env.Path || '')
    .split(path.delimiter)
    .map((d) => d.trim())
    .filter(Boolean);
  for (const dir of dirs) {
    for (const name of names) {
      const full = path.join(dir, name);
      if (isExecutableFile(full)) return full;
    }
  }

  for (const candidate of process.platform === 'win32' ? WINDOWS_CANDIDATES : ABSOLUTE_CANDIDATES) {
    if (isExecutableFile(candidate)) return candidate;
  }

  // Nouveau layout d'Edge (Windows 11 24H2+) : l'exécutable n'est plus dans
  // Application\msedge.exe mais dans un dossier versionné — on scanne et on retient
  // la version la plus haute (EdgeCore, puis Edge/Application/<version>/).
  if (process.platform === 'win32') {
    for (const base of [
      'C:\\Program Files (x86)\\Microsoft\\EdgeCore',
      'C:\\Program Files\\Microsoft\\EdgeCore',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application',
      'C:\\Program Files\\Microsoft\\Edge\\Application',
    ]) {
      const exe = latestVersionedEdge(base);
      if (exe) return exe;
    }
  }
  return null;
}

/** Scanne un dossier contenant des sous-dossiers `<version>/` et renvoie le msedge.exe de la version la plus haute, ou null. */
export function latestVersionedEdge(dir: string): string | null {
  let names: string[];
  try {
    names = fs.readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name);
  } catch {
    return null;
  }
  const versions = names
    .map((name) => ({ name, parts: name.split('.').map(Number) }))
    .filter((v) => v.parts.length >= 2 && v.parts.every((p) => Number.isFinite(p) && p >= 0))
    .sort((a, b) => {
      const len = Math.max(a.parts.length, b.parts.length);
      for (let i = 0; i < len; i += 1) {
        const d = (b.parts[i] ?? 0) - (a.parts[i] ?? 0);
        if (d !== 0) return d;
      }
      return 0;
    });
  for (const v of versions) {
    const exe = path.join(dir, v.name, 'msedge.exe');
    if (isExecutableFile(exe)) return exe;
  }
  return null;
}

export interface RemoteEndpoint {
  wsEndpoint: string;
  browserVersion?: string;
}

/** Résout `BROWSER_CDP_URL` (ws://, wss://, http://, https://) vers une adresse WebSocket DevTools. */
export async function resolveRemoteCdpEndpoint(raw: string, timeoutMs = 10_000): Promise<RemoteEndpoint> {
  const target = raw.trim();
  if (!target) throw new Error('BROWSER_CDP_URL est vide.');
  if (/^wss?:\/\//i.test(target)) return { wsEndpoint: target };
  if (!/^https?:\/\//i.test(target)) throw new Error('BROWSER_CDP_URL doit commencer par http(s):// ou ws(s)://.');
  const base = target.replace(/\/+$/, '');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.max(1000, timeoutMs));
  try {
    const res = await fetch(`${base}/json/version`, { signal: ctrl.signal, headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`le point de pilotage a répondu ${res.status}`);
    const data = (await res.json()) as { webSocketDebuggerUrl?: unknown; Browser?: unknown };
    if (typeof data?.webSocketDebuggerUrl !== 'string' || !data.webSocketDebuggerUrl) {
      throw new Error('réponse sans webSocketDebuggerUrl (est-ce bien un port de débogage Chrome ?)');
    }
    return {
      wsEndpoint: data.webSocketDebuggerUrl,
      browserVersion: typeof data.Browser === 'string' ? data.Browser : undefined,
    };
  } catch (err: any) {
    throw new Error(`Connexion au Chromium distant impossible (${String(err?.message || err).slice(0, 200)}).`);
  } finally {
    clearTimeout(timer);
  }
}

export interface ChromiumProcess {
  wsEndpoint: string;
  engine: BrowserEngine;
  executable?: string;
  browserVersion?: string;
  pid?: number;
  /** Ferme le navigateur (uniquement s'il a été lancé par nous) et supprime le profil temporaire. */
  close(): Promise<void>;
}

export interface LaunchOptions {
  env?: NodeJS.ProcessEnv;
  executablePath?: string | null;
  /** Point de pilotage distant déjà résolu (ws://…). */
  wsEndpoint?: string;
  headless?: boolean;
  noSandbox?: boolean;
  width?: number;
  height?: number;
  startupTimeoutMs?: number;
  userDataDir?: string;
  /** Injection de test : remplace `spawn`. */
  spawnImpl?: typeof spawn;
}

const SAFE_ARGS = [
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-background-networking',
  '--disable-background-timer-throttling',
  '--disable-breakpad',
  '--disable-client-side-phishing-detection',
  '--disable-component-update',
  '--disable-default-apps',
  '--disable-domain-reliability',
  '--disable-extensions',
  '--disable-features=Translate,MediaRouter,OptimizationHints,InterestFeedContentSuggestions',
  '--disable-hang-monitor',
  '--disable-popup-blocking',
  '--disable-prompt-on-repost',
  '--disable-sync',
  '--disable-dev-shm-usage',
  '--metrics-recording-only',
  '--mute-audio',
  '--no-service-autorun',
  '--password-store=basic',
  '--use-mock-keychain',
  '--deny-permission-prompts',
  '--hide-scrollbars',
];

/** Lance un Chromium local et renvoie son point de pilotage DevTools (ws://127.0.0.1:PORT/…). */
export function launchLocalChromium(opts: LaunchOptions = {}): Promise<ChromiumProcess> {
  const env = opts.env ?? process.env;
  const executable = (opts.executablePath === undefined ? findChromiumExecutable(env) : opts.executablePath) || '';
  if (!executable) {
    return Promise.reject(
      new BrowserUnavailableError(
        'Aucun Chromium/Chrome détecté sur le serveur : le navigateur interne ne peut pas démarrer.',
        BROWSER_SETUP_HINT,
      ),
    );
  }

  const noSandbox = opts.noSandbox ?? String(env.BROWSER_CHROMIUM_NO_SANDBOX || '') === '1';
  const width = Math.min(1920, Math.max(640, Math.floor(opts.width ?? 1280)));
  const height = Math.min(1400, Math.max(480, Math.floor(opts.height ?? 900)));
  const userDataDir = opts.userDataDir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-chromium-'));
  const args = [
    ...SAFE_ARGS,
    `--user-data-dir=${userDataDir}`,
    '--remote-debugging-port=0',
    '--remote-debugging-address=127.0.0.1',
    `--window-size=${width},${height}`,
    ...(opts.headless === false ? [] : ['--headless=new']),
    ...(noSandbox ? ['--no-sandbox'] : []),
    'about:blank',
  ];

  return new Promise<ChromiumProcess>((resolve, reject) => {
    let child: ChildProcess;
    try {
      child = (opts.spawnImpl ?? spawn)(executable, args, {
        stdio: ['ignore', 'ignore', 'pipe'],
        env: { ...process.env, ...env },
        detached: false,
      });
    } catch (err: any) {
      reject(new BrowserUnavailableError(`Lancement de Chromium impossible : ${String(err?.message || err).slice(0, 200)}`, BROWSER_SETUP_HINT));
      return;
    }

    let settled = false;
    let stderrTail = '';
    const cleanupProfile = () => {
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch { /* profil déjà absent */ }
    };
    const startupTimeoutMs = Math.max(2000, opts.startupTimeoutMs ?? 20_000);

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill('SIGKILL'); } catch { /* déjà terminé */ }
      cleanupProfile();
      reject(new BrowserUnavailableError(
        `Chromium n’a pas ouvert son port de pilotage en ${Math.round(startupTimeoutMs / 1000)} s${stderrTail ? ` (${stderrTail.slice(-300)})` : ''}.`,
        BROWSER_SETUP_HINT,
      ));
    }, startupTimeoutMs);
    timer.unref?.();

    const onData = (chunk: Buffer | string) => {
      stderrTail = `${stderrTail}${String(chunk)}`.slice(-4000);
      const match = stderrTail.match(/DevTools listening on (wss?:\/\/\S+)/);
      if (!match || settled) return;
      settled = true;
      clearTimeout(timer);
      child.stderr?.removeListener('data', onData);
      // Une fois lancé, la disparition du process signifie que le navigateur est mort : on nettoie le profil.
      child.once('exit', cleanupProfile);
      resolve({
        wsEndpoint: match[1],
        engine: 'local-chromium',
        executable,
        pid: child.pid,
        close: async () => {
          if (child.exitCode !== null || child.signalCode !== null) { cleanupProfile(); return; }
          await new Promise<void>((done) => {
            const force = setTimeout(() => {
              try { child.kill('SIGKILL'); } catch { /* déjà terminé */ }
              done();
            }, 2500);
            force.unref?.();
            child.once('exit', () => { clearTimeout(force); done(); });
            try { child.kill('SIGTERM'); } catch { clearTimeout(force); done(); }
          });
          cleanupProfile();
        },
      });
    };

    child.stderr?.on('data', onData);
    child.once('error', (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanupProfile();
      reject(new BrowserUnavailableError(`Chromium n’a pas pu démarrer : ${err.message}`, BROWSER_SETUP_HINT));
    });
    child.once('exit', (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanupProfile();
      reject(new BrowserUnavailableError(
        `Chromium s’est arrêté au démarrage (code ${code ?? '?'}${signal ? `, signal ${signal}` : ''}). ${stderrTail.slice(-300)}`,
        BROWSER_SETUP_HINT,
      ));
    });
  });
}

/** Ouvre le navigateur selon la configuration : distant (BROWSER_CDP_URL) ou local. */
export async function launchBrowser(opts: LaunchOptions = {}): Promise<ChromiumProcess> {
  const env = opts.env ?? process.env;
  const remoteRaw = String(env.BROWSER_CDP_URL || '').trim();
  if (remoteRaw) {
    const remote = await resolveRemoteCdpEndpoint(remoteRaw);
    return {
      wsEndpoint: remote.wsEndpoint,
      engine: 'remote-cdp',
      browserVersion: remote.browserVersion,
      close: async () => { /* navigateur distant : jamais tué par le serveur */ },
    };
  }
  return launchLocalChromium({ ...opts, env });
}

export interface BrowserAvailability {
  available: boolean;
  engine: BrowserEngine | null;
  executable?: string;
  reason?: string;
  hint?: string;
}

/** Disponibilité SANS lancer le navigateur (réponse rapide à /api/browser/status). */
export function detectBrowserAvailability(env: NodeJS.ProcessEnv = process.env): BrowserAvailability {
  if (String(env.BROWSER_CDP_URL || '').trim()) {
    return { available: true, engine: 'remote-cdp' };
  }
  const executable = findChromiumExecutable(env);
  if (!executable) {
    return {
      available: false,
      engine: null,
      reason: 'Aucun Chromium/Chrome détecté sur le serveur.',
      hint: BROWSER_SETUP_HINT,
    };
  }
  return { available: true, engine: 'local-chromium', executable };
}

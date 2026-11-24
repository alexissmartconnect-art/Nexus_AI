/**
 * Session de navigation réelle : un onglet Chromium piloté par CDP.
 *
 * Ce que l'agent et l'utilisateur peuvent faire : ouvrir une adresse, observer la page (titre,
 * texte, éléments interactifs numérotés), cliquer, saisir du texte, valider (Entrée), faire défiler,
 * revenir en arrière, gérer des onglets, capturer l'écran. Toutes les actions passent par de vrais
 * événements d'entrée Chromium (souris/clavier), donc les sites JavaScript réagissent normalement.
 *
 * Ce que la session N'EST PAS : elle n'utilise ni les cookies ni les sessions du navigateur de
 * l'utilisateur, ne remplit aucun mot de passe, et refuse les adresses internes (voir policy.ts).
 */
import { CdpConnection, CdpError } from './cdp';
import type { BrowserEngine } from './chromium';
import {
  SNAPSHOT_EXPRESSION,
  SURVEY_FORMS_EXPRESSION,
  callPage,
  checkedStateExpression,
  elementCenterFn,
  enterSubmitExpression,
  extractPageFn,
  fieldContextExpression,
  isExtractionKind,
  type ExtractionKind,
  type ExtractionResult,
  existsFn,
  focusFieldFn,
  pageSnapshotFn,
  pageTextFn,
  radioChoiceExpression,
  scrollFn,
  selectOptionFn,
  setCheckedExpression,
  setTextValueExpression,
  submitAtPointExpression,
  submitTargetExpression,
  type BrowserElement,
  type BrowserSnapshot,
} from './pageScript';
import {
  MAX_PENDING_MS,
  FormDraft,
  describePlan,
  planFill,
  type FillAssignment,
  type FillPlan,
  type FormDescriptor,
  type FormSurvey,
  type PendingSubmit,
  type SubmitTarget,
} from './forms';
import { randomBytes } from 'node:crypto';
import { assertNavigableUrl, createHostPolicy, decideRequest, type HostPolicy } from './policy';
import type { HostLookup } from '../security/ssrf';

export const MAX_ACTIONS_PER_MINUTE = 60;
export const MAX_TABS = 6;

export type BrowserAction =
  | { type: 'click'; ref?: number; x?: number; y?: number }
  | { type: 'type'; ref?: number; text: string; submit?: boolean; clear?: boolean }
  | { type: 'press'; key: string }
  | { type: 'select'; ref: number; value: string }
  | { type: 'scroll'; dy?: number; dx?: number }
  | { type: 'wait'; ms?: number }
  | { type: 'back' }
  | { type: 'forward' }
  | { type: 'reload' }
  | { type: 'tab_new'; url?: string }
  | { type: 'tab_select'; tabId: string }
  | { type: 'tab_close'; tabId: string };

export type ParsedAction = { ok: true; action: BrowserAction } | { ok: false; error: string };

const ACTIONS = new Set(['click', 'type', 'press', 'select', 'scroll', 'wait', 'back', 'forward', 'reload', 'tab_new', 'tab_select', 'tab_close']);
const MAX_TEXT_INPUT = 4000;
const KEY_MAP: Record<string, { key: string; code: string; vk: number; text?: string }> = {
  Enter: { key: 'Enter', code: 'Enter', vk: 13, text: '\r' },
  Tab: { key: 'Tab', code: 'Tab', vk: 9 },
  Escape: { key: 'Escape', code: 'Escape', vk: 27 },
  Backspace: { key: 'Backspace', code: 'Backspace', vk: 8 },
  Delete: { key: 'Delete', code: 'Delete', vk: 46 },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', vk: 38 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', vk: 40 },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', vk: 37 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', vk: 39 },
  PageUp: { key: 'PageUp', code: 'PageUp', vk: 33 },
  PageDown: { key: 'PageDown', code: 'PageDown', vk: 34 },
  Home: { key: 'Home', code: 'Home', vk: 36 },
  End: { key: 'End', code: 'End', vk: 35 },
  Space: { key: ' ', code: 'Space', vk: 32, text: ' ' },
};

const int = (value: unknown, min: number, max: number): number | null => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const n = Math.trunc(value);
  return n >= min && n <= max ? n : null;
};

/** Valide une action demandée par l'interface ou par le modèle. Tout le reste est refusé. */
export function parseBrowserAction(raw: unknown): ParsedAction {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'Action requise.' };
  const input = raw as Record<string, unknown>;
  const type = typeof input.type === 'string' ? input.type.trim() : '';
  if (!ACTIONS.has(type)) return { ok: false, error: `Action inconnue : « ${type.slice(0, 40) || '—'} ».` };

  if (type === 'click') {
    const ref = input.ref === undefined ? null : int(input.ref, 1, 10_000);
    const x = input.x === undefined ? null : int(input.x, 0, 5000);
    const y = input.y === undefined ? null : int(input.y, 0, 5000);
    if (ref === null && (x === null || y === null)) return { ok: false, error: 'Clic : une référence d’élément ou des coordonnées (x, y) sont requises.' };
    return { ok: true, action: { type: 'click', ...(ref !== null ? { ref } : {}), ...(x !== null && y !== null ? { x, y } : {}) } };
  }
  if (type === 'type') {
    if (typeof input.text !== 'string' || !input.text) return { ok: false, error: 'Saisie : le texte est requis.' };
    if (input.text.length > MAX_TEXT_INPUT) return { ok: false, error: `Saisie : ${MAX_TEXT_INPUT} caractères maximum.` };
    const ref = input.ref === undefined ? undefined : int(input.ref, 1, 10_000) ?? undefined;
    return { ok: true, action: { type: 'type', text: input.text, ...(ref ? { ref } : {}), submit: input.submit === true, clear: input.clear !== false } };
  }
  if (type === 'press') {
    const key = typeof input.key === 'string' ? input.key.trim() : '';
    if (!KEY_MAP[key] && !/^[A-Za-z0-9]$/.test(key)) return { ok: false, error: `Touche non prise en charge : « ${key.slice(0, 20)} ».` };
    return { ok: true, action: { type: 'press', key } };
  }
  if (type === 'select') {
    const ref = int(input.ref, 1, 10_000);
    if (ref === null) return { ok: false, error: 'Sélection : référence d’élément requise.' };
    if (typeof input.value !== 'string') return { ok: false, error: 'Sélection : valeur requise.' };
    return { ok: true, action: { type: 'select', ref, value: input.value.slice(0, 300) } };
  }
  if (type === 'scroll') {
    const dy = input.dy === undefined ? 600 : int(input.dy, -20_000, 20_000);
    const dx = input.dx === undefined ? 0 : int(input.dx, -20_000, 20_000);
    if (dy === null || dx === null) return { ok: false, error: 'Défilement : valeurs hors limites.' };
    return { ok: true, action: { type: 'scroll', dy, dx } };
  }
  if (type === 'wait') {
    const ms = input.ms === undefined ? 1000 : int(input.ms, 0, 10_000);
    if (ms === null) return { ok: false, error: 'Attente : durée entre 0 et 10 000 ms.' };
    return { ok: true, action: { type: 'wait', ms } };
  }
  if (type === 'tab_new') {
    const url = typeof input.url === 'string' && input.url.trim() ? input.url.trim().slice(0, 2048) : undefined;
    return { ok: true, action: { type: 'tab_new', ...(url ? { url } : {}) } };
  }
  if (type === 'tab_select' || type === 'tab_close') {
    const tabId = typeof input.tabId === 'string' ? input.tabId.trim() : '';
    if (!tabId || tabId.length > 200) return { ok: false, error: 'Onglet : identifiant requis.' };
    return { ok: true, action: { type, tabId } };
  }
  return { ok: true, action: { type: type as 'back' } };
}

export interface BrowserTab {
  id: string;
  url: string;
  title: string;
  active: boolean;
}

export interface BrowserSessionInfo {
  sessionId: string;
  engine: BrowserEngine;
  createdAt: number;
  lastUsedAt: number;
  actions: number;
}

export interface BrowserState extends BrowserSessionInfo {
  url: string;
  title: string;
  snapshot: BrowserSnapshot;
  tabs: BrowserTab[];
  screenshot?: string;
  screenshotError?: string;
  interrupted?: string[];
  /** Derniers envois de formulaire et leur décision (journal d'audit, 20 maximum). */
  submits?: SubmitRecord[];
}

/** Trace d'une demande d'envoi : confirmée, annulée ou expirée. Aucune valeur de champ. */
export interface SubmitRecord {
  at: number;
  label: string;
  decision: 'confirme' | 'annule' | 'expire';
  formIndex?: number;
  formAction?: string;
  ok?: boolean;
  summary?: string;
}

export interface ActOutcome {
  summary: string;
  state: BrowserState;
}

/** Options internes : `allowSubmit` court-circuite la confirmation (missions et outils d'agent). */
export interface ActOptions {
  allowSubmit?: boolean;
}

/** Vue client d'une confirmation en attente : jamais le contenu exact rejoué côté serveur. */
export interface PendingSubmitView {
  id: string;
  createdAt: number;
  expiresAt: number;
  targetLabel: string;
  formIndex?: number;
  formAction?: string;
  fields: Array<{ label: string; value: string }>;
  warning: string;
  risky: boolean;
}

/** Levée quand une action enverrait un formulaire : l'utilisateur doit confirmer explicitement. */
export class SubmitConfirmationRequired extends Error {
  readonly pending: PendingSubmit;
  constructor(pending: PendingSubmit) {
    super(`Confirmation requise avant « ${pending.targetLabel} » : aucune donnée n’a été envoyée.`);
    this.name = 'SubmitConfirmationRequired';
    this.pending = pending;
  }
}

export interface FillOutcome {
  plan: FillPlan;
  summary: string;
  applied: number;
  failures: string[];
  survey: FormSurvey;
  draft: Array<{ label: string; value: string }>;
}

export interface SessionOptions {
  id: string;
  uid: string;
  wsEndpoint: string;
  engine: BrowserEngine;
  executable?: string;
  lookup?: HostLookup;
  hostPolicy?: HostPolicy;
  viewport?: { width: number; height: number };
  now?: () => number;
}

const sleep = (ms: number) => new Promise<void>((resolve) => { const t = setTimeout(resolve, ms); t.unref?.(); });

export class BrowserSession {
  readonly id: string;
  readonly uid: string;
  readonly engine: BrowserEngine;
  readonly executable?: string;
  readonly createdAt: number;
  private lastUsed: number;
  private actionCount = 0;
  private actionWindow: number[] = [];
  private readonly conn: CdpConnection;
  /** File d’attente sérialisée pour protéger les actions concurrentes (mutex). */
  private actionQueue: Promise<ActOutcome | void> = Promise.resolve();
  private targetId = '';
  private pageSessionId = '';
  private readonly policy: HostPolicy;
  private readonly lookup?: HostLookup;
  private readonly now: () => number;
  private viewport: { width: number; height: number };
  private readonly interrupted: string[] = [];
  private guardInstalled = false;
  private actionLog: Array<{ at: number; summary: string }> = [];
  private readonly draft = new FormDraft({ now: () => this.now() });
  private pending: PendingSubmit | null = null;
  private readonly submits: SubmitRecord[] = [];
  private closed = false;

  private constructor(opts: SessionOptions, conn: CdpConnection) {
    this.id = opts.id;
    this.uid = opts.uid;
    this.engine = opts.engine;
    this.executable = opts.executable;
    this.conn = conn;
    this.lookup = opts.lookup;
    this.policy = opts.hostPolicy ?? createHostPolicy({ lookup: opts.lookup });
    this.now = opts.now ?? Date.now;
    this.createdAt = this.now();
    this.lastUsed = this.createdAt;
    this.viewport = { width: opts.viewport?.width ?? 1280, height: opts.viewport?.height ?? 900 };
  }

  static async open(opts: SessionOptions): Promise<BrowserSession> {
    const conn = await CdpConnection.connect(opts.wsEndpoint);
    const session = new BrowserSession(opts, conn);
    try {
      await session.init();
    } catch (err) {
      conn.close();
      throw err;
    }
    return session;
  }

  info(): BrowserSessionInfo {
    return { sessionId: this.id, engine: this.engine, createdAt: this.createdAt, lastUsedAt: this.lastUsed, actions: this.actionCount };
  }

  get isClosed(): boolean {
    return this.closed || this.conn.closed;
  }

  recentActions(): Array<{ at: number; summary: string }> {
    return this.actionLog.slice(-20);
  }

  private async init(): Promise<void> {
    const targets = await this.conn.send<{ targetInfos: Array<{ targetId: string; type: string; url: string; title: string }> }>('Target.getTargets');
    const page = targets.targetInfos.find((t) => t.type === 'page');
    if (page) {
      await this.attach(page.targetId);
    } else {
      const created = await this.conn.send<{ targetId: string }>('Target.createTarget', { url: 'about:blank' });
      await this.attach(created.targetId);
    }

    const sid = this.pageSessionId;
    await this.conn.send('Page.enable', {}, sid);
    await this.conn.send('Runtime.enable', {}, sid);
    await this.conn.send('Network.enable', { maxTotalBufferSize: 4_000_000, maxResourceBufferSize: 1_000_000 }, sid);
    await this.conn.send('Emulation.setDeviceMetricsOverride', {
      width: this.viewport.width,
      height: this.viewport.height,
      deviceScaleFactor: 1,
      mobile: false,
      screenWidth: this.viewport.width,
      screenHeight: this.viewport.height,
    }, sid);
    await this.conn.send('Browser.setDownloadBehavior', { behavior: 'deny' }).catch(() => undefined);
    await this.enableRequestGuard();

    this.conn.on('Page.javascriptDialogOpening', (params, sessionId) => {
      if (sessionId && sessionId !== this.pageSessionId) return;
      const kind = String(params.type || 'alert');
      // Une alerte ne bloque pas la page ; une confirmation/prompt est refusée (aucune action validée à l'aveugle).
      const accept = kind === 'alert' || kind === 'beforeunload';
      this.conn.send('Page.handleJavaScriptDialog', { accept }, sessionId).catch(() => undefined);
      this.note(`Dialogue « ${kind} » ${accept ? 'accepté' : 'refusé'} : ${String(params.message || '').slice(0, 160)}`);
    });
    this.conn.on('Page.frameNavigated', (params, sessionId) => {
      if (sessionId && sessionId !== this.pageSessionId) return;
      const frame = params.frame as { parentId?: string; url?: string } | undefined;
      if (frame && !frame.parentId && typeof frame.url === 'string' && frame.url.startsWith('http')) this.touch();
    });
    this.conn.onClose((reason) => { this.closed = true; this.note(`Navigateur déconnecté : ${reason}`); });
  }

  private async attach(targetId: string): Promise<void> {
    const attached = await this.conn.send<{ sessionId: string }>('Target.attachToTarget', { targetId, flatten: true });
    this.targetId = targetId;
    this.pageSessionId = attached.sessionId;
  }

  /** Interception réseau : chaque requête est validée (hôtes internes, DNS non public). */
  private async enableRequestGuard(): Promise<void> {
    if (!this.guardInstalled) {
      this.guardInstalled = true;
      this.installRequestHandler();
    }
    await this.conn.send('Fetch.enable', {
      patterns: [{ urlPattern: '*', requestStage: 'Request' }],
      handleAuthRequests: false,
    }, this.pageSessionId);
  }

  /** Un seul écouteur pour toute la connexion : il traite les requêtes de tous les onglets. */
  private installRequestHandler(): void {
    this.conn.on('Fetch.requestPaused', (params, sessionId) => {
      const requestId = String(params.requestId || '');
      const request = (params.request || {}) as { url?: unknown };
      const url = typeof request.url === 'string' ? request.url : '';
      if (!requestId || !url) return;
      void (async () => {
        let allow = false;
        let reason = '';
        try {
          const verdict = await Promise.race([
            decideRequest(url, this.policy),
            sleep(5000).then(() => ({ allow: false, reason: 'vérification réseau trop longue' })),
          ]);
          allow = verdict.allow;
          reason = verdict.reason ?? '';
        } catch {
          allow = false;
          reason = 'vérification réseau impossible';
        }
        try {
          if (allow) await this.conn.send('Fetch.continueRequest', { requestId }, sessionId);
          else {
            this.note(`Requête bloquée (${reason}) : ${url.slice(0, 160)}`);
            await this.conn.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }, sessionId);
          }
        } catch { /* requête déjà traitée ou session fermée */ }
      })();
    });
  }

  private touch(): void {
    this.lastUsed = this.now();
  }

  /** Journal borné des blocages et dialogues : jamais de croissance illimitée. */
  private note(message: string): void {
    this.interrupted.push(message);
    if (this.interrupted.length > 40) this.interrupted.splice(0, this.interrupted.length - 40);
  }

  private rateLimitOk(): boolean {
    const now = this.now();
    this.actionWindow = this.actionWindow.filter((t) => now - t < 60_000);
    if (this.actionWindow.length >= MAX_ACTIONS_PER_MINUTE) return false;
    this.actionWindow.push(now);
    return true;
  }

  private log(summary: string): void {
    this.actionLog.push({ at: this.now(), summary: summary.slice(0, 300) });
    if (this.actionLog.length > 60) this.actionLog = this.actionLog.slice(-40);
  }

  private async evaluate(expression: string, timeoutMs = 15_000): Promise<unknown> {
    if (this.isClosed) throw new Error('La session du navigateur est fermée.');
    const res = await this.conn.send<{
      result?: { value?: unknown; description?: string };
      exceptionDetails?: { text?: string; exception?: { description?: string } };
    }>('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
      timeout: timeoutMs,
    }, this.pageSessionId, timeoutMs + 2000);
    if (res.exceptionDetails) {
      const detail = res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'erreur de script';
      throw new Error(`La page a renvoyé une erreur : ${String(detail).slice(0, 200)}`);
    }
    return res.result?.value;
  }

  private async waitForReady(timeoutMs = 12_000): Promise<void> {
    const deadline = this.now() + Math.max(1000, timeoutMs);
    let stable = 0;
    while (this.now() < deadline) {
      if (this.isClosed) throw new Error('La session du navigateur est fermée.');
      try {
        const raw = await this.evaluate(`JSON.stringify({ r: document.readyState, u: location.href })`, 4000);
        const parsed = typeof raw === 'string' ? JSON.parse(raw) as { r?: string; u?: string } : {};
        if (parsed.r === 'complete') {
          stable += 1;
          if (stable >= 2) { await sleep(250); return; }
        } else {
          stable = 0;
        }
      } catch {
        stable = 0;
      }
      await sleep(180);
    }
  }

  async navigate(rawUrl: string, opts: { waitMs?: number } = {}): Promise<BrowserSnapshot> {
    if (this.isClosed) throw new Error('La session du navigateur est fermée.');
    if (!this.rateLimitOk()) throw new Error('Trop d’actions en une minute : patientez quelques secondes.');
    const target = await assertNavigableUrl(rawUrl, this.lookup);
    const res = await this.conn.send<{ errorText?: string }>('Page.navigate', { url: target.url, transitionType: 'typed' }, this.pageSessionId, 30_000);
    if (res?.errorText) throw new Error(`Navigation refusée par le navigateur : ${res.errorText}`);
    await this.waitForReady(opts.waitMs ?? 12_000);
    this.touch();
    this.log(`Ouverture de ${target.url}`);
    return this.snapshot();
  }

  async snapshot(): Promise<BrowserSnapshot> {
    const raw = await this.evaluate(SNAPSHOT_EXPRESSION, 20_000);
    if (typeof raw !== 'string') throw new Error('Instantané de page illisible.');
    let parsed: BrowserSnapshot & { error?: string };
    try {
      parsed = JSON.parse(raw) as BrowserSnapshot & { error?: string };
    } catch {
      throw new Error('Instantané de page illisible.');
    }
    if (parsed.error) throw new Error(`Instantané impossible : ${parsed.error}`);
    this.touch();
    return {
      url: String(parsed.url || ''),
      title: String(parsed.title || ''),
      text: String(parsed.text || ''),
      elements: Array.isArray(parsed.elements) ? parsed.elements.slice(0, 120) : [],
      scroll: { y: Number(parsed.scroll?.y) || 0, maxY: Number(parsed.scroll?.maxY) || 0 },
      viewport: { width: Number(parsed.viewport?.width) || this.viewport.width, height: Number(parsed.viewport?.height) || this.viewport.height },
      capturedAt: String(parsed.capturedAt || new Date().toISOString()),
    };
  }

  /** Texte complet (plafonné) pour les tâches de lecture. */
  async text(limit = 8000): Promise<string> {
    const raw = await this.evaluate(callPage(pageTextFn, limit), 15_000);
    return typeof raw === 'string' ? raw : '';
  }

  /** Extraction structurée : liens, tableaux, formulaires, titres ou texte. */
  async extract(kind: ExtractionKind, limit = 50): Promise<ExtractionResult> {
    if (!isExtractionKind(kind)) throw new Error(`Extraction inconnue : « ${String(kind).slice(0, 20)} ».`);
    const raw = await this.evaluate(callPage(extractPageFn, kind, limit), 20_000);
    if (typeof raw !== 'string') throw new Error('Extraction illisible.');
    let parsed: ExtractionResult & { error?: string };
    try {
      parsed = JSON.parse(raw) as ExtractionResult & { error?: string };
    } catch {
      throw new Error('Extraction illisible.');
    }
    if (parsed.error) throw new Error(`Extraction impossible : ${parsed.error}`);
    this.touch();
    this.log(`Extraction ${kind}`);
    return {
      url: String(parsed.url || ''),
      title: String(parsed.title || ''),
      kind,
      capturedAt: String(parsed.capturedAt || new Date().toISOString()),
      ...(parsed.text !== undefined ? { text: String(parsed.text) } : {}),
      ...(Array.isArray(parsed.links) ? { links: parsed.links.slice(0, 200) } : {}),
      ...(Array.isArray(parsed.tables) ? { tables: parsed.tables.slice(0, 10) } : {}),
      ...(Array.isArray(parsed.forms) ? { forms: parsed.forms.slice(0, 10) } : {}),
      ...(Array.isArray(parsed.headings) ? { headings: parsed.headings.slice(0, 200) } : {}),
      ...(parsed.truncated ? { truncated: true } : {}),
    };
  }

  // ---------------------------------------------------------------------------------------
  // Formulaires : observation, remplissage assisté et confirmation d'envoi.
  // ---------------------------------------------------------------------------------------

  /** Décrit les formulaires visibles : champs, libellés, options, contrôles d'envoi. */
  async surveyForms(): Promise<FormSurvey> {
    if (this.isClosed) throw new Error('La session du navigateur est fermée.');
    const raw = await this.evaluate(SURVEY_FORMS_EXPRESSION, 20_000);
    if (typeof raw !== 'string') throw new Error('Formulaire de page illisible.');
    let parsed: FormSurvey & { error?: string };
    try {
      parsed = JSON.parse(raw) as FormSurvey & { error?: string };
    } catch {
      throw new Error('Formulaire de page illisible.');
    }
    if (parsed.error) throw new Error(`Observation des formulaires impossible : ${parsed.error}`);
    const forms: FormDescriptor[] = (Array.isArray(parsed.forms) ? parsed.forms : []).slice(0, 10).map((form) => ({
      index: Number(form.index) || 0,
      ...(form.name ? { name: String(form.name) } : {}),
      ...(form.action ? { action: String(form.action) } : {}),
      method: String(form.method || 'GET'),
      ...(form.orphan ? { orphan: true } : {}),
      fields: (Array.isArray(form.fields) ? form.fields : []).slice(0, 80),
      submit: (Array.isArray(form.submit) ? form.submit : []).slice(0, 12),
      hasFileInput: form.hasFileInput === true,
    }));
    this.touch();
    return {
      url: String(parsed.url || ''),
      title: String(parsed.title || ''),
      forms,
      capturedAt: String(parsed.capturedAt || new Date().toISOString()),
    };
  }

  /** Brouillon courant (valeurs tronquées), partagé entre les étapes d'un même formulaire. */
  draftEntries(): Array<{ label: string; value: string }> {
    return this.draft.list().map((entry) => ({ label: entry.label, value: entry.value }));
  }

  clearDraft(): void {
    this.draft.clear();
  }

  /**
   * Remplit les champs correspondant aux valeurs fournies. Remplir n'envoie RIEN : la soumission
   * passe par `act` (donc par une confirmation). `dryRun` renvoie seulement le plan.
   */
  async fillForm(rawValues: Record<string, unknown>, opts: { formIndex?: number; dryRun?: boolean } = {}): Promise<FillOutcome> {
    if (this.isClosed) throw new Error('La session du navigateur est fermée.');
    const values: Record<string, string> = {};
    for (const [key, value] of Object.entries(rawValues || {})) {
      if (typeof value === 'string') values[key] = value;
      else if (typeof value === 'number' || typeof value === 'boolean') values[key] = String(value);
    }
    const survey = await this.surveyForms();
    if (opts.formIndex !== undefined && !survey.forms.some((form) => form.index === opts.formIndex)) {
      throw new Error(`Formulaire ${opts.formIndex} introuvable : rafraîchissez l’observation de la page.`);
    }
    const plan = planFill(survey, { ...this.draft.values(), ...values }, opts.formIndex === undefined ? {} : { formIndex: opts.formIndex });
    const base = { plan, summary: describePlan(plan), survey };
    if (opts.dryRun) return { ...base, applied: 0, failures: [], draft: this.draftEntries() };
    if (plan.assignments.length === 0) return { ...base, applied: 0, failures: [], draft: this.draftEntries() };
    if (!this.rateLimitOk()) throw new Error('Trop d’actions en une minute : patientez quelques secondes.');

    const failures: string[] = [];
    let applied = 0;
    for (const assignment of plan.assignments) {
      const label = assignment.field.label || assignment.field.name || `champ ${assignment.field.ref}`;
      try {
        const note = await this.applyAssignment(assignment);
        if (note === 'sensitive') {
          plan.skipped.push({ label, reason: 'Champ protégé (mot de passe, paiement ou fichier) : jamais rempli automatiquement.' });
          continue;
        }
        this.draft.set(
          assignment.field.name || assignment.field.id || label,
          label,
          assignment.action === 'select' || assignment.action === 'check' ? assignment.applied : assignment.value,
        );
        applied += 1;
      } catch (err) {
        failures.push(`${label} : ${err instanceof Error ? err.message : String(err)}`.slice(0, 160));
      }
    }

    const summary = `${applied} champ(s) rempli(s)${failures.length ? `, ${failures.length} échec(s)` : ''}. ${describePlan(plan)}`
      .slice(0, 500);
    this.actionCount += 1;
    this.log(`Remplissage assisté : ${applied} champ(s)`);
    this.touch();
    return { plan, summary, applied, failures, survey, draft: this.draftEntries() };
  }

  /** Applique une affectation du plan ; 'sensitive' si la page révèle un champ protégé. */
  private async applyAssignment(assignment: FillAssignment): Promise<string> {
    const guardRaw = await this.evaluate(fieldContextExpression(assignment.field.ref), 8000);
    if (typeof guardRaw === 'string' && guardRaw) {
      try {
        const guard = JSON.parse(guardRaw) as { found?: boolean; sensitive?: string };
        if (guard.found === false) throw new Error('champ absent de la page');
        if (guard.sensitive) return 'sensitive';
      } catch (err) {
        if (err instanceof Error && /champ absent/.test(err.message)) throw err;
      }
    }

    if (assignment.action === 'type') {
      const out = await this.evaluate(setTextValueExpression(assignment.field.ref, assignment.applied), 8000);
      if (out === 'missing') throw new Error('champ absent de la page');
      if (out === 'not-editable') throw new Error('champ non modifiable');
      return 'typed';
    }
    if (assignment.action === 'select') {
      const out = await this.evaluate(callPage(selectOptionFn, assignment.field.ref, assignment.applied), 8000);
      if (out === 'missing') throw new Error('liste absente de la page');
      if (out === 'not-found') throw new Error(`option « ${assignment.applied.slice(0, 40)} » absente`);
      return 'selected';
    }
    if (assignment.action === 'check') {
      const desired = assignment.applied === 'true';
      const raw = await this.evaluate(setCheckedExpression(assignment.field.ref, desired), 8000);
      if (raw === 'missing') throw new Error('case absente ou invisible');
      if (raw === 'not-checkable') throw new Error('élément non cochable');
      if (raw === 'unchanged') return 'unchanged';
      await this.clickPoint(raw);
      const state = await this.evaluate(checkedStateExpression(assignment.field.ref), 6000);
      if (String(state) !== String(desired)) throw new Error('la case n’a pas changé d’état');
      return 'checked';
    }
    // Bouton radio : la valeur est le libellé de l'option à cocher.
    const raw = await this.evaluate(radioChoiceExpression(assignment.field.ref, assignment.applied), 8000);
    if (raw === 'missing') throw new Error('groupe de boutons absent de la page');
    if (raw === 'not-found') throw new Error(`option « ${assignment.applied.slice(0, 40)} » introuvable`);
    if (raw === 'not-visible') throw new Error('option non visible');
    await this.clickPoint(raw);
    await sleep(80);
    return 'radio';
  }

  /** Clique au centre renvoyé par une expression de page (JSON {x,y}). */
  private async clickPoint(raw: unknown): Promise<void> {
    if (typeof raw !== 'string' || !raw) throw new Error('position introuvable');
    let point: { x: number; y: number };
    try {
      point = JSON.parse(raw) as { x: number; y: number };
    } catch {
      throw new Error('position illisible');
    }
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new Error('position invalide');
    await this.clickAt(point.x, point.y);
  }

  /** Journal d'audit des envois (le plus récent en dernier), borné et sans valeur de champ. */
  recentSubmits(): SubmitRecord[] {
    return this.submits.map((record) => ({ ...record }));
  }

  private recordSubmit(pending: PendingSubmit, decision: SubmitRecord['decision'], extra: { ok?: boolean; summary?: string } = {}): void {
    this.submits.push({
      at: this.now(),
      label: pending.targetLabel.slice(0, 120),
      decision,
      ...(pending.formIndex === undefined ? {} : { formIndex: pending.formIndex }),
      ...(pending.formAction ? { formAction: String(pending.formAction).slice(0, 300) } : {}),
      ...(extra.ok === undefined ? {} : { ok: extra.ok }),
      ...(extra.summary ? { summary: extra.summary } : {}),
    });
    if (this.submits.length > 20) this.submits.splice(0, this.submits.length - 20);
  }

  /** Confirmation en attente (ou null) : l'utilisateur approuve ou annule côté interface. */
  pendingSubmit(): PendingSubmitView | null {
    const pending = this.pending;
    if (!pending) return null;
    if (this.now() > pending.expiresAt) {
      this.pending = null;
      this.recordSubmit(pending, 'expire');
      return null;
    }
    return {
      id: pending.id,
      createdAt: pending.createdAt,
      expiresAt: pending.expiresAt,
      targetLabel: pending.targetLabel,
      ...(pending.formIndex === undefined ? {} : { formIndex: pending.formIndex }),
      ...(pending.formAction ? { formAction: pending.formAction } : {}),
      fields: pending.fields.map((field) => ({ label: field.label, value: field.value })),
      warning: pending.warning || '',
      risky: pending.risky === true,
    };
  }

  /** Abandonne une confirmation en attente ; renvoie true si quelque chose a été annulé. */
  cancelSubmit(id?: string): boolean {
    const pending = this.pending;
    if (!pending) return false;
    if (id && pending.id !== String(id)) throw new Error('Confirmation inconnue : relancez l’action.');
    this.pending = null;
    this.recordSubmit(pending, 'annule');
    this.note('Envoi annulé par l’utilisateur : aucune donnée n’a été envoyée.');
    return true;
  }

  /** L'utilisateur approuve : l'action exacte est rejouée une seule fois. */
  async confirmSubmit(id: string): Promise<ActOutcome> {
    const pending = this.pending;
    if (!pending) throw new Error('Aucune action en attente de confirmation.');
    if (pending.id !== String(id || '')) throw new Error('Confirmation inconnue : relancez l’action.');
    if (this.now() > pending.expiresAt) {
      this.pending = null;
      throw new Error('Confirmation expirée : relancez l’action.');
    }
    if (this.isClosed) throw new Error('La session du navigateur est fermée.');
    this.pending = null;
    this.log(`Envoi confirmé : ${pending.targetLabel}`);
    try {
      const outcome = await this.act(pending.action, { allowSubmit: true });
      const summary = `Confirmé : ${outcome.summary}`.slice(0, 300);
      this.recordSubmit(pending, 'confirme', { ok: true, summary });
      // Après une action engageante, les valeurs envoyées ne restent pas en mémoire.
      if (pending.risky) this.draft.clear();
      return { ...outcome, summary };
    } catch (err) {
      this.recordSubmit(pending, 'confirme', { ok: false, summary: describeBrowserError(err).slice(0, 200) });
      throw err;
    }
  }

  /** L'action demandée enverrait-elle un formulaire ? (aucune action exécutée) */
  private async inspectSubmit(action: BrowserAction): Promise<SubmitTarget | null> {
    let expression: string | null = null;
    if (action.type === 'click') {
      if (action.ref) expression = submitTargetExpression(action.ref);
      else if (typeof action.x === 'number' && typeof action.y === 'number') expression = submitAtPointExpression(action.x, action.y);
    } else if (action.type === 'press' && action.key === 'Enter') {
      expression = enterSubmitExpression(0);
    } else if (action.type === 'type' && action.submit) {
      expression = enterSubmitExpression(action.ref ?? 0);
    }
    if (!expression) return null;
    const raw = await this.evaluate(expression, 8000);
    if (typeof raw !== 'string' || !raw) return null;
    try {
      const parsed = JSON.parse(raw) as SubmitTarget;
      return parsed && parsed.submit === true ? parsed : null;
    } catch {
      return null;
    }
  }

  /** Construit (et mémorise) la confirmation à afficher avant un envoi. */
  private pendingFor(action: BrowserAction, target: SubmitTarget): PendingSubmit {
    const created = this.now();
    const warning = target.risky
      ? 'Ce bouton annonce une action engageante (envoi, paiement ou engagement) : vérifiez les champs.'
      : target.step
        ? 'Étape intermédiaire : la page peut passer à l’étape suivante du formulaire.'
        : 'Cette action envoie le formulaire et transmet les champs à distance.';
    const pending: PendingSubmit = {
      id: `pf_${randomBytes(6).toString('hex')}`,
      createdAt: created,
      expiresAt: created + MAX_PENDING_MS,
      action: action as unknown as Record<string, unknown>,
      targetLabel: String(target.label || 'envoi du formulaire').slice(0, 120),
      risky: target.risky === true,
      ...(typeof target.formIndex === 'number' && target.formIndex >= 0 ? { formIndex: target.formIndex } : {}),
      ...(target.formAction ? { formAction: String(target.formAction).slice(0, 300) } : {}),
      fields: this.draft.list().slice(-12).map((entry) => ({ label: entry.label, value: entry.value })),
      warning,
    };
    this.pending = pending;
    this.note(`Confirmation demandée : ${pending.targetLabel}`);
    return pending;
  }

  async screenshot(format: 'jpeg' | 'png' = 'jpeg', quality = 70): Promise<{ dataUrl: string; width: number; height: number }> {
    if (this.isClosed) throw new Error('La session du navigateur est fermée.');
    const res = await this.conn.send<{ data?: string }>('Page.captureScreenshot', {
      format,
      ...(format === 'jpeg' ? { quality: Math.min(95, Math.max(30, Math.trunc(quality))) } : {}),
      fromSurface: true,
      captureBeyondViewport: false,
    }, this.pageSessionId, 25_000);
    if (!res?.data) throw new Error('Capture d’écran indisponible.');
    this.touch();
    return {
      dataUrl: `data:image/${format === 'jpeg' ? 'jpeg' : 'png'};base64,${res.data}`,
      width: this.viewport.width,
      height: this.viewport.height,
    };
  }

  async tabs(): Promise<BrowserTab[]> {
    const res = await this.conn.send<{ targetInfos: Array<{ targetId: string; type: string; url: string; title: string }> }>('Target.getTargets');
    return res.targetInfos
      .filter((t) => t.type === 'page')
      .slice(0, MAX_TABS + 4)
      .map((t) => ({ id: t.targetId, url: t.url, title: t.title, active: t.targetId === this.targetId }));
  }

  async state(opts: { screenshot?: boolean; format?: 'jpeg' | 'png'; quality?: number } = {}): Promise<BrowserState> {
    const snapshot = await this.snapshot();
    const tabs = await this.tabs().catch(() => [] as BrowserTab[]);
    let screenshot: string | undefined;
    let screenshotError: string | undefined;
    if (opts.screenshot !== false) {
      try {
        screenshot = (await this.screenshot(opts.format ?? 'jpeg', opts.quality ?? 72)).dataUrl;
      } catch (err: any) {
        screenshotError = String(err?.message || err).slice(0, 200);
      }
    }
    const interrupted = this.interrupted.splice(0, 10);
    return {
      ...this.info(),
      url: snapshot.url,
      title: snapshot.title,
      snapshot,
      tabs,
      screenshot,
      screenshotError,
      interrupted,
      submits: this.recentSubmits(),
    };
  }

  private async pointFor(ref: number): Promise<{ x: number; y: number }> {
    const raw = await this.evaluate(callPage(elementCenterFn, ref), 8000);
    if (typeof raw !== 'string' || !raw) throw new Error(`Élément ${ref} introuvable : rafraîchissez l’observation de la page.`);
    const point = JSON.parse(raw) as { x: number; y: number };
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new Error(`Élément ${ref} sans position cliquable.`);
    return point;
  }

  private async clickAt(x: number, y: number): Promise<void> {
    const sid = this.pageSessionId;
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
      await this.conn.send('Input.dispatchMouseEvent', {
        type,
        x,
        y,
        button: type === 'mouseMoved' ? 'none' : 'left',
        buttons: type === 'mouseReleased' ? 0 : 1,
        clickCount: type === 'mouseMoved' ? 0 : 1,
      }, sid);
      if (type === 'mouseMoved') await sleep(20);
    }
  }

  private async pressKey(key: string): Promise<void> {
    const known = KEY_MAP[key];
    const def = known ?? { key, code: `Key${key.toUpperCase()}`, vk: key.toUpperCase().charCodeAt(0), text: key };
    const base = { key: def.key, code: def.code, windowsVirtualKeyCode: def.vk, nativeVirtualKeyCode: def.vk };
    const downType = def.text ? 'keyDown' : 'rawKeyDown';
    await this.conn.send('Input.dispatchKeyEvent', { type: downType, ...base, ...(def.text ? { text: def.text } : {}) }, this.pageSessionId);
    await this.conn.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base }, this.pageSessionId);
  }

  private async historyStep(direction: -1 | 1): Promise<void> {
    const hist = await this.conn.send<{ currentIndex: number; entries: Array<{ id: number }> }>('Page.getNavigationHistory', {}, this.pageSessionId);
    const index = hist.currentIndex + direction;
    if (index < 0 || index >= hist.entries.length) return;
    await this.conn.send('Page.navigateToHistoryEntry', { entryId: hist.entries[index].id }, this.pageSessionId);
    await this.waitForReady(8000);
  }

  async act(rawAction: unknown, opts: ActOptions = {}): Promise<ActOutcome> {
    // SÉRIALISATION : chaque action attend la fin de la précédente → protection contre les appels concurrents.
    const queued = this.enqueueAction(rawAction, opts);
    return await queued;
  }

  /** Enfile l’action dans la file sérialisée. */
  private async enqueueAction(rawAction: unknown, opts: ActOptions): Promise<ActOutcome> {
    // On attend que l'action précédente soit terminée avant de démarrer.
    // Les erreurs précédentes sont ignorées ici : elles ont été retournées à leur appelant.
    try {
      await this.actionQueue;
    } catch {
      // Erreur d'une action précédente déjà gérée par son propre appelant
    }

    const work = async (): Promise<ActOutcome> => {
      if (this.isClosed) throw new Error('La session du navigateur est fermée.');
      const parsed = parseBrowserAction(rawAction);
      if (parsed.ok === false) throw new Error(parsed.error);
      const action = parsed.action;
      // Garde d'envoi : clic sur un contrôle d'envoi, Entrée dans un formulaire… → confirmation.
      if (!opts.allowSubmit) {
        const target = await this.inspectSubmit(action);
        if (target) throw new SubmitConfirmationRequired(this.pendingFor(action, target));
      }
      if (!this.rateLimitOk()) throw new Error('Trop d’actions en une minute : patientez quelques secondes.');
      this.actionCount += 1;
      const summary = await this.performAction(action, 0);

      await sleep(220);
      this.log(summary);
      this.touch();
      return { summary, state: await this.state() };
    };

    const result: Promise<ActOutcome> = work();
    this.actionQueue = result;
    return result;
  }

  /**
   * Exécute l'action en tolérant une navigation survenue pendant celle-ci : le contexte
   * d'exécution de la page est alors détruit, on attend la nouvelle page et on rejoue UNE fois.
   */
  private async performAction(action: BrowserAction, attempt: number): Promise<string> {
    try {
      return await this.dispatchAction(action);
    } catch (err) {
      if (attempt === 0 && isTransientBrowserError(err)) {
        this.note('Page rechargée pendant l’action : nouvelle tentative unique.');
        await this.waitForReady(8000).catch(() => undefined);
        return this.dispatchAction(action);
      }
      throw err;
    }
  }

  /** Répartit l'action vers l'implémentation réelle et renvoie son résumé. */
  private async dispatchAction(action: BrowserAction): Promise<string> {
    let summary = '';

    switch (action.type) {
      case 'click': {
        if (action.ref) {
          let point: { x: number; y: number } | null = null;
          try {
            point = await this.pointFor(action.ref);
          } catch (err) {
            // Une navigation en cours n'est pas un élément sans géométrie : on laisse remonter.
            if (isTransientBrowserError(err)) throw err;
            point = null;
          }
          if (point) {
            await this.clickAt(point.x, point.y);
            summary = `Clic sur l’élément ${action.ref}.`;
          } else {
            // Repli : clic DOM direct si la géométrie est indisponible.
            const result = await this.evaluate(
              `(() => { const el = document.querySelector('[data-nexus-ref="${Math.trunc(action.ref!)}"]'); if (!el) return ''; el.click(); return 'ok'; })()`,
              8000,
            );
            if (result !== 'ok') throw new Error(`Élément ${action.ref} introuvable : rafraîchissez l’observation de la page.`);
            summary = `Clic sur l’élément ${action.ref} (DOM).`;
          }
        } else {
          await this.clickAt(action.x ?? 0, action.y ?? 0);
          summary = `Clic aux coordonnées ${action.x},${action.y}.`;
        }
        break;
      }
      case 'type': {
        if (action.ref) {
          const focused = await this.evaluate(callPage(focusFieldFn, action.ref, action.clear !== false), 8000);
          if (focused === 'missing') throw new Error(`Champ ${action.ref} introuvable : rafraîchissez l’observation.`);
        }
        await this.conn.send('Input.insertText', { text: action.text }, this.pageSessionId);
        summary = `Saisie de ${action.text.length} caractère(s)${action.ref ? ` dans le champ ${action.ref}` : ''}.`;
        if (action.submit) {
          await this.pressKey('Enter');
          summary += ' Validation par Entrée.';
        }
        break;
      }
      case 'press': {
        await this.pressKey(action.key);
        summary = `Touche ${action.key}.`;
        break;
      }
      case 'select': {
        const out = await this.evaluate(callPage(selectOptionFn, action.ref, action.value), 8000);
        if (out === 'missing') throw new Error(`Liste ${action.ref} introuvable.`);
        if (out === 'not-found') throw new Error(`Option « ${action.value} » absente de la liste.`);
        summary = `Option « ${action.value} » sélectionnée dans la liste ${action.ref}.`;
        break;
      }
      case 'scroll': {
        try {
          await this.conn.send('Input.dispatchMouseEvent', {
            type: 'mouseWheel',
            x: Math.round(this.viewport.width / 2),
            y: Math.round(this.viewport.height / 2),
            deltaX: action.dx ?? 0,
            deltaY: action.dy ?? 600,
          }, this.pageSessionId);
        } catch {
          await this.evaluate(callPage(scrollFn, action.dy ?? 600, action.dx ?? 0), 8000);
        }
        summary = `Défilement de ${action.dy ?? 600} px.`;
        break;
      }
      case 'wait': {
        await sleep(Math.max(0, action.ms ?? 1000));
        summary = `Attente de ${action.ms ?? 1000} ms.`;
        break;
      }
      case 'back': {
        await this.historyStep(-1);
        summary = 'Page précédente.';
        break;
      }
      case 'forward': {
        await this.historyStep(1);
        summary = 'Page suivante.';
        break;
      }
      case 'reload': {
        await this.conn.send('Page.reload', { ignoreCache: false }, this.pageSessionId);
        await this.waitForReady(12_000);
        summary = 'Page rechargée.';
        break;
      }
      case 'tab_new': {
        const all = await this.tabs();
        if (all.length >= MAX_TABS) throw new Error(`Maximum ${MAX_TABS} onglets simultanés.`);
        const created = await this.conn.send<{ targetId: string }>('Target.createTarget', { url: 'about:blank' });
        await this.attach(created.targetId);
        await this.conn.send('Page.enable', {}, this.pageSessionId).catch(() => undefined);
        await this.conn.send('Runtime.enable', {}, this.pageSessionId).catch(() => undefined);
        await this.enableRequestGuard().catch(() => undefined);
        summary = 'Nouvel onglet ouvert.';
        if (action.url) {
          const target = await assertNavigableUrl(action.url, this.lookup);
          await this.conn.send('Page.navigate', { url: target.url }, this.pageSessionId, 30_000);
          await this.waitForReady(12_000);
          summary = `Nouvel onglet sur ${target.url}.`;
        }
        break;
      }
      case 'tab_select': {
        const all = await this.tabs();
        const tab = all.find((t) => t.id === action.tabId);
        if (!tab) throw new Error('Onglet inconnu (il a peut-être été fermé).');
        await this.attach(tab.id);
        await this.conn.send('Page.enable', {}, this.pageSessionId).catch(() => undefined);
        await this.conn.send('Runtime.enable', {}, this.pageSessionId).catch(() => undefined);
        await this.enableRequestGuard().catch(() => undefined);
        summary = 'Onglet sélectionné.';
        break;
      }
      case 'tab_close': {
        const all = await this.tabs();
        if (all.length <= 1) throw new Error('Impossible de fermer le dernier onglet.');
        await this.conn.send('Target.closeTarget', { targetId: action.tabId });
        if (action.tabId === this.targetId) {
          const remaining = (await this.tabs())[0];
          if (remaining) {
            await this.attach(remaining.id);
            await this.conn.send('Page.enable', {}, this.pageSessionId).catch(() => undefined);
            await this.conn.send('Runtime.enable', {}, this.pageSessionId).catch(() => undefined);
            await this.enableRequestGuard().catch(() => undefined);
          }
        }
        summary = 'Onglet fermé.';
        break;
      }
      default:
        throw new Error('Action non prise en charge.');
    }

    return summary;
  }

  /** Attend l'apparition d'un sélecteur CSS (utilisé par les missions). */
  async waitForSelector(selector: string, timeoutMs = 8000): Promise<boolean> {
    const deadline = this.now() + Math.max(200, timeoutMs);
    while (this.now() < deadline) {
      const raw = await this.evaluate(callPage(existsFn, selector), 4000).catch(() => 'no');
      if (raw === 'yes') return true;
      if (raw === 'invalid') throw new Error('Sélecteur CSS invalide.');
      await sleep(200);
    }
    return false;
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.conn.close();
  }
}

/**
 * Erreur transitoire : la page a navigué (ou son contexte a été détruit) pendant l'action.
 * Une seule nouvelle tentative suffit ; tout le reste est une vraie erreur.
 */
export function isTransientBrowserError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? '');
  return /Execution context was destroyed|Cannot find context|Inspected target navigated|Execution context is not available|No node with given id|Node with given id does not belong|frame was detached|Cannot find default execution context/i.test(message);
}

/** Erreurs CDP transformées en messages lisibles pour l'interface. */
export function describeBrowserError(err: unknown): string {
  if (err instanceof CdpError) return `Le navigateur a refusé l’opération (${err.message.slice(0, 200)}).`;
  if (err instanceof Error) return err.message;
  return String(err);
}

/** Commande CDP d'ouverture d'un onglet (utile aux tests d'intégration). */
export async function attachToFirstPage(conn: CdpConnection): Promise<{ targetId: string; sessionId: string }> {
  const targets = await conn.send<{ targetInfos: Array<{ targetId: string; type: string }> }>('Target.getTargets');
  const page = targets.targetInfos.find((t) => t.type === 'page');
  if (!page) throw new Error('Aucune page ouverte dans le navigateur.');
  const attached = await conn.send<{ sessionId: string }>('Target.attachToTarget', { targetId: page.targetId, flatten: true });
  return { targetId: page.targetId, sessionId: attached.sessionId };
}

/** Ré-export pratique pour les tests : la source exacte exécutée dans la page. */
export const PAGE_SNAPSHOT_SOURCE = pageSnapshotFn;
export type { BrowserElement, BrowserSnapshot };

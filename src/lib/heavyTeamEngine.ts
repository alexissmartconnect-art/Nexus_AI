/**
 * Mode Équipe (projet lourd) : les API de l'utilisateur travaillent en parallèle
 * sur des sous-tâches, puis un relecteur et un assembleur finalisent.
 *
 * Module pur, injectable (aucun fetch, aucune clé). Voir docs/team-mode.md.
 */

export type TeamRoleKind = 'coordinator' | 'worker' | 'reviewer' | 'assembler';

export type TeamTaskNeed = 'plan' | 'reasoning' | 'vision' | 'fast' | 'code' | 'general';

export type TeamMemberStatus = 'waiting' | 'running' | 'done' | 'error' | 'cancelled' | 'reassigned';

export interface TeamTaskInput {
  id: string;
  title: string;
  prompt: string;
  need?: TeamTaskNeed;
  preferredProvider?: string;
}

export interface TeamRole {
  id: string;
  kind: TeamRoleKind;
  /** Fournisseurs préférés, dans l'ordre (ex. ['ifm', 'zai']). */
  providers?: string[];
  label?: string;
}

export interface TeamAvailableProvider {
  provider: string;
  model?: string;
  supportsVision?: boolean;
  /** false = payant ; ignoré tant que allowPaid n'est pas true. */
  free?: boolean;
}

export interface TeamProgressEvent {
  taskId: string;
  /** Libellé affiché (jamais l'identifiant technique t1/t2 si un titre existe). */
  title?: string;
  roleId?: string;
  provider?: string;
  model?: string;
  status: TeamMemberStatus;
  /** Étape réelle en cours (jamais un pourcentage inventé). */
  step?: string;
  /** Temps écoulé réel de la tentative en cours, en millisecondes. */
  elapsedMs: number;
  error?: string;
}

export interface TeamAttempt {
  provider: string;
  model?: string;
  error?: string;
  reassigned?: boolean;
}

export interface TeamTaskResult {
  taskId: string;
  title: string;
  status: 'done' | 'error' | 'cancelled';
  text?: string;
  provider?: string;
  model?: string;
  attempts: TeamAttempt[];
  elapsedMs: number;
  error?: string;
}

export interface TeamMemberRunInput {
  prompt: string;
  provider: string;
  model?: string;
  role: TeamRoleKind;
  taskId: string;
  signal?: AbortSignal;
}

export interface TeamMemberRunOutput {
  text: string;
  provider: string;
  model?: string;
}

export type TeamMemberRunner = (input: TeamMemberRunInput) => Promise<TeamMemberRunOutput>;

export interface TeamRunOptions {
  tasks: TeamTaskInput[];
  roles?: TeamRole[];
  onProgress?: (event: TeamProgressEvent) => void;
  signal?: AbortSignal;
  /** Exécuteur injectable (tests, Chat, créateur d'applis). Obligatoire. */
  runMember: TeamMemberRunner;
  /** Fournisseurs pour lesquels l'utilisateur a réellement une clé. */
  availableProviders: TeamAvailableProvider[];
  /** Les fournisseurs payants ne sont utilisés qu'avec un accord explicite. */
  allowPaid?: boolean;
  /** Concurrence maximale par fournisseur (défaut : 1, pour respecter les quotas). */
  concurrencyPerProvider?: number;
  /** Nombre maximal de tâches exécutées en même temps (défaut : 4). */
  maxParallel?: number;
  /**
   * Dernier recours pour les tâches en échec, APRÈS le travail en parallèle et UNE tâche à la fois (cascade normale :
   * gratuit d'abord, payant seulement avec accord). Un refus de payer arrête le dernier recours pour les suivantes.
   */
  lastResort?: (input: { prompt: string; taskId: string; signal?: AbortSignal }) => Promise<TeamMemberRunOutput>;
}

export interface TeamRunResult {
  /** Résultats dans l'ordre des tâches d'entrée. */
  results: TeamTaskResult[];
  review?: string;
  assembled?: string;
  cancelled: boolean;
}

/** Erreur typée pour qu'un 429 déclenche une réaffectation, pas un texte inventé. */
export class TeamProviderError extends Error {
  readonly provider: string;
  readonly status?: number;
  readonly code?: string;
  constructor(provider: string, message: string, opts?: { status?: number; code?: string }) {
    super(message);
    this.name = 'TeamProviderError';
    this.provider = provider;
    this.status = opts?.status;
    this.code = opts?.code;
  }
}

const NEED_PREFERENCE: Record<TeamTaskNeed, string[]> = {
  plan: ['ifm', 'zai', 'groq', 'openrouter', 'gemini', 'cloudflare'],
  reasoning: ['ifm', 'zai', 'groq', 'openrouter', 'gemini', 'cloudflare'],
  vision: ['zai', 'gemini', 'openrouter', 'groq', 'ifm', 'cloudflare'],
  fast: ['groq', 'zai', 'cloudflare', 'openrouter', 'gemini', 'ifm'],
  code: ['zai', 'ifm', 'groq', 'openrouter', 'gemini', 'cloudflare'],
  general: ['ifm', 'zai', 'groq', 'openrouter', 'gemini', 'cloudflare'],
};

const ROLE_PREFERENCE: Record<TeamRoleKind, string[]> = {
  coordinator: ['ifm', 'zai', 'groq', 'openrouter', 'gemini', 'cloudflare'],
  worker: ['ifm', 'zai', 'groq', 'openrouter', 'gemini', 'cloudflare'],
  reviewer: ['ifm', 'zai', 'groq', 'openrouter', 'gemini', 'cloudflare'],
  assembler: ['zai', 'ifm', 'groq', 'openrouter', 'gemini', 'cloudflare'],
};

export function isRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { status?: number; statusCode?: number; code?: string; message?: string; reason?: string };
  if (e.status === 429 || e.statusCode === 429) return true;
  const code = String(e.code || '');
  if (/rate.?limit|quota|429/i.test(code)) return true;
  const msg = String(e.message || e.reason || '');
  return /429|rate.?limit|quota|retry-after|tokens? per day|neurons/i.test(msg);
}

function usableProviders(available: TeamAvailableProvider[], allowPaid: boolean): TeamAvailableProvider[] {
  return available.filter((p) => p.provider && (allowPaid || p.free !== false));
}

/**
 * Choisit les fournisseurs à essayer pour une tâche, selon le besoin et les rôles,
 * sans jamais inventer un fournisseur dont l'utilisateur n'a pas la clé.
 */
export function providersForTask(
  task: TeamTaskInput,
  available: TeamAvailableProvider[],
  opts?: { allowPaid?: boolean; role?: TeamRole },
): TeamAvailableProvider[] {
  const pool = usableProviders(available, opts?.allowPaid === true);
  if (task.need === 'vision') {
    const vision = pool.filter((p) => p.supportsVision);
    if (vision.length) {
      const rest = pool.filter((p) => !vision.some((v) => v.provider === p.provider));
      const ranked = rankProviders(vision, task, opts?.role);
      return [...ranked, ...rankProviders(rest, task, opts?.role)];
    }
  }
  return rankProviders(pool, task, opts?.role);
}

function rankProviders(pool: TeamAvailableProvider[], task: TeamTaskInput, role?: TeamRole): TeamAvailableProvider[] {
  const pref = [
    ...(task.preferredProvider ? [task.preferredProvider] : []),
    ...(role?.providers || []),
    ...(NEED_PREFERENCE[task.need || 'general'] || NEED_PREFERENCE.general),
    ...(role ? ROLE_PREFERENCE[role.kind] : []),
  ];
  return [...pool].sort((a, b) => {
    const ia = pref.indexOf(a.provider);
    const ib = pref.indexOf(b.provider);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  });
}

function defaultRoles(): TeamRole[] {
  return [
    { id: 'worker', kind: 'worker', label: 'Équipier' },
    { id: 'reviewer', kind: 'reviewer', label: 'Relecteur', providers: ROLE_PREFERENCE.reviewer },
    { id: 'assembler', kind: 'assembler', label: 'Assembleur', providers: ROLE_PREFERENCE.assembler },
  ];
}

function emit(onProgress: TeamRunOptions['onProgress'], event: TeamProgressEvent): void {
  try {
    onProgress?.(event);
  } catch {
    /* un callback défaillant ne doit pas faire échouer l'équipe */
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const err = new Error('Annulé');
    err.name = 'AbortError';
    throw err;
  }
}

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: string; message?: string };
  return e.name === 'AbortError' || e.code === 'ABORT_ERR' || /aborted|annul[eé]/i.test(String(e.message || ''));
}

async function runOneAttempt(
  task: TeamTaskInput,
  provider: TeamAvailableProvider,
  role: TeamRoleKind,
  runMember: TeamMemberRunner,
  signal: AbortSignal | undefined,
  onProgress: TeamRunOptions['onProgress'],
  roleId?: string,
): Promise<TeamMemberRunOutput> {
  const started = Date.now();
  const tick = () => Date.now() - started;
  emit(onProgress, {
    taskId: task.id,
    title: task.title,
    roleId,
    provider: provider.provider,
    model: provider.model,
    status: 'running',
    step: 'appel en cours',
    elapsedMs: tick(),
  });
  try {
    throwIfAborted(signal);
    const out = await runMember({
      prompt: task.prompt,
      provider: provider.provider,
      model: provider.model,
      role,
      taskId: task.id,
      signal,
    });
    const text = typeof out?.text === 'string' ? out.text.trim() : '';
    if (!text) {
      throw new TeamProviderError(provider.provider, 'Réponse vide : aucun résultat inventé.', { code: 'empty' });
    }
    emit(onProgress, {
      taskId: task.id,
    title: task.title,
      roleId,
      provider: out.provider || provider.provider,
      model: out.model || provider.model,
      status: 'done',
      step: 'terminé',
      elapsedMs: tick(),
    });
    return { text, provider: out.provider || provider.provider, model: out.model || provider.model };
  } catch (err) {
    // Annulation = signal de l'utilisateur uniquement ; un délai fournisseur (« aborted ») est une erreur ordinaire.
    if (signal?.aborted && isAbortError(err)) {
      emit(onProgress, {
        taskId: task.id,
    title: task.title,
        roleId,
        provider: provider.provider,
        model: provider.model,
        status: 'cancelled',
        step: 'annulé',
        elapsedMs: tick(),
      });
      throw err;
    }
    const message = err instanceof Error ? err.message : 'Erreur inconnue';
    emit(onProgress, {
      taskId: task.id,
    title: task.title,
      roleId,
      provider: provider.provider,
      model: provider.model,
      status: isRateLimitError(err) ? 'reassigned' : 'error',
      step: isRateLimitError(err) ? 'quota atteint, réaffectation' : 'échec',
      elapsedMs: tick(),
      error: message,
    });
    throw err;
  }
}

async function runTaskWithFallback(
  task: TeamTaskInput,
  providers: TeamAvailableProvider[],
  role: TeamRoleKind,
  opts: {
    runMember: TeamMemberRunner;
    signal?: AbortSignal;
    onProgress?: TeamRunOptions['onProgress'];
    roleId?: string;
    acquire: (providers: string[]) => Promise<{ provider: string; release: () => void }>;
  },
): Promise<TeamTaskResult> {
  const started = Date.now();
  const attempts: TeamAttempt[] = [];
  if (!providers.length) {
    emit(opts.onProgress, {
      taskId: task.id,
    title: task.title,
      roleId: opts.roleId,
      status: 'error',
      step: 'aucun fournisseur disponible',
      elapsedMs: 0,
      error: 'Aucune clé utilisable pour cette tâche.',
    });
    return {
      taskId: task.id,
      title: task.title,
      status: 'error',
      attempts,
      elapsedMs: 0,
      error: 'Aucune clé utilisable pour cette tâche.',
    };
  }

  emit(opts.onProgress, {
    taskId: task.id,
    title: task.title,
    roleId: opts.roleId,
    status: 'waiting',
    step: 'en attente',
    elapsedMs: 0,
  });

  // Chaque fournisseur est essayé au plus une fois (pas de boucle infinie). À chaque essai, on prend le
  // premier fournisseur du classement qui a une place libre : les tâches se répartissent entre les API
  // au lieu de faire la queue derrière la première.
  const remaining = [...providers];
  while (remaining.length) {
    let provider: TeamAvailableProvider | undefined;
    try {
      throwIfAborted(opts.signal);
      const slot = await opts.acquire(remaining.map((p) => p.provider));
      const idx = remaining.findIndex((p) => p.provider === slot.provider);
      provider = remaining.splice(idx, 1)[0];
      let out: TeamMemberRunOutput;
      try {
        out = await runOneAttempt(task, provider, role, opts.runMember, opts.signal, opts.onProgress, opts.roleId);
      } finally {
        slot.release();
      }
      return {
        taskId: task.id,
        title: task.title,
        status: 'done',
        text: out.text,
        provider: out.provider,
        model: out.model,
        attempts: [...attempts, { provider: provider.provider, model: provider.model }],
        elapsedMs: Date.now() - started,
      };
    } catch (err) {
      if (opts.signal?.aborted) {
        return {
          taskId: task.id,
          title: task.title,
          status: 'cancelled',
          attempts,
          elapsedMs: Date.now() - started,
          error: 'Annulé',
        };
      }
      const message = err instanceof Error ? err.message : 'Erreur inconnue';
      const reassigned = isRateLimitError(err) && remaining.length > 0;
      if (provider) attempts.push({ provider: provider.provider, model: provider.model, error: message, reassigned });
      if (!provider) {
        return { taskId: task.id, title: task.title, status: 'error', attempts, elapsedMs: Date.now() - started, error: message };
      }
      if (remaining.length) continue;
      return {
        taskId: task.id,
        title: task.title,
        status: 'error',
        attempts,
        elapsedMs: Date.now() - started,
        error: message,
      };
    }
  }

  return {
    taskId: task.id,
    title: task.title,
    status: 'error',
    attempts,
    elapsedMs: Date.now() - started,
    error: 'Tous les fournisseurs ont échoué.',
  };
}

function createLimiter(concurrencyPerProvider: number, maxParallel: number, signal?: AbortSignal) {
  const inFlight = new Map<string, number>();
  let globalCount = 0;
  const waiters: Array<() => void> = [];

  const wake = () => {
    const copy = waiters.splice(0);
    for (const w of copy) w();
  };

  const canTake = (provider: string) =>
    globalCount < maxParallel && (inFlight.get(provider) || 0) < concurrencyPerProvider;

  /** Réserve une place chez le premier fournisseur disponible de la liste (ordre = préférence). */
  const acquire = (providers: string[]): Promise<{ provider: string; release: () => void }> =>
    new Promise((resolve, reject) => {
      const tryAcquire = () => {
        if (signal?.aborted) {
          reject(Object.assign(new Error('Annulé'), { name: 'AbortError' }));
          return;
        }
        const provider = providers.find((p) => canTake(p));
        if (!provider) {
          waiters.push(tryAcquire);
          return;
        }
        globalCount += 1;
        inFlight.set(provider, (inFlight.get(provider) || 0) + 1);
        let released = false;
        resolve({
          provider,
          release: () => {
            if (released) return;
            released = true;
            globalCount = Math.max(0, globalCount - 1);
            const n = (inFlight.get(provider) || 1) - 1;
            if (n <= 0) inFlight.delete(provider);
            else inFlight.set(provider, n);
            wake();
          },
        });
      };
      tryAcquire();
    });

  if (signal) {
    signal.addEventListener('abort', wake, { once: true });
  }

  return { acquire };
}

/**
 * Exécute des tâches en parallèle selon les rôles, en réaffectant un 429
 * au fournisseur suivant. N'invente jamais un résultat en cas d'échec.
 */
export async function runTeam(options: TeamRunOptions): Promise<TeamRunResult> {
  const {
    tasks,
    onProgress,
    signal,
    runMember,
    availableProviders,
    allowPaid = false,
    concurrencyPerProvider = 1,
    maxParallel = 4,
  } = options;
  const roles = options.roles?.length ? options.roles : defaultRoles();
  const workerRole = roles.find((r) => r.kind === 'worker') ?? { id: 'worker', kind: 'worker' as const, label: 'Équipier' };
  const reviewerRole = roles.find((r) => r.kind === 'reviewer');
  const assemblerRole = roles.find((r) => r.kind === 'assembler');

  if (!tasks.length) {
    return { results: [], cancelled: Boolean(signal?.aborted) };
  }

  const limiter = createLimiter(Math.max(1, concurrencyPerProvider), Math.max(1, maxParallel), signal);
  const shared = { runMember, signal, onProgress, acquire: limiter.acquire };

  const settled = await Promise.all(
    tasks.map((task) =>
      runTaskWithFallback(task, providersForTask(task, availableProviders, { allowPaid, role: workerRole }), 'worker', {
        ...shared,
        roleId: workerRole.id,
      }),
    ),
  );

  if (options.lastResort && !signal?.aborted) {
    for (let i = 0; i < settled.length; i++) {
      const failedTask = settled[i];
      if (failedTask.status !== 'error' || signal?.aborted) continue;
      const task = tasks[i];
      const started = Date.now();
      emit(onProgress, { taskId: task.id, title: task.title, status: 'running', step: 'dernier recours (gratuit d\'abord)', elapsedMs: 0 });
      try {
        const out = await options.lastResort({ prompt: task.prompt, taskId: task.id, signal });
        const text = typeof out?.text === 'string' ? out.text.trim() : '';
        if (!text) throw new Error('Réponse vide : aucun résultat inventé.');
        settled[i] = { ...failedTask, status: 'done', text, provider: out.provider, model: out.model, attempts: [...failedTask.attempts, { provider: out.provider, model: out.model }], elapsedMs: failedTask.elapsedMs + Date.now() - started, error: undefined };
        emit(onProgress, { taskId: task.id, title: task.title, provider: out.provider, model: out.model, status: 'done', step: 'terminé', elapsedMs: Date.now() - started });
      } catch (err) {
        if (signal?.aborted) break;
        const message = err instanceof Error ? err.message : 'Erreur inconnue';
        emit(onProgress, { taskId: task.id, title: task.title, status: 'error', step: 'échec', elapsedMs: Date.now() - started, error: message });
        // Accord payant refusé (ou plus rien de gratuit) : on ne redemande pas pour chaque tâche suivante.
        if (/PAID_CONFIRMATION_REQUIRED|payant|402/i.test(`${(err as { code?: string })?.code || ''} ${message}`)) break;
      }
    }
  }

  const cancelled = Boolean(signal?.aborted) || settled.some((r) => r.status === 'cancelled');
  const result: TeamRunResult = { results: settled, cancelled };
  if (cancelled) return result;

  const done = settled.filter((r) => r.status === 'done' && r.text);
  if (!done.length) return result;

  const dossier = done
    .map((r) => `## ${r.title} (${r.provider || '?'})\n${r.text}`)
    .join('\n\n');

  if (reviewerRole) {
    const reviewTask: TeamTaskInput = {
      id: 'review',
      title: reviewerRole.label || 'Relecture',
      prompt:
        `Tu relis le travail d'une équipe. Signale uniquement les erreurs, manques et incohérences. N'invente aucune information absente.\n\n${dossier}`,
      need: 'reasoning',
    };
    const review = await runTaskWithFallback(
      reviewTask,
      providersForTask(reviewTask, availableProviders, { allowPaid, role: reviewerRole }),
      'reviewer',
      { ...shared, roleId: reviewerRole.id },
    );
    if (review.status === 'cancelled') {
      result.cancelled = true;
      return result;
    }
    if (review.status === 'done' && review.text) result.review = review.text;
  }

  if (assemblerRole) {
    const reviewBlock = result.review ? `\n\nRelecture :\n${result.review}` : '';
    const assembleTask: TeamTaskInput = {
      id: 'assemble',
      title: assemblerRole.label || 'Assemblage',
      prompt:
        `Assemble un livrable unique, clair et cohérent à partir des contributions suivantes. N'invente rien qui n'y figure pas.${reviewBlock}\n\n${dossier}`,
      need: 'general',
    };
    const assembled = await runTaskWithFallback(
      assembleTask,
      providersForTask(assembleTask, availableProviders, { allowPaid, role: assemblerRole }),
      'assembler',
      { ...shared, roleId: assemblerRole.id },
    );
    if (assembled.status === 'cancelled') {
      result.cancelled = true;
      return result;
    }
    if (assembled.status === 'done' && assembled.text) result.assembled = assembled.text;
  }

  return result;
}

const TASK_JSON_RE = /\[[\s\S]*\]/;

/**
 * Demande au coordinateur de découper un brief, puis enchaîne sur `runTeam`.
 * Si le plan est illisible, une seule tâche reprend le brief tel quel (rien n'est inventé).
 */
export async function planAndRunTeam(
  opts: Omit<TeamRunOptions, 'tasks'> & { brief: string; tasks?: TeamTaskInput[] },
): Promise<TeamRunResult> {
  if (opts.tasks?.length) return runTeam({ ...opts, tasks: opts.tasks });
  const brief = opts.brief.trim();
  if (!brief) return { results: [], cancelled: Boolean(opts.signal?.aborted) };

  const roles = opts.roles?.length ? opts.roles : [{ id: 'coordinator', kind: 'coordinator' as const, label: 'Coordinateur', providers: ROLE_PREFERENCE.coordinator }, ...defaultRoles()];
  const coord = roles.find((r) => r.kind === 'coordinator') ?? roles[0];
  const planTask: TeamTaskInput = {
    id: 'plan',
    title: 'Plan',
    prompt:
      `Découpe ce projet en 2 à 6 tâches parallélisables. Réponds UNIQUEMENT par un tableau JSON de la forme ` +
      `[{"id":"t1","title":"...","prompt":"...","need":"plan|reasoning|vision|fast|code|general"}]. ` +
      `N'invente aucun fait qui n'est pas dans le brief.\n\nBrief :\n${brief}`,
    need: 'plan',
  };

  const plan = await runTaskWithFallback(
    planTask,
    providersForTask(planTask, opts.availableProviders, { allowPaid: opts.allowPaid === true, role: coord }),
    'coordinator',
    {
      runMember: opts.runMember,
      signal: opts.signal,
      onProgress: opts.onProgress,
      roleId: coord.id,
      acquire: createLimiter(opts.concurrencyPerProvider ?? 1, opts.maxParallel ?? 4, opts.signal).acquire,
    },
  );

  if (plan.status === 'cancelled') return { results: [plan], cancelled: true };
  const parsed = parsePlannedTasks(plan.text);
  const tasks = parsed.length ? parsed : [{ id: 't1', title: 'Projet', prompt: brief, need: 'general' as const }];
  return runTeam({ ...opts, roles, tasks });
}

export function parsePlannedTasks(raw: string | undefined): TeamTaskInput[] {
  if (!raw) return [];
  const match = raw.match(TASK_JSON_RE);
  if (!match) return [];
  try {
    const data = JSON.parse(match[0]);
    if (!Array.isArray(data)) return [];
    const needs: TeamTaskNeed[] = ['plan', 'reasoning', 'vision', 'fast', 'code', 'general'];
    const out: TeamTaskInput[] = [];
    for (let i = 0; i < data.length && i < 8; i++) {
      const item = data[i];
      if (!item || typeof item !== 'object') continue;
      const title = typeof item.title === 'string' ? item.title.trim() : '';
      const prompt = typeof item.prompt === 'string' ? item.prompt.trim() : '';
      if (!title || !prompt) continue;
      const need = needs.includes(item.need) ? (item.need as TeamTaskNeed) : 'general';
      const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `t${i + 1}`;
      out.push({ id, title, prompt, need });
    }
    return out;
  } catch {
    return [];
  }
}

/** Libellé français d'un événement de progression (statut réel, sans pourcentage inventé). */
export function formatTeamProgressLine(event: TeamProgressEvent, title?: string): string {
  const label = title || event.title || event.taskId;
  const who = event.provider ? ` · ${event.provider}` : '';
  const sec = Math.max(0, Math.floor(event.elapsedMs / 1000));
  const time = event.status === 'waiting' ? '' : ` — ${sec} s`;
  const step = event.step ? ` — ${event.step}` : '';
  const statusLabel: Record<TeamMemberStatus, string> = {
    waiting: 'en attente',
    running: 'en cours',
    done: 'terminé',
    error: 'échec',
    cancelled: 'annulé',
    reassigned: 'réaffecté',
  };
  return `• ${label}${who} : ${statusLabel[event.status]}${step}${time}`;
}

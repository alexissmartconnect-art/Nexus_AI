/**
 * NEXUS — Mémoire de projet, séparée de la mémoire de profil.
 *
 * Stockage local seulement (LocalStorage, non chiffré). Aucun prompt, fichier,
 * secret ou réponse IA n'est enregistré automatiquement. Le contenu est saisi
 * explicitement par l'utilisateur ; ne pas y coller de secrets ou données sensibles.
 *
 * L'espace est isolé par identifiant de compte + identifiant de projet. Le port
 * de stockage est injectable pour garder les tests hors réseau et sans navigateur.
 */

export type ProjectMemoryEntryKind = 'decision' | 'error' | 'progress' | 'audit';

export interface ProjectMemoryEntry {
  id: string;
  kind: ProjectMemoryEntryKind;
  timestamp: string;
  title: string;
  detail: string;
  tags: string[];
  /** Métadonnées techniques facultatives — aucun contenu de prompt. */
  meta?: {
    files?: string[];
    intent?: string;
    strategy?: string;
    provider?: string;
    modelId?: string;
    durationMs?: number;
    statusCode?: number;
    errorCode?: string;
  };
}

export interface ProjectMemorySnapshot {
  version: 1;
  updatedAt: string;
  projectId: string;
  projectName: string;
  architecture: string;
  entries: ProjectMemoryEntry[];
}

export interface StoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type ProjectMemoryPersistence = 'local' | 'memory_only';

const STORAGE_KEY_PREFIX = 'nexus_project_memory_v1';
const MAX_ENTRIES = 200;
const MAX_ARCHITECTURE_CHARS = 20_000;
const MAX_DETAIL_CHARS = 4_000;
const MAX_TITLE_CHARS = 200;
const ENTRY_KINDS: ProjectMemoryEntryKind[] = ['decision', 'error', 'progress', 'audit'];

function nowIso(now: () => number): string {
  return new Date(now()).toISOString();
}

function makeId(prefix: string, now: () => number): string {
  return `${prefix}_${now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function defaultStorage(): StoragePort | null {
  try {
    if (typeof localStorage !== 'undefined' && localStorage) return localStorage as unknown as StoragePort;
  } catch {
    // Private-browsing restrictions / unavailable storage: use in-memory mode.
  }
  return null;
}

/** Stable, account- and project-scoped key for browser persistence. */
export function projectMemoryStorageKey(ownerId: string | null | undefined, projectId: string): string {
  const owner = typeof ownerId === 'string' && ownerId.trim() ? ownerId.trim() : 'guest';
  const project = normalizeProjectId(projectId);
  return `${STORAGE_KEY_PREFIX}:${encodeURIComponent(owner)}:${encodeURIComponent(project)}`;
}

/** Project identifiers are slugs, not paths or arbitrary filesystem names. */
export function normalizeProjectId(value: string): string {
  const normalized = String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return normalized || 'default';
}

export function createInitialSnapshot(
  projectId = 'default',
  projectName = 'Mon projet',
  now: () => number = Date.now
): ProjectMemorySnapshot {
  return {
    version: 1,
    updatedAt: nowIso(now),
    projectId: normalizeProjectId(projectId),
    projectName: String(projectName).slice(0, MAX_TITLE_CHARS),
    architecture: '# Architecture du projet\n\nÀ compléter après exploration et validation de l’architecture.\n',
    entries: [],
  };
}

function cleanMeta(raw: unknown): ProjectMemoryEntry['meta'] | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const value = raw as Record<string, unknown>;
  const meta: NonNullable<ProjectMemoryEntry['meta']> = {};
  if (Array.isArray(value.files)) {
    meta.files = value.files
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.slice(0, 240))
      .slice(0, 40);
  }
  for (const key of ['intent', 'strategy', 'provider', 'modelId', 'errorCode'] as const) {
    if (typeof value[key] === 'string') meta[key] = value[key].slice(0, 120);
  }
  if (typeof value.durationMs === 'number' && Number.isFinite(value.durationMs) && value.durationMs >= 0) {
    meta.durationMs = Math.min(Math.round(value.durationMs), 2_147_483_647);
  }
  if (typeof value.statusCode === 'number' && Number.isInteger(value.statusCode) && value.statusCode >= 0) {
    meta.statusCode = Math.min(value.statusCode, 999);
  }
  return Object.keys(meta).length ? meta : undefined;
}

/** Defensive parser for old, corrupt, or manually edited localStorage data. */
export function validateSnapshot(raw: unknown, expectedProjectId?: string): ProjectMemorySnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  if (
    value.version !== 1 ||
    typeof value.projectId !== 'string' ||
    typeof value.projectName !== 'string' ||
    typeof value.architecture !== 'string' ||
    !Array.isArray(value.entries)
  ) return null;

  const projectId = normalizeProjectId(value.projectId);
  if (expectedProjectId && projectId !== normalizeProjectId(expectedProjectId)) return null;

  const entries: ProjectMemoryEntry[] = [];
  for (const rawEntry of value.entries as unknown[]) {
    if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) continue;
    const entry = rawEntry as Record<string, unknown>;
    if (
      typeof entry.id !== 'string' ||
      typeof entry.kind !== 'string' ||
      !ENTRY_KINDS.includes(entry.kind as ProjectMemoryEntryKind) ||
      typeof entry.title !== 'string' ||
      typeof entry.detail !== 'string'
    ) continue;
    const date = typeof entry.timestamp === 'string' && Number.isFinite(Date.parse(entry.timestamp))
      ? entry.timestamp
      : typeof value.updatedAt === 'string' && Number.isFinite(Date.parse(value.updatedAt))
        ? value.updatedAt
        : new Date(0).toISOString();
    const tags = Array.isArray(entry.tags)
      ? entry.tags
          .filter((tag): tag is string => typeof tag === 'string')
          .map((tag) => tag.slice(0, 40))
          .slice(0, 12)
      : [];
    entries.push({
      id: entry.id.slice(0, 160),
      kind: entry.kind as ProjectMemoryEntryKind,
      timestamp: date,
      title: entry.title.slice(0, MAX_TITLE_CHARS),
      detail: entry.detail.slice(0, MAX_DETAIL_CHARS),
      tags,
      meta: cleanMeta(entry.meta),
    });
    if (entries.length >= MAX_ENTRIES) break;
  }

  return {
    version: 1,
    updatedAt: typeof value.updatedAt === 'string' && Number.isFinite(Date.parse(value.updatedAt))
      ? value.updatedAt
      : new Date(0).toISOString(),
    projectId,
    projectName: value.projectName.slice(0, MAX_TITLE_CHARS),
    architecture: value.architecture.slice(0, MAX_ARCHITECTURE_CHARS),
    entries,
  };
}

export interface ProjectMemoryOptions {
  ownerId?: string | null;
  projectId?: string;
  projectName?: string;
  storage?: StoragePort | null;
  /** Override for tests or migrations. */
  key?: string;
  now?: () => number;
}

export class ProjectMemory {
  private snapshot: ProjectMemorySnapshot;
  private readonly storage: StoragePort | null;
  private readonly now: () => number;
  private readonly storageKey: string;
  private persistence: ProjectMemoryPersistence;

  constructor(options: ProjectMemoryOptions = {}) {
    const projectId = normalizeProjectId(options.projectId ?? 'default');
    this.storageKey = options.key ?? projectMemoryStorageKey(options.ownerId, projectId);
    this.storage = options.storage !== undefined ? options.storage : defaultStorage();
    this.now = options.now ?? Date.now;
    this.persistence = this.storage ? 'local' : 'memory_only';
    this.snapshot = this.load(projectId) ?? createInitialSnapshot(projectId, options.projectName ?? 'Mon projet', this.now);
  }

  get key(): string {
    return this.storageKey;
  }

  get persistenceStatus(): ProjectMemoryPersistence {
    return this.persistence;
  }

  private load(projectId: string): ProjectMemorySnapshot | null {
    if (!this.storage) return null;
    try {
      const raw = this.storage.getItem(this.storageKey);
      if (!raw) return null;
      return validateSnapshot(JSON.parse(raw), projectId);
    } catch {
      this.persistence = 'memory_only';
      return null;
    }
  }

  private persist(): void {
    this.snapshot.updatedAt = nowIso(this.now);
    if (!this.storage) {
      this.persistence = 'memory_only';
      return;
    }
    try {
      this.storage.setItem(this.storageKey, JSON.stringify(this.snapshot));
      this.persistence = 'local';
    } catch {
      // Keep the current state for this session; do not silently discard history.
      this.persistence = 'memory_only';
    }
  }

  reload(): ProjectMemorySnapshot {
    const loaded = this.load(this.snapshot.projectId);
    if (loaded) this.snapshot = loaded;
    return this.getSnapshot();
  }

  getSnapshot(): ProjectMemorySnapshot {
    return {
      ...this.snapshot,
      entries: this.snapshot.entries.map((entry) => ({
        ...entry,
        tags: [...entry.tags],
        meta: entry.meta ? { ...entry.meta, files: entry.meta.files ? [...entry.meta.files] : undefined } : undefined,
      })),
    };
  }

  renameProject(projectName: string): ProjectMemorySnapshot {
    this.snapshot.projectName = String(projectName).trim().slice(0, MAX_TITLE_CHARS) || 'Mon projet';
    this.persist();
    return this.getSnapshot();
  }

  setArchitecture(markdown: string): ProjectMemorySnapshot {
    this.snapshot.architecture = String(markdown).slice(0, MAX_ARCHITECTURE_CHARS);
    this.persist();
    return this.getSnapshot();
  }

  record(input: Omit<ProjectMemoryEntry, 'id' | 'timestamp'> & { id?: string; timestamp?: string }): ProjectMemorySnapshot {
    if (!ENTRY_KINDS.includes(input.kind)) throw new Error(`Type de mémoire invalide : ${String(input.kind)}`);
    const entry: ProjectMemoryEntry = {
      id: input.id ?? makeId(input.kind, this.now),
      kind: input.kind,
      timestamp: input.timestamp && Number.isFinite(Date.parse(input.timestamp)) ? input.timestamp : nowIso(this.now),
      title: String(input.title).trim().slice(0, MAX_TITLE_CHARS) || 'Sans titre',
      detail: String(input.detail).trim().slice(0, MAX_DETAIL_CHARS),
      tags: (input.tags ?? []).map((tag) => String(tag).slice(0, 40)).slice(0, 12),
      meta: cleanMeta(input.meta),
    };
    this.snapshot.entries.unshift(entry);
    if (this.snapshot.entries.length > MAX_ENTRIES) this.snapshot.entries.length = MAX_ENTRIES;
    this.persist();
    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('nexus_project_memory_updated', { detail: { projectId: this.snapshot.projectId } }));
      }
    } catch {
      // CustomEvent is not available in some test and embedded environments.
    }
    return this.getSnapshot();
  }

  deleteEntry(entryId: string): ProjectMemorySnapshot {
    this.snapshot.entries = this.snapshot.entries.filter((entry) => entry.id !== entryId);
    this.persist();
    return this.getSnapshot();
  }

  recordDecision(title: string, detail: string, tags: string[] = [], meta?: ProjectMemoryEntry['meta']): ProjectMemorySnapshot {
    return this.record({ kind: 'decision', title, detail, tags, meta });
  }

  recordError(title: string, detail: string, tags: string[] = [], meta?: ProjectMemoryEntry['meta']): ProjectMemorySnapshot {
    return this.record({ kind: 'error', title, detail, tags, meta });
  }

  recordProgress(title: string, detail: string, tags: string[] = [], meta?: ProjectMemoryEntry['meta']): ProjectMemorySnapshot {
    return this.record({ kind: 'progress', title, detail, tags, meta });
  }

  recordAudit(title: string, detail: string, tags: string[] = [], meta?: ProjectMemoryEntry['meta']): ProjectMemorySnapshot {
    return this.record({ kind: 'audit', title, detail, tags, meta });
  }

  clear(): ProjectMemorySnapshot {
    this.snapshot.entries = [];
    this.persist();
    return this.getSnapshot();
  }

  exportMarkdown(): string {
    const snapshot = this.snapshot;
    const labels: Record<ProjectMemoryEntryKind, string> = {
      decision: 'Décisions',
      error: 'Erreurs & corrections',
      progress: 'Progression',
      audit: 'Audits',
    };
    const sections = ENTRY_KINDS.map((kind) => {
      const entries = snapshot.entries.filter((entry) => entry.kind === kind);
      const body = entries.length
        ? entries.map((entry) => {
            const files = entry.meta?.files?.length ? `\n- Fichiers : ${entry.meta.files.join(', ')}` : '';
            const tags = entry.tags.length ? entry.tags.join(', ') : '—';
            return `### ${entry.title}\n- **${entry.timestamp}** · ${tags}\n\n${entry.detail}${files}`;
          }).join('\n\n')
        : '_Aucune entrée._';
      return `## ${labels[kind]}\n\n${body}`;
    });
    return [
      `# Mémoire de Projet — ${snapshot.projectName}`,
      `\n_ID : ${snapshot.projectId} · Mis à jour : ${snapshot.updatedAt}_`,
      '\n## Architecture',
      `\n${snapshot.architecture || '_Non documentée._'}`,
      ...sections.map((section) => `\n${section}`),
      '\n---\nStockage local du navigateur. Cette exportation peut contenir des informations saisies par l’utilisateur ; vérifier avant partage.',
      '',
    ].join('\n');
  }
}

const memoryInstances = new Map<string, ProjectMemory>();

/**
 * Paresseux et séparé par compte/projet. Aucune synchronisation distante :
 * les données restent dans le stockage local de ce navigateur.
 */
export function getProjectMemory(ownerId?: string | null, projectId = 'default'): ProjectMemory {
  const key = projectMemoryStorageKey(ownerId, projectId);
  const existing = memoryInstances.get(key);
  if (existing) return existing;
  const created = new ProjectMemory({ ownerId, projectId });
  memoryInstances.set(key, created);
  return created;
}

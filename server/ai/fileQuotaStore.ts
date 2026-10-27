/**
 * Persistance disque des compteurs de budget (quotas IA, plafonds et dépense média, appels directs).
 *
 * Sans Firestore (cas Hostinger par défaut), les compteurs étaient perdus à chaque redémarrage : un redémarrage
 * remettait à zéro le budget du jour. Ils sont désormais écrits dans `.data/quotas/counters.json` (dossier persistant
 * déjà utilisé par les comptes), écriture atomique (fichier temporaire + rename), droits 0600, écritures coalescées.
 * Les compteurs journaliers de plus de 3 jours sont purgés ; les réglages (plafonds, sans date) sont conservés.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Counter, QuotaStore } from './quota';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const KEEP_DAYS = 3;

export function defaultQuotaDir(env: NodeJS.ProcessEnv = process.env): string {
  return env.QUOTA_DATA_DIR?.trim() || path.join(process.cwd(), '.data', 'quotas');
}

export class FileQuotaStore implements QuotaStore {
  readonly kind = 'memory' as const; // « mémoire » côté sémantique de source : pas de Firestore ; la persistance disque est transparente.
  private data = new Map<string, Counter>();
  private loaded = false;
  private writing: Promise<void> | null = null;
  private dirty = false;
  private readonly file: string;

  constructor(private readonly dir: string, private readonly now: () => number = Date.now) {
    this.file = path.join(dir, 'counters.json');
  }

  private ensureLoaded(): void {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, Counter>;
      const cutoff = new Date(this.now() - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
      for (const [id, c] of Object.entries(parsed)) {
        if (!c || typeof c !== 'object') continue;
        let day = '';
        try { day = decodeURIComponent(id).split('/').pop() || ''; } catch { /* identifiant illisible : conservé */ }
        if (DAY_RE.test(day) && day < cutoff) continue;
        this.data.set(id, {
          calls: Number(c.calls) || 0,
          promptTokens: Number(c.promptTokens) || 0,
          completionTokens: Number(c.completionTokens) || 0,
          costEur: Number(c.costEur) || 0,
          blockedUntilMs: Number(c.blockedUntilMs) || 0,
          ...(c.remaining !== undefined && Number.isFinite(Number(c.remaining)) ? { remaining: Number(c.remaining) } : {}),
        });
      }
    } catch (e: any) {
      if (e?.code !== 'ENOENT') {
        // Fichier illisible : on le met de côté (jamais écrasé en silence) et on repart d'un état vide.
        try { fs.renameSync(this.file, `${this.file}.corrupt-${this.now()}`); } catch { /* ignoré */ }
        console.warn('[quota-file] fichier de compteurs illisible : mis de côté, compteurs remis à zéro.');
      }
    }
  }

  async load(docId: string): Promise<Counter | null> {
    this.ensureLoaded();
    const c = this.data.get(docId);
    return c ? { ...c } : null;
  }

  async save(docId: string, counter: Counter): Promise<void> {
    this.ensureLoaded();
    this.data.set(docId, { ...counter });
    await this.flush();
  }

  /** Écritures coalescées : une seule écriture en vol, un seul rattrapage si des sauvegardes arrivent entre-temps. */
  private flush(): Promise<void> {
    this.dirty = true;
    if (this.writing) return this.writing;
    this.writing = (async () => {
      try {
        while (this.dirty) {
          this.dirty = false;
          await fs.promises.mkdir(this.dir, { recursive: true, mode: 0o700 });
          const tmp = `${this.file}.${process.pid}.tmp`;
          await fs.promises.writeFile(tmp, JSON.stringify(Object.fromEntries(this.data)), { mode: 0o600 });
          await fs.promises.rename(tmp, this.file);
        }
      } finally {
        this.writing = null;
      }
    })();
    return this.writing;
  }
}

const shared = new Map<string, FileQuotaStore>();
/** Une seule instance par dossier : quotas IA, garde de coût et garde d'appels directs partagent le même fichier sans s'écraser. */
export function sharedFileQuotaStore(dir: string): FileQuotaStore {
  let s = shared.get(dir);
  if (!s) { s = new FileQuotaStore(dir); shared.set(dir, s); }
  return s;
}

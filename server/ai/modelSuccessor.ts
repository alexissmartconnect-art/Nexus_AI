/**
 * Remplacement automatique d'un modèle retiré/renommé (404, model_not_found, deprecated, decommissioned).
 *
 * Ordre : (1) table statique DEAD_MODEL_REDIRECTS ; (2) successeur de la MÊME FAMILLE présent dans le catalogue
 * vivant du fournisseur (/models de la clé de l'utilisateur) : version supérieure, jamais un instantané daté,
 * jamais un alias « preview/latest » risqué si le modèle d'origine n'en était pas un.
 */
import { redirectDeadModel } from '../../src/lib/modelDefaults';

const SNAPSHOT = /(?:-|@)(?:\d{4}-\d{2}-\d{2}|\d{8}|\d{6}|\d{4})$/;
const RISKY = /(?:^|[-/])(?:preview|exp|experimental|beta|latest|alpha)(?:[-:]|$)/i;

/** « gemini-2.5-flash » → « gemini-#-flash » ; permet de comparer des générations différentes d'une même famille. */
export function modelFamily(id: string): string {
  return id
    .toLowerCase()
    .replace(/^models\//, '')
    .replace(/:free$/, '')
    .replace(/\d+(?:\.\d+)*/g, '#');
}

export function modelVersion(id: string): number[] {
  const m = id.toLowerCase().replace(SNAPSHOT, '').match(/\d+(?:\.\d+)*/g) ?? [];
  return m.flatMap((chunk) => chunk.split('.').map(Number));
}

function compareVersions(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

export interface SuccessorResult {
  model: string;
  source: 'static-redirect' | 'live-catalog' | 'provider-recommendation';
}

/** Cherche un successeur ; `live` = identifiants renvoyés par le /models du fournisseur (ou null si indisponible). */
export function findSuccessor(deadModel: string, live: readonly string[] | null | undefined, opts: { exclude?: ReadonlySet<string> } = {}): SuccessorResult | null {
  const exclude = opts.exclude ?? new Set<string>();
  const dead = String(deadModel || '').trim();
  if (!dead) return null;
  const redirected = redirectDeadModel(dead);
  if (redirected && redirected.toLowerCase() !== dead.toLowerCase() && !exclude.has(redirected)) {
    return { model: redirected, source: 'static-redirect' };
  }
  if (!live?.length) return null;
  const liveSet = new Set(live.map((m) => m.toLowerCase()));
  const family = modelFamily(dead);
  const deadVersion = modelVersion(dead);
  const deadRisky = RISKY.test(dead);
  const candidates = live
    .filter((id) => id.toLowerCase() !== dead.toLowerCase() && !exclude.has(id))
    .filter((id) => modelFamily(id) === family)
    .filter((id) => !SNAPSHOT.test(id))
    .filter((id) => deadRisky || !RISKY.test(id))
    .filter((id) => compareVersions(modelVersion(id), deadVersion) > 0);
  if (!candidates.length) {
    // Le modèle a simplement été renommé : même identifiant sans suffixe d'instantané présent dans le catalogue.
    const stripped = dead.replace(SNAPSHOT, '');
    if (stripped !== dead && liveSet.has(stripped.toLowerCase()) && !exclude.has(stripped)) return { model: stripped, source: 'live-catalog' };
    return null;
  }
  candidates.sort((a, b) => compareVersions(modelVersion(b), modelVersion(a)));
  return { model: candidates[0], source: 'live-catalog' };
}

/** Message français affiché dans l'historique des bascules. */
export function successorNotice(provider: string, dead: string, s: SuccessorResult): string {
  return `Modèle « ${dead} » introuvable, retiré ou déprécié chez ${provider} : bascule automatique vers « ${s.model} » (${s.source === 'live-catalog' ? 'catalogue vivant' : s.source === 'provider-recommendation' ? 'modèle recommandé par le fournisseur' : 'table de remplacement'}). Pause de 6 h sur l’ancien modèle.`;
}

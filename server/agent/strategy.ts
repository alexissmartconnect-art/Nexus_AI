/**
 * Stratégie du mini-agent : à partir du niveau de complexité et des SEULES clés de l'utilisateur connecté,
 * choisit un mode (simple / duo / trio) et un modèle par rôle d'après un classement qualité/prix explicite.
 *
 * Règles non négociables :
 *  - l'EXÉCUTANT (boucle d'outils, rédaction) est toujours gratuit ;
 *  - un modèle payant (DeepSeek/Kimi via OpenRouter, DeepSeek direct) ne peut tenir que le rôle de PLANIFICATEUR ou de
 *    RELECTEUR, niveau ≥ 2, avec la clé de l'utilisateur, et seulement quand `paidAllowed` (plafonds + confirmation) ;
 *  - rôles = modèles DISTINCTS ; sinon dégradation trio → duo → simple (jamais un relecteur identique à l'exécutant) ;
 *  - un modèle payant n'est préféré à un gratuit que s'il le dépasse d'au moins PAID_MARGIN points pour ce rôle.
 */
import { DEEPSEEK_DIRECT_FLASH, DEEPSEEK_DIRECT_PRO, OPENROUTER_DEEPSEEK_FLASH, OPENROUTER_DEEPSEEK_PRO, OPENROUTER_KIMI } from '../../src/lib/modelDefaults';
import type { StrategyMode } from './types';
import type { Level } from './complexity';

export type Role = 'planner' | 'executor' | 'reviewer';

/** Écart minimal de score pour préférer un modèle payant à un modèle gratuit sur un rôle. */
export const PAID_MARGIN = 1;
/** Seuls ces rôles peuvent être payants : l'exécutant boucle, donc reste gratuit. */
export const PAID_ROLES: readonly Role[] = ['planner', 'reviewer'];

export interface FreeEntry {
  id: string;
  provider: 'gemini' | 'groq' | 'qwen' | 'mistral' | 'openrouter' | 'agnes';
  display: string;
  scores: Record<Role, number>;
}

/** Gratuits (modèle = défaut du fournisseur côté orchestrateur, toujours à jour). Ordre = départage à score égal. */
export const FREE_RANKING: readonly FreeEntry[] = [
  { id: 'gemini', provider: 'gemini', display: 'Gemini Flash', scores: { planner: 7, executor: 8, reviewer: 7 } },
  { id: 'groq', provider: 'groq', display: 'Groq', scores: { planner: 7, executor: 7, reviewer: 7 } },
  { id: 'qwen', provider: 'qwen', display: 'Qwen', scores: { planner: 6, executor: 7, reviewer: 6 } },
  { id: 'mistral', provider: 'mistral', display: 'Mistral', scores: { planner: 5, executor: 6, reviewer: 5 } },
  { id: 'openrouter', provider: 'openrouter', display: 'OpenRouter gratuit', scores: { planner: 5, executor: 5, reviewer: 5 } },
  { id: 'agnes', provider: 'agnes', display: 'Agnes', scores: { planner: 4, executor: 5, reviewer: 4 } },
];

export interface PaidEntry {
  id: string;
  display: string;
  /** Identifiant OpenRouter ; `direct` = identifiant chez le fournisseur direct quand il existe. */
  openrouterModel: string;
  directModel?: string;
  /** Niveau minimal d'usage. */
  minLevel: Level;
  scores: Record<Role, number>;
  /** $ par million de tokens (relevé du catalogue OpenRouter). */
  usdPerMIn: number;
  usdPerMOut: number;
}

/** Payants très bon marché. Prix : snapshot du catalogue OpenRouter (voir tests/agent/agentStrategy.test.ts). */
export const PAID_RANKING: readonly PaidEntry[] = [
  { id: 'deepseek-pro', display: 'DeepSeek V4 Pro', openrouterModel: OPENROUTER_DEEPSEEK_PRO, directModel: DEEPSEEK_DIRECT_PRO, minLevel: 3, scores: { planner: 10, executor: 9, reviewer: 10 }, usdPerMIn: 0.9, usdPerMOut: 1.5 },
  { id: 'deepseek-flash', display: 'DeepSeek V4.1 Flash', openrouterModel: OPENROUTER_DEEPSEEK_FLASH, directModel: DEEPSEEK_DIRECT_FLASH, minLevel: 2, scores: { planner: 9, executor: 8, reviewer: 9 }, usdPerMIn: 0.02, usdPerMOut: 1.0 },
  { id: 'kimi', display: 'Kimi K2.5', openrouterModel: OPENROUTER_KIMI, minLevel: 2, scores: { planner: 8, executor: 8, reviewer: 8 }, usdPerMIn: 0.5, usdPerMOut: 2.5 },
];

export interface PaidKeys { openrouter?: boolean; deepseek?: boolean }

export interface RoleAssignment {
  role: Role;
  /** `cascade` = cascade gratuite habituelle (niveau 1), sinon identifiant du modèle. */
  id: string;
  provider?: string;
  model?: string;
  paid: boolean;
  display: string;
  usdPerMIn?: number;
  usdPerMOut?: number;
}

export interface StrategyPlan {
  /** Niveau demandé par le classifieur. */
  targetLevel: Level;
  mode: StrategyMode;
  label: string;
  roles: Partial<Record<Role, RoleAssignment>>;
  paid: boolean;
  degradedFrom?: StrategyMode;
}

export interface PlanInput {
  level: Level;
  /** Fournisseurs gratuits pour lesquels l'utilisateur a une clé. */
  available: string[];
  paidKeys?: PaidKeys;
  /** Vrai seulement si plafonds > 0 ; la confirmation utilisateur est demandée par le runner avant tout appel payant. */
  paidAllowed?: boolean;
  /** Identifiants de modèles écartés (en échec pendant la run). */
  exclude?: Iterable<string>;
}

export const MODE_LABEL: Record<StrategyMode, string> = {
  simple: 'Mode simple gratuit',
  duo: 'Duo de modèles',
  trio: 'Trio de modèles',
};

export function modeOf(level: Level): StrategyMode {
  return level === 3 ? 'trio' : level === 2 ? 'duo' : 'simple';
}

function paidAssignment(e: PaidEntry, keys: PaidKeys, role: Role): RoleAssignment | null {
  if (keys.deepseek && e.directModel) {
    return { role, id: `${e.id}:direct`, provider: 'deepseek', model: e.directModel, paid: true, display: e.display, usdPerMIn: e.usdPerMIn, usdPerMOut: e.usdPerMOut };
  }
  if (keys.openrouter) {
    return { role, id: e.id, provider: 'openrouter', model: e.openrouterModel, paid: true, display: `${e.display} (OpenRouter)`, usdPerMIn: e.usdPerMIn, usdPerMOut: e.usdPerMOut };
  }
  return null;
}

function freeAssignment(e: FreeEntry, role: Role): RoleAssignment {
  return { role, id: e.id, provider: e.provider, paid: false, display: e.display };
}

interface Scored { a: RoleAssignment; score: number; price: number }

/** Candidats triés (meilleur d'abord) pour un rôle ; c'est CET ordre que la table de préférences expose. */
function candidatesForRole(role: Role, level: Level, input: PlanInput, used: Set<string>): Scored[] {
  const excluded = new Set(input.exclude ?? []);
  const free: Scored[] = FREE_RANKING.filter((e) => input.available.includes(e.provider) && !excluded.has(e.id) && !used.has(e.id)).map((e, i) => ({ a: freeAssignment(e, role), score: e.scores[role], price: 0 - i * 1e-3 }));
  const out = [...free];
  if (input.paidAllowed && PAID_ROLES.includes(role) && level >= 2) {
    for (const e of PAID_RANKING) {
      if (e.minLevel > level) continue;
      const a = paidAssignment(e, input.paidKeys ?? {}, role);
      if (!a || excluded.has(a.id) || excluded.has(e.id) || used.has(e.id)) continue;
      out.push({ a, score: e.scores[role], price: e.usdPerMIn * 4 + e.usdPerMOut });
    }
  }
  return out;
}

/** Choix d'un rôle : meilleur gratuit, sauf si un payant le dépasse d'au moins PAID_MARGIN (ou si aucun gratuit). */
function pickForRole(role: Role, level: Level, input: PlanInput, used: Set<string>): RoleAssignment | null {
  const all = candidatesForRole(role, level, input, used);
  const free = all.filter((c) => !c.a.paid).sort((x, y) => y.score - x.score || y.price - x.price);
  const paid = all.filter((c) => c.a.paid).sort((x, y) => y.score - x.score || x.price - y.price);
  const bestFree = free[0];
  const bestPaid = paid[0];
  if (bestPaid && (!bestFree || bestPaid.score >= bestFree.score + PAID_MARGIN)) return bestPaid.a;
  return bestFree?.a ?? null;
}

export function planStrategy(input: PlanInput): StrategyPlan {
  const target = input.level;
  const simple = (degradedFrom?: StrategyMode): StrategyPlan => ({
    targetLevel: target,
    mode: 'simple',
    label: MODE_LABEL.simple,
    roles: { executor: { role: 'executor', id: 'cascade', paid: false, display: 'Cascade gratuite' } },
    paid: false,
    ...(degradedFrom ? { degradedFrom } : {}),
  });
  if (target === 1) return simple();

  const used = new Set<string>();
  const roles: Partial<Record<Role, RoleAssignment>> = {};
  const executor = pickForRole('executor', target, { ...input, paidAllowed: false }, used);
  if (!executor) return simple(modeOf(target));
  roles.executor = executor;
  used.add(executor.id);
  const reviewer = pickForRole('reviewer', target, input, used);
  if (!reviewer) return simple(modeOf(target));
  roles.reviewer = reviewer;
  used.add(reviewer.id.replace(/:direct$/, ''));
  let planner: RoleAssignment | null = null;
  if (target === 3) {
    planner = pickForRole('planner', target, input, used);
    if (planner) roles.planner = planner;
  }
  const mode: StrategyMode = target === 3 && planner ? 'trio' : 'duo';
  const paid = Object.values(roles).some((r) => r?.paid);
  const wanted = modeOf(target);
  return { targetLevel: target, mode, label: MODE_LABEL[mode], roles, paid, ...(mode !== wanted ? { degradedFrom: wanted } : {}) };
}

/** Table de préférences par niveau et rôle (ordre décroissant), exposée pour l'audit, les tests et le rapport. */
export function preferenceTable(opts: { available: string[]; paidKeys: PaidKeys }): Record<2 | 3, Record<Role, string[]>> {
  const build = (level: Level, role: Role): string[] => {
    const input: PlanInput = { level, available: opts.available, paidKeys: opts.paidKeys, paidAllowed: true };
    const all = candidatesForRole(role, level, input, new Set());
    return all.sort((x, y) => y.score - x.score || x.price - y.price).map((c) => c.a.id);
  };
  const lv = (l: Level) => ({ planner: build(l, 'planner'), executor: build(l, 'executor').filter((id) => !PAID_RANKING.some((p) => id.startsWith(p.id))), reviewer: build(l, 'reviewer') });
  return { 2: lv(2), 3: lv(3) };
}

/** Coût pessimiste (€, 1 $ = 1 €) d'un appel payant : ~3 caractères/token en entrée, sortie au maximum. */
export function estimateRoleEur(a: RoleAssignment, promptChars: number, maxOutputTokens: number): number {
  if (!a.paid || a.usdPerMIn === undefined || a.usdPerMOut === undefined) return 0;
  const inTok = Math.ceil(promptChars / 3);
  // Les modèles à raisonnement consomment aussi des tokens de réflexion : marge ×2 sur la sortie.
  return (inTok * a.usdPerMIn + maxOutputTokens * 2 * a.usdPerMOut) / 1_000_000;
}

export function describeRoles(plan: StrategyPlan): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [r, a] of Object.entries(plan.roles)) if (a) out[r] = a.paid ? `${a.display} (payant plafonné)` : a.display;
  return out;
}

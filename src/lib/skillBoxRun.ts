/**
 * Boîte à skills — lancer un skill.
 *
 * Un seul chemin : le routeur unique (`nexus_route_request`, voir toolRouting.ts).
 *  - cible « Chat » : la consigne remplie part dans le chat ;
 *  - cible « Usine Web » : l'onglet Créer s'ouvre, consigne pré-remplie, rien n'est généré sans clic ;
 *  - autre outil : l'outil s'ouvre et la consigne est copiée (les outils n'ont pas encore de champ pré-rempli).
 * Coûts : un skill qui impose un modèle payant demande une confirmation avec une estimation « ≈ ».
 * Les outils média gardent leur propre devis « ≈ » et leur propre confirmation avant toute dépense.
 */
import { displayCostEur } from './pricing';
import { describeTarget, fillVariables, extractVariables, missingVariables, skillRouteRequest, type SkillBoxItem } from './skillBoxCore';
import { requestRoute, type RouteRequest } from './toolRouting';

export interface SkillCostNotice {
  needsConfirm: boolean;
  /** Phrase affichée avant de lancer. */
  text: string;
}

export type SkillUsePlan =
  | { status: 'missing'; missing: string[] }
  | { status: 'ready'; prompt: string; route: RouteRequest; copyPrompt: boolean; cost: SkillCostNotice | null; targetLabel: string };

/** Estimation volontairement large (≈ 1 500 tokens en entrée, 1 500 en sortie) : toujours présentée avec « ≈ ». */
export function skillCostNotice(skill: Pick<SkillBoxItem, 'target' | 'modelId'>): SkillCostNotice | null {
  if (skill.target.type !== 'chat' || !skill.modelId) return null;
  const eur = displayCostEur(skill.modelId, 1500, 1500);
  if (eur === 0) return null;
  if (eur === undefined) return { needsConfirm: true, text: `Ce skill utilise le modèle « ${skill.modelId} » dont le coût n’est pas connu. Lancer quand même ?` };
  const shown = eur < 0.01 ? '< 0,01 €' : `≈ ${eur.toFixed(2).replace('.', ',')} €`;
  return { needsConfirm: true, text: `Ce skill utilise le modèle payant « ${skill.modelId} » : ${shown} pour cette utilisation (estimation). Lancer ?` };
}

export function planSkillUse(skill: SkillBoxItem, values: Record<string, string>, opts: { keepConversation?: boolean } = {}): SkillUsePlan {
  const missing = missingVariables(skill.instruction, values);
  if (missing.length) return { status: 'missing', missing };
  const prompt = fillVariables(skill.instruction, values);
  return {
    status: 'ready',
    prompt,
    route: skillRouteRequest(skill.target, prompt, skill.modelId, Boolean(opts.keepConversation)),
    copyPrompt: skill.target.type === 'tab',
    cost: skillCostNotice(skill),
    targetLabel: describeTarget(skill.target),
  };
}

export interface SkillUseDeps {
  route?: (req: RouteRequest) => boolean;
  copy?: (text: string) => Promise<boolean> | boolean;
  confirm?: (text: string) => Promise<boolean> | boolean;
  markUsed?: (id: string) => Promise<void> | void;
}

export type SkillUseOutcome =
  | { status: 'missing'; missing: string[] }
  | { status: 'cancelled' }
  | { status: 'done'; route: RouteRequest; copied: boolean; targetLabel: string };

export async function useSkill(skill: SkillBoxItem, values: Record<string, string>, deps: SkillUseDeps = {}, opts: { keepConversation?: boolean } = {}): Promise<SkillUseOutcome> {
  const plan = planSkillUse(skill, values, opts);
  if (plan.status === 'missing') return plan;
  if (plan.cost?.needsConfirm && !(await (deps.confirm ?? (() => false))(plan.cost.text))) return { status: 'cancelled' };
  let copied = false;
  if (plan.copyPrompt && deps.copy) {
    try { copied = Boolean(await deps.copy(plan.prompt)); } catch { copied = false; }
  }
  (deps.route ?? ((r: RouteRequest) => requestRoute(r)))(plan.route);
  try { await deps.markUsed?.(skill.id); } catch { /* le compteur n'est pas bloquant */ }
  return { status: 'done', route: plan.route, copied, targetLabel: plan.targetLabel };
}

export { extractVariables };

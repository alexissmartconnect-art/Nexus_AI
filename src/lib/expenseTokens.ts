import type { ExpenseRecord } from '../types';

const fr = (n: number) => n.toLocaleString('fr-FR');

/**
 * Ligne « jetons » d'une dépense du journal Coûts. Uniquement les chiffres renvoyés par le fournisseur ;
 * « tokens non communiqués » quand il n'a rien renvoyé (jamais d'estimation présentée comme une mesure).
 */
export function formatExpenseTokens(e: ExpenseRecord): string {
  if (e.tokensReported === false) return '• tokens non communiqués';
  const parts: string[] = [];
  const total = e.tokens ?? (e.tokensIn !== undefined || e.tokensOut !== undefined ? (e.tokensIn ?? 0) + (e.tokensOut ?? 0) : undefined);
  if (total !== undefined && total > 0) parts.push(`${fr(total)} tokens`);
  if (e.tokensIn !== undefined || e.tokensOut !== undefined) {
    const detail = [`entrée ${fr(e.tokensIn ?? 0)}`, `sortie ${fr(e.tokensOut ?? 0)}`];
    if (e.tokensThoughts) detail.push(`dont réflexion ${fr(e.tokensThoughts)}`);
    parts.push(`(${detail.join(' · ')})`);
  }
  if (e.officialCostEur !== undefined) {
    parts.push(`≈ ${e.officialCostEur.toFixed(5)} € au tarif payant officiel (gratuit sur le palier gratuit)`);
  }
  return parts.length ? `• ${parts.join(' ')}` : '';
}

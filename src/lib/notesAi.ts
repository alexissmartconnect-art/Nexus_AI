/** Options de modèle de l'écran Notes (uniquement des modèles vivants) et message d'erreur visible. */
export interface NotesModelOption {
  value: string;
  label: string;
  free: boolean;
}

export const NOTES_MODEL_OPTIONS: NotesModelOption[] = [
  { value: 'auto', label: '✨ Auto-Routeur (gratuit d\'abord)', free: true },
  { value: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (gratuit)', free: true },
  { value: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash (gratuit)', free: true },
  { value: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B via Groq (gratuit)', free: true },
  { value: 'openrouter/openai/gpt-4o-mini', label: 'GPT-4o Mini (payant)', free: false },
  { value: 'openrouter/anthropic/claude-sonnet-4.5', label: 'Claude Sonnet 4.5 (payant)', free: false },
  { value: 'openrouter/deepseek/deepseek-chat', label: 'DeepSeek Chat (payant)', free: false },
];

/** Message lisible pour l'utilisateur : jamais un échec silencieux. */
export function describeNotesAiError(err: unknown): string {
  const raw = String((err as any)?.message ?? err ?? '').trim();
  if (/402|crédit|credit|prepay|billing/i.test(raw)) return `Assistant IA indisponible : crédit épuisé chez le fournisseur. ${raw.slice(0, 160)}`;
  if (/429|quota|rate|trop de requêtes|resource_exhausted/i.test(raw)) return `Assistant IA saturé (quota gratuit atteint). Réessayez dans une minute ou changez de modèle. ${raw.slice(0, 160)}`;
  if (/401|403|clé|key|api[_ ]?key/i.test(raw)) return `Assistant IA : clé API manquante ou refusée. Vérifiez le Coffre API. ${raw.slice(0, 160)}`;
  if (/délai|timeout|timed out|abort/i.test(raw)) return 'Assistant IA : délai dépassé. Réessayez ou choisissez un autre modèle.';
  return raw ? `Assistant IA : échec — ${raw.slice(0, 240)}` : 'Assistant IA : échec sans détail. Réessayez.';
}

export const NOTES_EMPTY_RESULT_MESSAGE = "Assistant IA : le modèle n'a renvoyé aucun texte. Réessayez ou changez de modèle.";

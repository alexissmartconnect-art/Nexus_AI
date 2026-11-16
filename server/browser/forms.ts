/**
 * Formulaires du navigateur interne : description des formulaires d'une page, plan de remplissage
 * et brouillon multi-étapes.
 *
 * PRINCIPE DE SÉCURITÉ : remplir un champ n'envoie rien. Seuls les contrôles qui déclenchent un
 * ENVOI (bouton d'envoi, Entrée dans un formulaire, bouton final « payer/envoyer/commander »)
 * exigent une confirmation explicite de l'utilisateur. Les champs de mot de passe, de paiement et
 * les champs de fichier ne sont JAMAIS remplis, ni même lus par l'agent.
 */

export type FormFieldKind =
  | 'text'
  | 'email'
  | 'tel'
  | 'url'
  | 'number'
  | 'date'
  | 'search'
  | 'textarea'
  | 'select'
  | 'checkbox'
  | 'radio'
  | 'password'
  | 'file'
  | 'other';

export interface FormFieldDescriptor {
  ref: number;
  name?: string;
  id?: string;
  label: string;
  placeholder?: string;
  kind: FormFieldKind;
  type: string;
  required: boolean;
  /** true si le champ contient déjà quelque chose (jamais la valeur elle-même). */
  filled: boolean;
  valueLength?: number;
  options?: string[];
  autocomplete?: string;
  /** 'password' | 'payment' | 'file' : jamais rempli automatiquement. */
  sensitive?: 'password' | 'payment' | 'file';
}

export interface FormSubmitControl {
  ref: number;
  label: string;
  /** true : le libellé annonce une action à effet de bord (envoyer, payer, commander…). */
  risky: boolean;
  /** true : le libellé annonce une étape intermédiaire (suivant, continuer…). */
  step: boolean;
}

export interface FormDescriptor {
  index: number;
  name?: string;
  action?: string;
  method: string;
  /** Formulaire implicite (champs sans <form>, interfaces SPA). */
  orphan?: boolean;
  fields: FormFieldDescriptor[];
  submit: FormSubmitControl[];
  hasFileInput: boolean;
}

export interface FormSurvey {
  url: string;
  title: string;
  forms: FormDescriptor[];
  capturedAt: string;
}

/** Contrôle qui vient d'être cliqué et qui enverrait le formulaire. */
export interface SubmitTarget {
  submit: boolean;
  label: string;
  formIndex: number;
  formAction?: string;
  /** Libellé à effet de bord (payer, envoyer, commander…). */
  risky: boolean;
  /** Libellé d'étape (suivant, continuer…). */
  step: boolean;
}

export interface PendingSubmit {
  id: string;
  createdAt: number;
  expiresAt: number;
  /** Action exactement rejouée si l'utilisateur approuve. */
  action: Record<string, unknown>;
  targetLabel: string;
  /** true : action engageante (envoi, paiement, engagement) — le brouillon est effacé après approbation. */
  risky?: boolean;
  formIndex?: number;
  formAction?: string;
  /** Champs du brouillon, valeurs tronquées pour l'affichage de vérification. */
  fields: Array<{ label: string; value: string }>;
  warning?: string;
}

export interface DraftEntry {
  key: string;
  label: string;
  value: string;
  at: number;
}

export const MAX_DRAFT_ENTRIES = 40;
export const MAX_FIELD_VALUE = 400;
export const MAX_PENDING_MS = 2 * 60_000;
export const SUBMIT_RISKY_RE =
  /envoyer|envoyez|valider|soumettre|submit|send|payer|paiement|commander|acheter|r[ée]server|confirmer|confirm|pay|buy|order|checkout|sign ?up|inscrire|postuler|apply/i;
export const SUBMIT_STEP_RE = /suivant|suivante|continuer|continue|next|›|»|étape|etape/i;

const SENSITIVE_NAME_RE = /pass(word)?|mot ?de ?passe|cvv|cvc|card|credit|iban|bic|sepa|expir|security ?code|otp|2fa|code de s[ée]curit[ée]/i;

/** Normalise un libellé pour comparer clés et champs (accents, casse, ponctuation). */
export function normalizeKey(value: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Un champ ne doit jamais être rempli automatiquement. */
export function isSensitiveField(field: Pick<FormFieldDescriptor, 'kind' | 'type' | 'name' | 'label' | 'autocomplete'>): boolean {
  if (field.kind === 'password' || field.kind === 'file') return true;
  if (field.type === 'password' || field.type === 'file') return true;
  const autocomplete = String(field.autocomplete || '').toLowerCase();
  if (autocomplete.startsWith('cc-') || autocomplete.includes('one-time-code')) return true;
  return SENSITIVE_NAME_RE.test(`${field.name || ''} ${field.label || ''}`);
}

/** Alias utilisables pour associer une valeur du brouillon à un champ. */
export function fieldAliases(field: FormFieldDescriptor): string[] {
  return [field.name, field.label, field.placeholder, field.id]
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    .map(normalizeKey)
    .filter((value) => value.length > 0);
}

export interface ValueMatch {
  key: string;
  value: string;
}

/**
 * Retrouve la valeur à utiliser pour un champ : nom exact, puis alias normalisé, puis inclusion
 * (au moins 3 caractères, pour tolérer « Nom » ↔ « nom_famille »).
 */
export function matchFieldValue(field: FormFieldDescriptor, values: Record<string, string>): ValueMatch | null {
  const direct = field.name ? values[field.name] : undefined;
  if (typeof direct === 'string') return { key: field.name as string, value: direct };
  const normalizedValues = new Map<string, { key: string; value: string }>();
  for (const [key, value] of Object.entries(values)) if (typeof value === 'string') normalizedValues.set(normalizeKey(key), { key, value });

  for (const alias of fieldAliases(field)) {
    const exact = normalizedValues.get(alias);
    if (exact) return exact;
  }
  for (const alias of fieldAliases(field)) {
    if (alias.length < 3) continue;
    for (const [normalized, entry] of normalizedValues) {
      if (normalized.length < 3) continue;
      if (alias.includes(normalized) || normalized.includes(alias)) return entry;
    }
  }
  return null;
}

export interface FillAssignment {
  field: FormFieldDescriptor;
  key: string;
  value: string;
  /** Action à exécuter dans la page. */
  action: 'type' | 'select' | 'check' | 'radio';
  /** Valeur réellement saisie (option réelle pour une liste). */
  applied: string;
}

export interface FillSkip {
  label: string;
  reason: string;
}

export interface FillPlan {
  formIndex?: number;
  assignments: FillAssignment[];
  skipped: FillSkip[];
  unmatchedKeys: string[];
}

const truthy = (value: string): boolean => /^(1|true|oui|yes|on|coch[ée]|checked)$/i.test(value.trim());
const falsy = (value: string): boolean => /^(0|false|non|no|off|d[ée]coch[ée]|unchecked)$/i.test(value.trim());

/**
 * Construit le plan de remplissage sans toucher à la page. Aucun champ sensible, aucun fichier,
 * aucune option inexistante n'est « rempli » par approximation : le motif est explicite.
 */
export function planFill(survey: FormSurvey, values: Record<string, string>, opts: { formIndex?: number } = {}): FillPlan {
  const plan: FillPlan = { ...(opts.formIndex === undefined ? {} : { formIndex: opts.formIndex }), assignments: [], skipped: [], unmatchedKeys: [] };
  const usedKeys = new Set<string>();
  const forms = opts.formIndex === undefined ? survey.forms : survey.forms.filter((form) => form.index === opts.formIndex);
  const safeValues: Record<string, string> = {};
  for (const [key, value] of Object.entries(values || {})) {
    if (typeof value === 'string' && value.length <= MAX_FIELD_VALUE * 4) safeValues[key] = value.slice(0, MAX_FIELD_VALUE);
  }

  for (const form of forms) {
    for (const field of form.fields) {
      if (isSensitiveField(field)) {
        if (field.kind !== 'other') {
          plan.skipped.push({ label: field.label || field.name || `champ ${field.ref}`, reason: 'Champ protégé (mot de passe, paiement ou fichier) : jamais rempli automatiquement.' });
        }
        continue;
      }
      const match = matchFieldValue(field, safeValues);
      if (!match) continue;
      usedKeys.add(match.key);

      if (field.kind === 'select') {
        const wanted = normalizeKey(match.value);
        const option = (field.options || []).find((candidate) => normalizeKey(candidate) === wanted || normalizeKey(candidate).includes(wanted));
        if (!option) {
          plan.skipped.push({ label: field.label || field.name || 'liste', reason: `Option « ${match.value.slice(0, 40)} » absente de la liste.` });
          continue;
        }
        plan.assignments.push({ field, key: match.key, value: match.value, applied: option, action: 'select' });
        continue;
      }
      if (field.kind === 'checkbox' || field.kind === 'radio') {
        const desired = truthy(match.value);
        if (!desired && !falsy(match.value) && field.kind === 'radio') {
          // Pour un radio, la valeur est le libellé de l'option à cocher.
          plan.assignments.push({ field, key: match.key, value: match.value, applied: match.value, action: 'radio' });
          continue;
        }
        plan.assignments.push({ field, key: match.key, value: match.value, applied: desired ? 'true' : 'false', action: 'check' });
        continue;
      }
      if (field.kind === 'file') {
        plan.skipped.push({ label: field.label || 'fichier', reason: 'Aucun envoi de fichier n’est possible depuis le navigateur interne.' });
        continue;
      }
      plan.assignments.push({ field, key: match.key, value: match.value, applied: match.value, action: 'type' });
    }
  }

  plan.unmatchedKeys = Object.keys(safeValues).filter((key) => !usedKeys.has(key));
  return plan;
}

/** Résumé lisible d'un plan pour l'interface et l'agent. */
export function describePlan(plan: FillPlan): string {
  const filled = plan.assignments.map((assignment) => assignment.field.label || assignment.field.name || `champ ${assignment.field.ref}`);
  const skipped = plan.skipped.map((entry) => `${entry.label} (${entry.reason})`);
  return [
    filled.length ? `${filled.length} champ(s) rempli(s) : ${filled.slice(0, 8).join(', ')}` : 'Aucun champ rempli.',
    skipped.length ? `Ignoré : ${skipped.slice(0, 5).join(' ; ')}` : '',
    plan.unmatchedKeys.length ? `Clés sans champ correspondant : ${plan.unmatchedKeys.slice(0, 6).join(', ')}` : '',
  ].filter(Boolean).join(' · ');
}

/** Valeur affichée dans la confirmation : tronquée, sans secret (ils ne sont jamais collectés). */
export function previewValue(value: string): string {
  const text = String(value || '');
  return text.length > 120 ? `${text.slice(0, 117)}…` : text;
}

/** Brouillon multi-étapes : conserve les valeurs saisies pour les étapes suivantes. */
export class FormDraft {
  private entries = new Map<string, DraftEntry>();
  private now: () => number;

  constructor(opts: { now?: () => number } = {}) {
    this.now = opts.now ?? Date.now;
  }

  get size(): number {
    return this.entries.size;
  }

  set(key: string, label: string, value: string): void {
    const normalized = normalizeKey(key) || `champ ${this.entries.size + 1}`;
    if (!value) {
      this.entries.delete(normalized);
      return;
    }
    if (!this.entries.has(normalized) && this.entries.size >= MAX_DRAFT_ENTRIES) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    this.entries.set(normalized, { key: normalized, label: label.slice(0, 120), value: value.slice(0, MAX_FIELD_VALUE), at: this.now() });
  }

  /** Valeurs indexées par libellé ET par nom d'origine (pour remettre le brouillon dans planFill). */
  values(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const entry of this.entries.values()) { out[entry.key] = entry.value; out[entry.label] = entry.value; }
    return out;
  }

  list(): DraftEntry[] {
    return [...this.entries.values()].map((entry) => ({ ...entry, value: previewValue(entry.value) }));
  }

  clear(): void {
    this.entries.clear();
  }
}

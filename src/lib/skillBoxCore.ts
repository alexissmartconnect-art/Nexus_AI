/**
 * BOÎTE À SKILLS — noyau pur (aucun accès réseau, disque ni DOM) partagé par le navigateur et le serveur.
 *
 * Un skill = une consigne réutilisable tirée d'une demande qui a bien marché : nom, description,
 * consigne (avec des variables {sujet}), outil cible, modèle et réglages utiles.
 * Règles :
 *  - Aucune clé ni secret dans un skill : tout texte passe par `maskSecrets` avant enregistrement (client ET serveur).
 *  - L'outil cible ne peut être qu'une destination qui existe vraiment (table INTENT_ROUTES + Usine Web + chat).
 */
import { INTENT_ROUTES, analyzeAssistantIntent, normalizePrompt } from './assistantIntentRouter';
import type { StudioTab } from './studioFree';
import type { RouteRequest } from './toolRouting';

export const SKILL_BOX_FORMAT = 'nexus-skills/v1';
export const MAX_SKILLS = 200;
export const LIMITS = { name: 80, description: 300, instruction: 6000, settings: 500, modelId: 120, variableValue: 2000 } as const;
export const SECRET_MASK = '[secret masqué]';

export type SkillSourceKind = 'text' | 'site' | 'image' | 'video' | 'document' | 'team' | 'manual';

export type SkillTarget =
  | { type: 'chat' }
  | { type: 'web_studio'; kind: 'site' | 'app' }
  | { type: 'tab'; tab: string; studioTab?: StudioTab };

export interface SkillBoxItem {
  id: string;
  name: string;
  description: string;
  /** Consigne réutilisable ; les variables s'écrivent {sujet}. */
  instruction: string;
  target: SkillTarget;
  /** Identifiant de modèle (optionnel) : sans lui, le chat choisit lui-même, gratuit d'abord. */
  modelId?: string;
  /** Réglages utiles en texte libre (format, durée, ton…). */
  settings?: string;
  source: SkillSourceKind;
  createdAt: number;
  updatedAt: number;
  usedCount: number;
  lastUsedAt?: number;
}

// ------------------------------------------------------------------ secrets

const SECRET_PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\bsk-or-v1-[A-Za-z0-9]{12,}/g,
  /\bsk-ant-[A-Za-z0-9_-]{12,}/g,
  /\bsk-[A-Za-z0-9_-]{16,}/g,
  /\bgsk_[A-Za-z0-9]{16,}/g,
  /\bxai-[A-Za-z0-9]{16,}/g,
  /\bAIza[0-9A-Za-z_-]{25,}/g,
  /\bAQ\.[A-Za-z0-9_-]{16,}/g,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{16,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{16,}/g,
  /\bhf_[A-Za-z0-9]{16,}/g,
  /\bxox[baprs]-[A-Za-z0-9-]{12,}/g,
  /\bglpat-[A-Za-z0-9_-]{12,}/g,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi,
  /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^\s:@/]+:[^\s@/]+@[^\s]+/gi,
];
// « clé: valeur », « password = valeur », « mot de passe : valeur » : on masque la valeur, pas le libellé.
const LABELLED_SECRET =
  /\b((?:api[ _-]?key|apikey|secret|token|access[ _-]?token|client[ _-]?secret|password|passwd|mot de passe|mdp|cl[ée] (?:api|secr[èe]te|privée|privee))\s*[:=]\s*["']?)([^\s"'`,;]{6,})/gi;
// Longue chaîne opaque (≥ 40 caractères avec lettres ET chiffres) : presque toujours un jeton.
const OPAQUE_TOKEN = /(?<![\w/.-])(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{40,}(?![\w/.-])/g;
const QUERY_SECRET = /([?&](?:key|api[_-]?key|apikey|token|access_token|id_token)=)[^&\s"'<>]+/gi;

/** Masque clés, jetons, mots de passe et chaînes opaques. Renvoie aussi le nombre d'éléments masqués. */
export function maskSecrets(input: string): { text: string; count: number } {
  let count = 0;
  let out = String(input ?? '');
  const bump = () => { count += 1; return SECRET_MASK; };
  for (const re of SECRET_PATTERNS) out = out.replace(re, bump);
  out = out.replace(LABELLED_SECRET, (_m, label: string, value: string) => (value === SECRET_MASK ? `${label}${value}` : (count += 1, `${label}${SECRET_MASK}`)));
  out = out.replace(QUERY_SECRET, (_m, p: string) => (count += 1, `${p}${SECRET_MASK}`));
  out = out.replace(OPAQUE_TOKEN, bump);
  return { text: out, count };
}

// ------------------------------------------------------------------ variables {sujet}

const VARIABLE_RE = /\{([A-Za-zÀ-ÿ_][A-Za-zÀ-ÿ0-9_]{0,29})\}/g;

export function extractVariables(text: string): string[] {
  const seen = new Set<string>();
  for (const m of String(text ?? '').matchAll(VARIABLE_RE)) seen.add(m[1]);
  return [...seen];
}

/** Remplace les variables connues ; une variable sans valeur reste telle quelle. */
export function fillVariables(text: string, values: Record<string, string>): string {
  return String(text ?? '').replace(VARIABLE_RE, (whole, name: string) => {
    const v = values[name];
    return typeof v === 'string' && v.trim() ? v.trim().slice(0, LIMITS.variableValue) : whole;
  });
}

export function missingVariables(text: string, values: Record<string, string>): string[] {
  return extractVariables(text).filter((v) => !(typeof values[v] === 'string' && values[v].trim()));
}

// ------------------------------------------------------------------ noms et appels « /nom »

export function slugifyName(name: string): string {
  return normalizePrompt(name).replace(/[^a-z0-9 ]/g, ' ').trim().replace(/\s+/g, '-');
}

/** Commandes déjà prises par le chat : un skill qui porte ce nom reste appelable par « utilise mon skill … ». */
export const RESERVED_SLASH = new Set([
  'credits', 'credit', 'quota', 'solde', 'pdf', 'export-pdf', 'image', 'banana', 'flux', 'krea', 'minimax', 'turbo', 'h3',
  'hailuo', 'motion', 'omni', 'veo', 'video', 'atlas', 'skill', 'skills', 'aide', 'help',
]);

const NATURAL_CALL = /^(?:(?:peux[- ]tu|tu peux|stp|s'il te pla[iî]t)\s+)?(?:utilise|utiliser|lance|lancer|applique|appliquer|ex[ée]cute|ex[ée]cuter|active|activer)\s+(?:mon|ma|le|la|l'|un|une)?\s*(?:skill|comp[ée]tence)\s+([\s\S]+)$/i;

/** Test bon marché avant de lire la boîte : le message ressemble-t-il à un appel de skill ? */
export function mayBeSkillInvocation(text: string): boolean {
  const raw = String(text ?? '').trim();
  const slash = /^\/([^\s/][^\s]*)/.exec(raw);
  if (slash) return !RESERVED_SLASH.has(slugifyName(slash[1]));
  return NATURAL_CALL.test(raw);
}

export interface SkillInvocation { skill: SkillBoxItem; rest: string }

/**
 * Détecte « /nom … », « utilise mon skill nom … », « lance le skill nom … » dans un message du chat.
 * Retourne null si aucun skill ne porte ce nom (le message part alors normalement).
 */
export function matchSkillInvocation(text: string, skills: readonly SkillBoxItem[]): SkillInvocation | null {
  const raw = String(text ?? '').trim();
  if (!raw || !skills.length) return null;
  let candidate = '';
  let slash = false;
  const slashMatch = /^\/([^\s/][^\s]*)(?:\s+([\s\S]*))?$/.exec(raw);
  if (slashMatch) {
    slash = true;
    candidate = `${slashMatch[1]} ${slashMatch[2] ?? ''}`;
  } else {
    const nat = NATURAL_CALL.exec(raw);
    if (!nat) return null;
    candidate = nat[1].replace(/^[«"'“]\s*/, '');
  }
  const words = candidate.trim().split(/\s+/);
  // Le nom le plus long qui correspond gagne (« rapport mensuel » avant « rapport »).
  const bySlug = new Map(skills.map((s) => [slugifyName(s.name), s] as const));
  for (let n = Math.min(words.length, 8); n >= 1; n--) {
    const head = words.slice(0, n).join(' ').replace(/[»"'”:]+$/g, '');
    const slug = slugifyName(head);
    if (!slug) continue;
    if (slash && RESERVED_SLASH.has(slug)) return null;
    const skill = bySlug.get(slug);
    if (skill) {
      const rest = words.slice(n).join(' ').replace(/^[»"'”:,\s]+/, '').replace(/^(?:avec|pour|sur)\s+/i, '').trim();
      return { skill, rest };
    }
  }
  return null;
}

/** Valeurs des variables à partir du texte qui suit le nom : « sujet=chats; ton=drôle » ou, pour une seule variable, tout le texte. */
export function parseInvocationValues(rest: string, variables: readonly string[]): Record<string, string> {
  const values: Record<string, string> = {};
  const text = String(rest ?? '').trim();
  if (!text || variables.length === 0) return values;
  const pairs = [...text.matchAll(/(?:^|[;\n,]\s*|\s)\{?([A-Za-zÀ-ÿ_][A-Za-zÀ-ÿ0-9_]*)\}?\s*[=:]\s*([^;\n]+?)(?=\s*(?:[;\n]|\s\{?[A-Za-zÀ-ÿ_][A-Za-zÀ-ÿ0-9_]*\}?\s*=|$))/g)];
  for (const p of pairs) if (variables.includes(p[1])) values[p[1]] = p[2].trim();
  if (Object.keys(values).length === 0 && variables.length === 1) values[variables[0]] = text;
  return values;
}

// ------------------------------------------------------------------ cibles

export interface SkillTargetOption { id: string; label: string; target: SkillTarget }

const targetKey = (t: SkillTarget): string =>
  t.type === 'chat' ? 'chat' : t.type === 'web_studio' ? `web:${t.kind}` : `tab:${t.tab}:${t.studioTab ?? ''}`;

/** Liste fermée des cibles proposées : le chat, l'Usine Web (site / appli) et chaque outil de la table d'intentions. */
export function skillTargetOptions(): SkillTargetOption[] {
  const opts: SkillTargetOption[] = [
    { id: 'chat', label: '💬 Chat', target: { type: 'chat' } },
    { id: 'web:site', label: '🌐 Usine Web · Site', target: { type: 'web_studio', kind: 'site' } },
    { id: 'web:app', label: '🌐 Usine Web · Appli', target: { type: 'web_studio', kind: 'app' } },
  ];
  for (const r of INTENT_ROUTES) {
    if (r.autoExecuteInChat) continue;
    if (r.tab === 'skills_box') continue;
    const target: SkillTarget = { type: 'tab', tab: r.tab, ...(r.studioTab ? { studioTab: r.studioTab } : {}) };
    const id = targetKey(target);
    if (!opts.some((o) => o.id === id)) opts.push({ id, label: r.badge, target });
  }
  return opts;
}

export function targetOptionId(t: SkillTarget): string { return targetKey(t); }

export function normalizeTarget(raw: unknown): SkillTarget {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const wanted = targetKey(
    v.type === 'web_studio' ? { type: 'web_studio', kind: v.kind === 'app' ? 'app' : 'site' }
    : v.type === 'tab' && typeof v.tab === 'string' ? { type: 'tab', tab: v.tab, ...(typeof v.studioTab === 'string' ? { studioTab: v.studioTab as StudioTab } : {}) }
    : { type: 'chat' },
  );
  return skillTargetOptions().find((o) => o.id === wanted)?.target ?? { type: 'chat' };
}

export function describeTarget(t: SkillTarget): string {
  return skillTargetOptions().find((o) => o.id === targetKey(t))?.label ?? '💬 Chat';
}

/** Cible suggérée à partir de la demande d'origine et du type de résultat obtenu. */
export function suggestSkillTarget(userPrompt: string, kind: SkillSourceKind = 'text'): SkillTarget {
  if (kind === 'image') return { type: 'tab', tab: 'creative_studio', studioTab: 'image' };
  if (kind === 'video') return { type: 'tab', tab: 'creative_studio', studioTab: 'video' };
  if (kind === 'document') return { type: 'tab', tab: 'creative_studio', studioTab: 'document' };
  if (kind === 'team') return { type: 'tab', tab: 'arena' };
  const intent = analyzeAssistantIntent(userPrompt);
  if (intent.webStudio) return { type: 'web_studio', kind: intent.webStudio.kind };
  if (kind === 'site') return { type: 'web_studio', kind: 'site' };
  if (intent.isDispatchable && !intent.autoExecuteInChat && intent.routeTab !== 'skills_box') {
    return normalizeTarget({ type: 'tab', tab: intent.routeTab, studioTab: intent.studioTab });
  }
  return { type: 'chat' };
}

/** Demande de navigation exécutée par App (routeur unique `nexus_route_request`). */
export function skillRouteRequest(target: SkillTarget, prompt: string, modelId?: string, keepConversation = false): RouteRequest {
  if (target.type === 'web_studio') return { type: 'web_studio', kind: target.kind, mode: 'create', prompt };
  if (target.type === 'tab') return { type: 'tab', tab: target.tab, ...(target.studioTab ? { studioTab: target.studioTab } : {}) };
  return { type: 'chat', prompt, ...(modelId ? { modelId } : {}), autoSend: true, ...(keepConversation ? { keepConversation: true } : {}) };
}

// ------------------------------------------------------------------ normalisation

const clip = (v: unknown, max: number): string => String(typeof v === 'string' ? v : '').replace(/\u0000/g, '').trim().slice(0, max);

export function newSkillId(): string {
  return `sk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Seule porte d'entrée d'un skill (formulaire, import, API serveur) : bornes de taille, cible valide,
 * secrets masqués. Renvoie null si le skill n'a ni nom ni consigne.
 */
export function sanitizeSkill(raw: unknown, now: number = Date.now()): { skill: SkillBoxItem; masked: number } | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  let masked = 0;
  const safe = (v: unknown, max: number): string => {
    const m = maskSecrets(clip(v, max * 2));
    masked += m.count;
    return m.text.slice(0, max);
  };
  const instruction = safe(r.instruction, LIMITS.instruction);
  let name = safe(r.name, LIMITS.name);
  if (!instruction) return null;
  if (!name) name = instruction.split(/\n/)[0].slice(0, 60).trim();
  if (!name) return null;
  const id = typeof r.id === 'string' && /^[A-Za-z0-9_.:-]{1,64}$/.test(r.id) ? r.id : newSkillId();
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : d);
  const modelId = clip(r.modelId, LIMITS.modelId);
  const source: SkillSourceKind = (['text', 'site', 'image', 'video', 'document', 'team', 'manual'] as const).includes(r.source as SkillSourceKind) ? (r.source as SkillSourceKind) : 'manual';
  const settings = safe(r.settings, LIMITS.settings);
  const skill: SkillBoxItem = {
    id,
    name,
    description: safe(r.description, LIMITS.description),
    instruction,
    target: normalizeTarget(r.target),
    ...(/^[A-Za-z0-9_./:@+-]+$/.test(modelId) ? { modelId } : {}),
    ...(settings ? { settings } : {}),
    source,
    createdAt: num(r.createdAt, now),
    updatedAt: num(r.updatedAt, now),
    usedCount: typeof r.usedCount === 'number' && r.usedCount > 0 ? Math.min(Math.floor(r.usedCount), 1_000_000) : 0,
    ...(num(r.lastUsedAt, 0) ? { lastUsedAt: num(r.lastUsedAt, 0) } : {}),
  };
  return { skill, masked };
}

export function sanitizeSkillList(raw: unknown, now: number = Date.now()): { skills: SkillBoxItem[]; masked: number } {
  const list = Array.isArray(raw) ? raw : [];
  const byId = new Map<string, SkillBoxItem>();
  let masked = 0;
  for (const item of list.slice(0, MAX_SKILLS * 2)) {
    const s = sanitizeSkill(item, now);
    if (!s) continue;
    masked += s.masked;
    const prev = byId.get(s.skill.id);
    if (!prev || prev.updatedAt <= s.skill.updatedAt) byId.set(s.skill.id, s.skill);
  }
  const skills = [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_SKILLS);
  return { skills, masked };
}

// ------------------------------------------------------------------ export / import JSON

export function exportSkillsJson(skills: readonly SkillBoxItem[], now: number = Date.now()): string {
  return JSON.stringify({ format: SKILL_BOX_FORMAT, exportedAt: now, skills }, null, 2);
}

export type ImportResult = { ok: true; skills: SkillBoxItem[]; masked: number; skipped: number } | { ok: false; error: string };

/** Import tolérant : un fichier exporté, ou simplement un tableau de skills. Les identifiants sont refaits (jamais d'écrasement par un fichier étranger). */
export function parseSkillsImport(text: string, now: number = Date.now()): ImportResult {
  let data: unknown;
  try { data = JSON.parse(text); } catch { return { ok: false, error: 'Fichier illisible : ce n’est pas un JSON valide.' }; }
  const list = Array.isArray(data) ? data : (data as { skills?: unknown })?.skills;
  if (!Array.isArray(list)) return { ok: false, error: 'Aucun skill trouvé dans ce fichier.' };
  const skills: SkillBoxItem[] = [];
  let masked = 0;
  for (const item of list.slice(0, MAX_SKILLS)) {
    const s = sanitizeSkill(item && typeof item === 'object' ? { ...(item as object), id: undefined, usedCount: 0, lastUsedAt: undefined, createdAt: now, updatedAt: now } : item, now);
    if (!s) continue;
    masked += s.masked;
    skills.push(s.skill);
  }
  if (skills.length === 0) return { ok: false, error: 'Aucun skill valide dans ce fichier.' };
  return { ok: true, skills, masked, skipped: Math.max(0, list.length - skills.length) };
}

// ------------------------------------------------------------------ brouillon à partir d'une réponse

export interface SkillDraftInput {
  /** Demande d'origine de l'utilisateur. */
  request: string;
  /** Début de la réponse obtenue (texte) — jamais envoyé sans masquage. */
  response?: string;
  kind?: SkillSourceKind;
  /** Libellé du modèle ou moteur qui a répondu. */
  modelLabel?: string;
  /** Identifiant réel de modèle si connu du catalogue. */
  modelId?: string;
}

export interface SkillDraft {
  name: string;
  description: string;
  instruction: string;
  target: SkillTarget;
  modelId?: string;
  settings: string;
  source: SkillSourceKind;
  masked: number;
}

function titleFrom(request: string): string {
  const first = request.replace(/\s+/g, ' ').trim().replace(/^[/#>\-*\s]+/, '');
  const cut = first.length > 48 ? `${first.slice(0, 48).replace(/\s+\S*$/, '')}…` : first;
  return cut.charAt(0).toUpperCase() + cut.slice(1);
}

/** Brouillon immédiat, sans IA : la demande brute (secrets masqués), la cible devinée, le modèle utilisé en réglage. */
export function buildFallbackDraft(input: SkillDraftInput): SkillDraft {
  const kind = input.kind ?? 'text';
  const req = maskSecrets(String(input.request ?? '').trim());
  const instruction = req.text.slice(0, LIMITS.instruction);
  return {
    name: titleFrom(req.text).slice(0, LIMITS.name),
    description: '',
    instruction,
    target: suggestSkillTarget(input.request, kind),
    ...(input.modelId ? { modelId: input.modelId } : {}),
    settings: input.modelLabel ? `Réponse obtenue avec : ${input.modelLabel}` : '',
    source: kind,
    masked: req.count,
  };
}

/** Consigne envoyée à l'IA pour transformer la demande en skill réutilisable (secrets déjà masqués). */
export function buildSkillGenerationPrompt(input: SkillDraftInput): { system: string; user: string; masked: number } {
  const req = maskSecrets(String(input.request ?? '').trim().slice(0, 3000));
  const resp = maskSecrets(String(input.response ?? '').trim().slice(0, 1500));
  const system =
    'Tu transformes une demande qui a bien marché en « skill » réutilisable. Réponds UNIQUEMENT par un objet JSON : ' +
    '{"name":"nom court (≤ 5 mots)","description":"une phrase","instruction":"consigne réutilisable, à l\'impératif, qui contient les éléments qui ont fait la réussite","settings":"réglages utiles (format, ton, durée…) ou vide"}. ' +
    'Remplace les éléments qui changent d\'une fois à l\'autre par des variables entre accolades, par exemple {sujet} ou {public} (2 à 4 variables au maximum, noms courts sans espace). ' +
    'N\'invente rien, n\'ajoute aucune clé, aucun secret, aucune donnée personnelle. Écris en français.';
  const user = `Demande d'origine :\n${req.text}\n\nRésultat obtenu (extrait) :\n${resp.text || '(résultat non textuel)'}`;
  return { system, user, masked: req.count + resp.count };
}

/** Lit la réponse de l'IA ; renvoie null si inutilisable (le brouillon brut est alors conservé). */
export function parseGeneratedSkill(obj: unknown, fallback: SkillDraft): SkillDraft | null {
  if (!obj || typeof obj !== 'object') return null;
  const o = obj as Record<string, unknown>;
  const instruction = typeof o.instruction === 'string' ? maskSecrets(o.instruction.trim()) : null;
  if (!instruction || instruction.text.length < 8) return null;
  const name = typeof o.name === 'string' && o.name.trim() ? maskSecrets(o.name.trim()).text : fallback.name;
  const description = typeof o.description === 'string' ? maskSecrets(o.description.trim()).text : '';
  const settings = typeof o.settings === 'string' && o.settings.trim() ? maskSecrets(o.settings.trim()).text : fallback.settings;
  return {
    ...fallback,
    name: name.slice(0, LIMITS.name),
    description: description.slice(0, LIMITS.description),
    instruction: instruction.text.slice(0, LIMITS.instruction),
    settings: settings.slice(0, LIMITS.settings),
    masked: fallback.masked + instruction.count,
  };
}

// ------------------------------------------------------------------ recherche

export function searchSkills(skills: readonly SkillBoxItem[], query: string): SkillBoxItem[] {
  const q = normalizePrompt(query);
  if (!q) return [...skills];
  const terms = q.split(' ').filter(Boolean);
  return skills.filter((s) => {
    const hay = normalizePrompt(`${s.name} ${s.description} ${s.instruction} ${s.settings ?? ''} ${describeTarget(s.target)}`);
    return terms.every((t) => hay.includes(t));
  });
}

/** Un message du chat mérite-t-il le bouton « Ajouter comme skill » ? Réponse terminée, non vide, pas une erreur. */
export function isSkillWorthyMessage(msg: { role: string; content?: string; isStreaming?: boolean; media?: unknown[] } | null | undefined): boolean {
  if (!msg || msg.role !== 'assistant' || msg.isStreaming) return false;
  const content = String(msg.content ?? '').trim();
  const hasMedia = Array.isArray(msg.media) && msg.media.length > 0;
  if (!content && !hasMedia) return false;
  if (/^(⚠️|❌|🚫)/.test(content) || /^\*{0,2}Erreur/i.test(content)) return false;
  return true;
}

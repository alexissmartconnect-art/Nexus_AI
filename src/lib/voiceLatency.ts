/**
 * Réglages « conversation vocale » : modèle rapide, réponse courte, délais réduits.
 * Module pur, testé dans tests/voiceLatency.test.ts.
 *
 * Pourquoi : l'ORB utilisait le modèle de chat global (souvent un gros modèle « raisonnement »),
 * sans limite de longueur, avec un chien de garde « premier octet » de 55 s. Résultat : 3–10 s
 * avant la première phrase, puis des réponses longues lues phrase par phrase.
 */

export const VOICE_MODEL_STORAGE_KEY = 'nexus_voice_model';
export const VOICE_FAST_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const VOICE_FAST_GROQ_MODEL = 'groq/openai/gpt-oss-20b';
export const VOICE_FAST_OPENROUTER_MODEL = 'openrouter/free';

/** Plafond dur côté fournisseur (marge pour les jetons de réflexion) ; c'est le prompt qui impose la brièveté. */
export const VOICE_MAX_OUTPUT_TOKENS = 500;
/** Si le modèle ne renvoie rien en 12 s, on bascule (au lieu de 55 s). */
export const VOICE_FIRST_BYTE_TIMEOUT_MS = 12_000;
/** Silence de fin de parole (envoi automatique) : assez long pour ne pas couper
 * une phrase au milieu d'une pause naturelle, sans alourdir la latence. */
export const VOICE_SILENCE_MS = 900;

export const VOICE_BREVITY_INSTRUCTION =
  "MODE VOCAL : ta réponse sera LUE À VOIX HAUTE. Réponds en 1 à 3 phrases courtes (moins de 60 mots), " +
  "langage parlé naturel, sans Markdown, sans liste, sans code, sans URL ni émoji. " +
  "Commence directement par l'essentiel. Propose d'approfondir seulement si c'est utile. " +
  "La question vient d'une transcription vocale et peut contenir des approximations : comprends l'intention réelle, ne relis pas les coquilles.";

export interface VoiceModelInput {
  /** Modèle de chat global / de la conversation. */
  selectedModel: string;
  /** Choix explicite de l'utilisateur pour la voix (localStorage), prioritaire. */
  voiceModelPreference?: string | null;
  hasGoogleKey: boolean;
  hasGroqKey: boolean;
  hasOpenRouterKey: boolean;
}

const HEAVY = /(^|[-/:._ ])(pro|opus|sonnet|ultra|thinking|reason(?:ing|er)?|r1|o1|o3|o4|gpt-5|gpt-4o(?!-mini)|405b|120b|large|max|deep-?research)([-/:._ ]|$)/i;
/** Fournisseurs dont le palier gratuit est trop lent / limité pour la voix. */
const SLOW_FREE_TIER = /(^|\/)(mistral|ministral|open-mistral|codestral)/i;
const FAST = /(flash|lite|mini|haiku|nano|instant|small|8b|20b|free)/i;

/** Vrai si le modèle est déjà adapté à une conversation vocale (rapide, sans raisonnement long). */
export function isFastVoiceModel(model: string): boolean {
  const m = (model || '').trim();
  if (!m) return false;
  if (HEAVY.test(m)) return false;
  return FAST.test(m);
}

/**
 * Choisit le modèle pour une réponse VOCALE.
 * 1. préférence explicite compatible voix → telle quelle (sinon ignorée) ;
 * 2. clé Groq → gpt-oss-20b (le plus rapide mesuré) ;
 * 3. modèle sélectionné déjà rapide (hors Mistral gratuit) → conservé ;
 * 4. sinon Gemini Flash-Lite > OpenRouter free ;
 * 4. aucune clé côté client (clés serveur) → modèle sélectionné inchangé.
 */
export function pickVoiceModel(input: VoiceModelInput): string {
  const pref = (input.voiceModelPreference || '').trim();
  // Préférence incompatible (Mistral, gros modèle, image…) → ignorée, on retombe sur le meilleur compatible.
  if (pref && isVoiceCompatibleModelId(pref)) return pref;
  const selected = (input.selectedModel || '').trim();
  // Groq d'abord : mesuré le 03/11/2026, 1er jeton 0,46–0,64 s et réponse complète < 0,7 s.
  // Le palier gratuit Mistral (même « small »/« ministral ») renvoyait 429 ou 3,6 s avant la 1re phrase.
  if (input.hasGroqKey) return VOICE_FAST_GROQ_MODEL;
  if (selected && isFastVoiceModel(selected) && !SLOW_FREE_TIER.test(selected)) return selected;
  if (input.hasGoogleKey) return VOICE_FAST_GEMINI_MODEL;
  if (input.hasOpenRouterKey) return VOICE_FAST_OPENROUTER_MODEL;
  return selected || VOICE_FAST_OPENROUTER_MODEL;
}

/** Modèles d'image / audio / embeddings : jamais pour une réponse vocale en streaming. */
const NON_CHAT = /(image|imagen|dall-?e|flux|stable-?diffusion|sdxl|tts|whisper|embed|moderation|veo|video)/i;
/** Groq sert gpt-oss / llama / qwen à plusieurs centaines de jetons/s : 120b reste compatible voix. */
const GROQ_FAST = /^groq\//i;

/** Vrai si l'identifiant convient à l'ORB : rapide, en streaming, faible latence, hors Mistral. */
export function isVoiceCompatibleModelId(model: string): boolean {
  const m = (model || '').trim();
  if (!m) return false;
  if (SLOW_FREE_TIER.test(m) || NON_CHAT.test(m)) return false;
  if (GROQ_FAST.test(m)) return true;
  return isFastVoiceModel(m);
}

export interface VoiceModelSpecLike {
  id: string;
  provider?: string;
  caps?: string[];
  cost?: string;
  speedTps?: number;
  status?: string;
}

/** Version « fiche catalogue » : utilise aussi fournisseur, capacités, coût et débit. */
export function isVoiceCompatibleModel(spec: VoiceModelSpecLike): boolean {
  const caps = spec.caps || [];
  if (spec.status === 'unavailable') return false;
  if ((spec.provider || '').toLowerCase() === 'mistral') return false;
  if (caps.includes('imagegen') || caps.includes('imageGeneration')) return false;
  if (caps.length > 0 && !caps.includes('text')) return false;
  if (spec.cost === 'paid') return false;
  if (!isVoiceCompatibleModelId(spec.id)) {
    // Identifiant neutre (ex. kimi, deepseek-chat) : accepté s'il est marqué rapide et non lourd.
    if (SLOW_FREE_TIER.test(spec.id) || NON_CHAT.test(spec.id) || HEAVY.test(spec.id)) return false;
    return caps.includes('fast') && (spec.speedTps ?? 0) >= 100;
  }
  return true;
}

/** Modèles compatibles voix, gratuits d'abord puis par débit décroissant. */
export function listVoiceModels<T extends VoiceModelSpecLike>(catalog: T[]): T[] {
  const costRank = (c?: string) => (c === 'free' ? 0 : c === 'cheap' ? 1 : 2);
  return catalog
    .filter(isVoiceCompatibleModel)
    .slice()
    .sort((a, b) => costRank(a.cost) - costRank(b.cost) || (b.speedTps ?? 0) - (a.speedTps ?? 0));
}

/** Ajoute la consigne de brièveté vocale au prompt système (une seule fois). */
export function buildVoiceSystemPrompt(base: string | undefined | null): string {
  const b = (base || '').trim();
  if (b.includes('MODE VOCAL :')) return b;
  return b ? `${b}\n\n${VOICE_BREVITY_INSTRUCTION}` : VOICE_BREVITY_INSTRUCTION;
}

export function readVoiceModelPreference(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(VOICE_MODEL_STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Enregistre le choix vocal de l'ORB ; un modèle incompatible efface la préférence (repli automatique). */
export function writeVoiceModelPreference(model: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (isVoiceCompatibleModelId(model)) localStorage.setItem(VOICE_MODEL_STORAGE_KEY, model);
    else localStorage.removeItem(VOICE_MODEL_STORAGE_KEY);
  } catch {
    /* stockage indisponible */
  }
}

/** Historique envoyé au modèle en mode vocal : les 10 derniers messages (un long fil allonge chaque réponse). */
export const VOICE_HISTORY_MESSAGES = 10;

export function trimVoiceHistory<T>(messages: T[], max = VOICE_HISTORY_MESSAGES): T[] {
  return messages.length > max ? messages.slice(messages.length - max) : messages;
}

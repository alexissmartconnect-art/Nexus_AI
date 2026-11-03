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
/** Silence de fin de parole (envoi automatique). */
export const VOICE_SILENCE_MS = 700;

export const VOICE_BREVITY_INSTRUCTION =
  "MODE VOCAL : ta réponse sera LUE À VOIX HAUTE. Réponds en 1 à 3 phrases courtes (moins de 60 mots), " +
  "langage parlé naturel, sans Markdown, sans liste, sans code, sans URL ni émoji. " +
  "Commence directement par l'essentiel. Propose d'approfondir seulement si c'est utile.";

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
 * 1. préférence explicite → telle quelle ;
 * 2. clé Groq → gpt-oss-20b (le plus rapide mesuré) ;
 * 3. modèle sélectionné déjà rapide (hors Mistral gratuit) → conservé ;
 * 4. sinon Gemini Flash-Lite > OpenRouter free ;
 * 4. aucune clé côté client (clés serveur) → modèle sélectionné inchangé.
 */
export function pickVoiceModel(input: VoiceModelInput): string {
  const pref = (input.voiceModelPreference || '').trim();
  if (pref) return pref;
  const selected = (input.selectedModel || '').trim();
  // Groq d'abord : mesuré le 03/11/2026, 1er jeton 0,46–0,64 s et réponse complète < 0,7 s.
  // Le palier gratuit Mistral (même « small »/« ministral ») renvoyait 429 ou 3,6 s avant la 1re phrase.
  if (input.hasGroqKey) return VOICE_FAST_GROQ_MODEL;
  if (selected && isFastVoiceModel(selected) && !SLOW_FREE_TIER.test(selected)) return selected;
  if (input.hasGoogleKey) return VOICE_FAST_GEMINI_MODEL;
  if (input.hasOpenRouterKey) return VOICE_FAST_OPENROUTER_MODEL;
  return selected || VOICE_FAST_OPENROUTER_MODEL;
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

/** Historique envoyé au modèle en mode vocal : les 10 derniers messages (un long fil allonge chaque réponse). */
export const VOICE_HISTORY_MESSAGES = 10;

export function trimVoiceHistory<T>(messages: T[], max = VOICE_HISTORY_MESSAGES): T[] {
  return messages.length > max ? messages.slice(messages.length - max) : messages;
}

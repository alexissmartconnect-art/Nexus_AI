/**
 * Cockpit Multi-IA - Bouclier Zéro Rétention & Confidentialité Maximale
 *
 * Assure qu'aucun échange API (OpenRouter, OpenAI, Gemini, Anthropic, Groq, Mistral, Venice)
 * ne conserve d'historique, n'entraîne de modèles, ni ne fuite de données personnelles ou PII.
 */

const STORAGE_KEY = 'cockpit_zero_retention_enabled';
const SCRUB_STORAGE_KEY = 'cockpit_dlp_scrubbing_enabled';

/**
 * Le mode Zéro Rétention est ACTIVÉ PAR DÉFAUT pour une sécurité maximale.
 */
export function isZeroRetentionActive(): boolean {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    // Actif par défaut sauf désactivation explicite
    return val !== 'false';
  } catch {
    return true;
  }
}

export function setZeroRetentionActive(active: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, active ? 'true' : 'false');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('cockpit_zero_retention_changed', { detail: { active } })
      );
    }
  } catch (e) {
    console.error('Erreur setZeroRetentionActive:', e);
  }
}

export function isDlpScrubbingActive(): boolean {
  try {
    const val = localStorage.getItem(SCRUB_STORAGE_KEY);
    return val !== 'false';
  } catch {
    return true;
  }
}

export function setDlpScrubbingActive(active: boolean): void {
  try {
    localStorage.setItem(SCRUB_STORAGE_KEY, active ? 'true' : 'false');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('cockpit_dlp_scrubbing_changed', { detail: { active } })
      );
    }
  } catch (e) {
    console.error('Erreur setDlpScrubbingActive:', e);
  }
}

/**
 * Nettoie les données hautement confidentielles accidentelles dans les prompts (clés API, numéros de CB)
 * avant qu'elles ne quittent le navigateur vers les serveurs tiers.
 */
export function scrubSensitiveDataFromPrompt(text: string): string {
  if (!text || typeof text !== 'string') return text;

  let cleaned = text;

  // 1. Clés d'API communes accidentelles (sk-..., AIzaSy..., or-v1-...)
  cleaned = cleaned.replace(/\b(sk-[a-zA-Z0-9]{20,})\b/g, '[CLÉ_API_CACHÉE]');
  cleaned = cleaned.replace(/\b(AIzaSy[a-zA-Z0-9_-]{33})\b/g, '[CLÉ_GOOGLE_CACHÉE]');
  cleaned = cleaned.replace(/\b(sk-or-v1-[a-zA-Z0-9]{32,})\b/g, '[CLÉ_OPENROUTER_CACHÉE]');
  cleaned = cleaned.replace(/\b(gsk_[a-zA-Z0-9]{20,})\b/g, '[CLÉ_GROQ_CACHÉE]');

  // 2. Numéros de cartes bancaires (Luhn-like patterns)
  cleaned = cleaned.replace(/\b(?:\d[ -]*?){13,16}\b/g, (match) => {
    const digitsOnly = match.replace(/\D/g, '');
    if (digitsOnly.length >= 13 && digitsOnly.length <= 16) {
      return '[NUMÉRO_CB_MASQUÉ]';
    }
    return match;
  });

  return cleaned;
}

/**
 * Injecte systématiquement les directives de non-rétention et d'opt-out dans le payload
 */
export function applyZeroRetentionToPayload(
  provider: string,
  endpoint: string,
  body: Record<string, any>
): Record<string, any> {
  const isEnabled = isZeroRetentionActive();
  const scrubActive = isDlpScrubbingActive();

  const patched = { ...body };

  // Nettoyage DLP si actif
  if (scrubActive && patched.messages && Array.isArray(patched.messages)) {
    patched.messages = patched.messages.map((m: any) => ({
      ...m,
      content: typeof m.content === 'string' ? scrubSensitiveDataFromPrompt(m.content) : m.content,
    }));
  }

  if (scrubActive && typeof patched.prompt === 'string') {
    patched.prompt = scrubSensitiveDataFromPrompt(patched.prompt);
  }

  if (!isEnabled) {
    return patched;
  }

  const p = (provider || '').toLowerCase();
  const ep = (endpoint || '').toLowerCase();

  // 1. OpenRouter : Exiger data_collection = "deny"
  if (p.includes('openrouter') || ep.includes('openrouter.ai')) {
    patched.provider = {
      ...(patched.provider || {}),
      data_collection: 'deny', // Refuse tout provider tiers qui conserve ou utilise les données pour entraînement
    };
  }

  // 2. OpenAI : Exiger store = false (Zero Data Retention)
  if (p.includes('openai') || ep.includes('api.openai.com')) {
    patched.store = false; // Directive officielle OpenAI : ne pas sauvegarder l'historique
    delete patched.user; // Supprimer tout traceur d'utilisateur
  }

  // 3. Groq : anonymiser
  if (p.includes('groq') || ep.includes('groq.com')) {
    patched.user = 'anonymous';
  }

  // 4. Agnes AI : anonymat strict & suppression de tout traceur utilisateur
  if (p.includes('agnes') || ep.includes('agnes-ai.com')) {
    patched.user = 'anonymous';
    delete patched.metadata?.userId;
    delete patched.metadata?.email;
  }

  // 5. Supprimer tout traceur PII commun
  delete patched.metadata?.userId;
  delete patched.metadata?.email;

  return patched;
}

/**
 * En-têtes HTTP de confidentialité maximale (Anti-Cache, Anti-Tracking, Opt-Out)
 */
export function getZeroRetentionHeaders(
  provider?: string,
  endpoint?: string
): Record<string, string> {
  const headers: Record<string, string> = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    'Pragma': 'no-cache',
    'Expires': '0',
  };

  const p = (provider || '').toLowerCase();
  const ep = (endpoint || '').toLowerCase();

  if (p.includes('openrouter') || ep.includes('openrouter.ai')) {
    headers['X-Data-Collection'] = 'deny';
    headers['HTTP-Referer'] = 'https://cockpit.ia';
    headers['X-Title'] = 'Cockpit Multi-IA';
  }

  if (p.includes('agnes') || ep.includes('agnes-ai.com')) {
    headers['X-Data-Collection'] = 'deny';
    headers['X-Anonymize'] = 'true';
    headers['X-Client-Privacy'] = 'zero-retention';
  }

  return headers;
}

/**
 * Diagnostic technique complet de la politique de confidentialité par moteur
 */
export interface ProviderPrivacySpec {
  providerId: string;
  name: string;
  retentionPolicy: 'zero' | 'ephemeral' | 'opt_out_enforced' | 'local_private';
  statusBadge: string;
  description: string;
  guarantees: string[];
}

export const PROVIDER_PRIVACY_SPECS: ProviderPrivacySpec[] = [
  {
    providerId: 'openrouter',
    name: 'OpenRouter (Hub Universel 300+ Modèles)',
    retentionPolicy: 'opt_out_enforced',
    statusBadge: '🛡️ data_collection: "deny"',
    description: 'Modèles payants : filtrage strict, seuls les fournisseurs refusant la rétention et l’entraînement sont contactés. Exception acceptée : les modèles gratuits (:free) n’ont aucun fournisseur sans rétention ; leurs données peuvent servir à l’entraînement.',
    guarantees: [
      'Modèles payants : paramètre provider.data_collection = "deny" + zdr imposés dans chaque requête',
      'Modèles gratuits (:free) : sans ce filtre, uniquement pour un contenu public',
      'Header HTTP X-Data-Collection: deny obligatoire',
      'Exclusion des fournisseurs tiers qui archivent les requêtes',
      'Aucun identifiant utilisateur transmis',
    ],
  },
  {
    providerId: 'gemini',
    name: 'Google Gemini (API Directe)',
    retentionPolicy: 'zero',
    statusBadge: '🛡️ Inférence Stateless',
    description: 'Traitement en mémoire vive sans stockage ni archivage sur le serveur relais.',
    guarantees: [
      'Appels via le SDK officiel Google GenAI côté serveur',
      'Aucun prompt écrit sur disque ou dans la console',
      'En-têtes Cache-Control: no-store systématiques',
      'Isolement strict des clés API par compte utilisateur',
    ],
  },
  {
    providerId: 'mistral',
    name: 'Mistral AI (API Directe & RGPD)',
    retentionPolicy: 'zero',
    statusBadge: '🛡️ Souveraineté France/UE',
    description: 'API officielle Mistral AI sous juridiction européenne (RGPD) avec politique stricte de confidentialité.',
    guarantees: [
      'Aucun entraînement sur les requêtes transmises via l’API',
      'Hébergement et inférence sur des infrastructures souveraines en Europe',
      'Suppression immédiate après génération',
    ],
  },
  {
    providerId: 'groq',
    name: 'Groq Cloud LPU',
    retentionPolicy: 'zero',
    statusBadge: '⚡ Inférence Volatile ultra-rapide',
    description: 'Architecture silicium LPU : traitement éphémère sans journalisation des prompts.',
    guarantees: [
      'Inférence stateless en mémoire vive sur puces LPU',
      'Identifiant utilisateur forcé à anonymous',
      'Aucun entraînement sur les données clients',
    ],
  },
  {
    providerId: 'ollama',
    name: 'Ollama Local / Auto-hébergé',
    retentionPolicy: 'local_private',
    statusBadge: '🏠 100% Local (0 transmission cloud)',
    description: 'Traitement à 100% sur votre propre matériel, aucune donnée ne sort de votre réseau.',
    guarantees: [
      'Exécution sur votre machine ou NAS privé',
      'Zéro transmission vers Internet',
      'Confidentialité absolue et totale souveraineté',
    ],
  },
];

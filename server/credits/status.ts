/**
 * Statut des services IA : HONNÊTE. On ne publie que ce qui est mesuré.
 *  - « configured » = une clé est présente côté serveur (ce n'est PAS une preuve qu'elle est valide
 *    ni qu'il reste des crédits : aucun appel fournisseur n'est fait ici) ;
 *  - « not_configured » = pas de clé serveur (l'utilisateur peut fournir la sienne) ;
 *  - aucun solde, aucun « illimité », aucun « opérationnel » n'est affirmé sans mesure.
 */
export type CreditsServiceStatus = 'configured' | 'not_configured' | 'no_key_required';

export interface CreditsService {
  id: string;
  name: string;
  type: string;
  status: CreditsServiceStatus;
  isFree: boolean;
  /** Texte descriptif, jamais un solde. */
  quota: string;
  /** Toujours null : le solde réel n'est pas mesuré par cette route. */
  balance: null;
  creditBalance: string;
  measured: false;
  badge: string;
  link?: string;
  desc: string;
}

export interface CreditsStatusData {
  timestamp: string;
  summary: { configuredCount: number; totalCount: number; measured: false; note: string };
  services: CreditsService[];
}

const NOT_MEASURED = 'Solde non mesuré';

interface Def {
  id: string;
  name: string;
  type: string;
  envKeys: string[];
  noKey?: boolean;
  isFree: boolean;
  badge: string;
  link: string;
  desc: string;
}

const DEFS: Def[] = [
  { id: 'gemini-banana', name: 'Gemini (texte, images)', type: 'image_and_text', envKeys: ['GEMINI_API_KEY'], isFree: false, badge: 'Clé serveur', link: 'https://aistudio.google.com', desc: 'Génération de texte et d’images via l’API Gemini.' },
  { id: 'minimax-hailuo', name: 'MiniMax Image-01 & Hailuo', type: 'image_and_video', envKeys: ['MINIMAX_API_KEY'], isFree: false, badge: 'Clé API', link: 'https://platform.minimax.io/console/access', desc: 'Images et vidéos via l’API MiniMax.' },
  { id: 'krea-studio', name: 'Krea.ai', type: 'image', envKeys: ['KREA_API_KEY'], isFree: false, badge: 'Token API', link: 'https://www.krea.ai/settings/api-tokens', desc: 'Images via l’API Krea.' },
  { id: 'groq-cloud', name: 'Groq Cloud', type: 'text_llm', envKeys: ['GROQ_API_KEY'], isFree: false, badge: 'Clé API', link: 'https://console.groq.com', desc: 'Texte via Groq ; limites selon votre palier.' },
  { id: 'mistral', name: 'Mistral', type: 'text_llm', envKeys: ['MISTRAL_API_KEY'], isFree: false, badge: 'Clé API', link: 'https://console.mistral.ai', desc: 'Texte via Mistral.' },
  { id: 'huggingface', name: 'Hugging Face', type: 'text_llm', envKeys: ['HF_TOKEN'], isFree: false, badge: 'Jeton HF', link: 'https://huggingface.co/settings/tokens', desc: 'Modèles ouverts via le routeur HF ; 0 crédit inclus en compte gratuit, 2 $/mois en PRO.' },
  { id: 'openrouter', name: 'OpenRouter', type: 'text_llm', envKeys: ['OPENROUTER_API_KEY'], isFree: false, badge: 'Clé API', link: 'https://openrouter.ai', desc: 'Passerelle multi-modèles ; les modèles :free ont des limites propres.' },
  { id: 'anthropic', name: 'Anthropic Claude', type: 'text_llm', envKeys: ['ANTHROPIC_API_KEY'], isFree: false, badge: 'Clé API', link: 'https://platform.claude.com/settings/keys', desc: 'Texte via Claude.' },
];

export function buildCreditsStatus(env: NodeJS.ProcessEnv, now: Date = new Date()): CreditsStatusData {
  const services: CreditsService[] = DEFS.map((d) => {
    const present = d.noKey ? false : d.envKeys.some((k) => Boolean(env[k]?.trim()));
    const status: CreditsServiceStatus = d.noKey ? 'no_key_required' : present ? 'configured' : 'not_configured';
    return {
      id: d.id,
      name: d.name,
      type: d.type,
      status,
      isFree: d.isFree,
      quota: status === 'configured' ? 'Clé serveur présente (validité non vérifiée)' : status === 'no_key_required' ? 'Aucune clé requise (disponibilité non vérifiée)' : 'Pas de clé serveur',
      balance: null,
      creditBalance: NOT_MEASURED,
      measured: false,
      badge: d.badge,
      link: d.link,
      desc: d.desc,
    };
  });
  const configuredCount = services.filter((s) => s.status === 'configured').length;
  return {
    timestamp: now.toISOString(),
    summary: {
      configuredCount,
      totalCount: services.length,
      measured: false,
      note: 'Présence des clés uniquement. Les soldes et quotas restants ne sont pas interrogés : un fournisseur peut encore refuser une requête (clé invalide, crédit épuisé, limite atteinte) et l’erreur réelle vous sera alors renvoyée.',
    },
    services,
  };
}

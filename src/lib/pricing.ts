import { ModelSpec, AIProviderId, ModelCapability, ModelSortOption, Attachment, ApiKeyRecord } from '../types';
import { liveModelLabel, setLiveModelLabels } from './liveModelLabels';
import { inferProviderFromModelId } from './modelDefaults';
import { providerDocsUrl, providerKeyUrl, providerPricingUrl } from './providerUrls';
import { FX_MAX, FX_MIN, type PricingCatalog } from './pricingCatalog';

/** Taux de repli (dernier recours) tant qu'aucun catalogue de tarifs n'a été appliqué. */
export const DEFAULT_USD_TO_EUR = 0.92;
let usdToEur = DEFAULT_USD_TO_EUR;

/** Taux USD → EUR courant (mis à jour par le catalogue de tarifs dynamique, cf. pricingCatalog.ts). */
export function getUsdToEur(): number {
  return usdToEur;
}

export function setUsdToEur(rate: number): void {
  if (Number.isFinite(rate) && rate >= FX_MIN && rate <= FX_MAX) usdToEur = rate;
}

export const CAPABILITY_METADATA: Record<
  ModelCapability,
  { label: string; icon: string; description: string; tagColor: string }
> = {
  text: {
    label: 'Texte & Chat',
    icon: '💬',
    description: 'Conversation, rédaction, synthèse et questions-réponses standard.',
    tagColor: 'bg-zinc-500/10 text-zinc-300 border-zinc-500/30',
  },
  vision: {
    label: 'Vision & Images',
    icon: '🖼️',
    description: 'Ingestion et analyse fine d’images, photos, diagrammes, graphiques et captures.',
    tagColor: 'bg-purple-500/10 text-purple-300 border-purple-500/30',
  },
  pdf: {
    label: 'Docs & PDF',
    icon: '📄',
    description: 'Lecture de documents volumineux, contrats, bilans comptables et rapports multi-pages.',
    tagColor: 'bg-blue-500/10 text-blue-300 border-blue-500/30',
  },
  video: {
    label: 'Vidéo & Clips',
    icon: '🎬',
    description: 'Compréhension de flux vidéo, détection d’actions et analyse d’extraits temporels.',
    tagColor: 'bg-rose-500/10 text-rose-300 border-rose-500/30',
  },
  audio: {
    label: 'Audio & Voix',
    icon: '🎙️',
    description: 'Transcription et traitement multimodal de messages audio.',
    tagColor: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30',
  },
  code: {
    label: 'Code & Dev',
    icon: '⚡',
    description: 'Génération de code TypeScript/Python/SQL, architecture, debug et refactoring.',
    tagColor: 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30',
  },
  reasoning: {
    label: 'Raisonnement CoT',
    icon: '🧠',
    description: 'Chaîne de pensée approfondie (Deep Think) pour logique complexe, maths et déductions.',
    tagColor: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
  },
  web: {
    label: 'Recherche Web',
    icon: '🌐',
    description: 'Recherche Google Grounding en temps réel avec sources vérifiées et actualisées.',
    tagColor: 'bg-teal-500/10 text-teal-300 border-teal-500/30',
  },
  fast: {
    label: 'Ultra-Rapide',
    icon: '🚀',
    description: 'Latence ultra-faible et débit élevé (>150 tokens/seconde).',
    tagColor: 'bg-lime-500/10 text-lime-300 border-lime-500/30',
  },
  long: {
    label: 'Contexte Long (≥200k)',
    icon: '📚',
    description: 'Capacité d’ingérer des livres entiers ou des bases de code complètes en un seul prompt.',
    tagColor: 'bg-indigo-500/10 text-indigo-300 border-indigo-500/30',
  },
  imagegen: {
    label: 'Génération Visuelle',
    icon: '🎨',
    description: 'Création d’illustrations et d’images haute résolution.',
    tagColor: 'bg-pink-500/10 text-pink-300 border-pink-500/30',
  },
  streaming: {
    label: 'Streaming Temps Réel',
    icon: '🌊',
    description: 'Génération continue et affichage instantané token par token.',
    tagColor: 'bg-teal-500/10 text-teal-300 border-teal-500/30',
  },
  toolCalling: {
    label: 'Appel d’Outils (Tools)',
    icon: '🛠️',
    description: 'Capacité d’invoquer des fonctions, calculatrices, recherches et APIs externes.',
    tagColor: 'bg-indigo-500/10 text-indigo-300 border-indigo-500/30',
  },
  structuredOutput: {
    label: 'Sortie Structurée (JSON)',
    icon: '📊',
    description: 'Respect strict des schémas JSON et formats de données typés.',
    tagColor: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30',
  },
  imageGeneration: {
    label: 'Génération d’Images',
    icon: '🎨',
    description: 'Création d’images et œuvres graphiques depuis une description textuelle.',
    tagColor: 'bg-pink-500/10 text-pink-300 border-pink-500/30',
  },
  imageEditing: {
    label: 'Édition d’Images',
    icon: '🖌️',
    description: 'Modification, inpainting et transformation d’images existantes.',
    tagColor: 'bg-violet-500/10 text-violet-300 border-violet-500/30',
  },
  videoGeneration: {
    label: 'Génération Vidéo',
    icon: '🎥',
    description: 'Synthèse de séquences vidéo et animations dynamiques.',
    tagColor: 'bg-rose-500/10 text-rose-300 border-rose-500/30',
  },
};

export const PROVIDER_METADATA: Partial<
  Record<
    AIProviderId | 'cloudflare' | 'fal',
    { label: string; emoji: string; region: string; hint: string; hasFreeTier: boolean; directBrowserCORS: boolean; keyUrl: string; description?: string; docsUrl?: string; pricingUrl?: string }
  >
> = {
  gemini: {
    label: 'Google Gemini (Serveur ou Clé Perso)',
    emoji: '✨',
    region: 'Global / UE',
    hint: 'Prêt à l’emploi via le backend natif de l’application ou votre clé API. Multimodal natif (vision, code, audio, vidéo) avec contexte 1M-2M tokens.',
    hasFreeTier: true,
    directBrowserCORS: true,
    keyUrl: providerKeyUrl('gemini'),
    description: "Gratuit (quota généreux) avec une clé Google AI Studio ; payant au-delà.",
  },
  google: {
    label: 'Google Gemini (Serveur ou Clé Perso)',
    emoji: '✨',
    region: 'Global / UE',
    hint: 'Prêt à l’emploi via le backend natif de l’application ou votre clé API. Multimodal natif (vision, code, audio, vidéo) avec contexte 1M-2M tokens.',
    hasFreeTier: true,
    directBrowserCORS: true,
    keyUrl: providerKeyUrl('gemini'),
    description: "Gratuit (quota généreux) avec une clé Google AI Studio ; payant au-delà.",
  },
  openrouter: {
    label: 'OpenRouter (Catalogue Multi-IA 300+)',
    emoji: '🔀',
    region: 'Routage mondial unifié',
    hint: 'Passerelle universelle donnant accès à 300+ modèles (Claude Sonnet 5.5, DeepSeek V4 Pro, GPT-4o, Qwen 2.5 Coder, GPT-OSS...) avec une seule clé.',
    hasFreeTier: true,
    directBrowserCORS: true,
    keyUrl: providerKeyUrl('openrouter'),
    description: "Modèles « :free » gratuits (quota limité) ; sinon crédits prépayés.",
  },
  anthropic: {
    label: 'Anthropic Claude (Sonnet & Haiku)',
    emoji: '🧠',
    region: 'USA / Global',
    hint: 'Modèles de raisonnement avancé et codage fluide avec Claude Sonnet 5.5 et Claude Haiku 5.5.',
    hasFreeTier: false,
    directBrowserCORS: false,
    keyUrl: providerKeyUrl('anthropic'),
    description: "Payant uniquement (pas d’offre gratuite) ; crédits prépayés.",
  },
  openai: {
    label: 'OpenAI (GPT-4o & o3-mini)',
    emoji: '🟢',
    region: 'USA / Global',
    hint: 'Génération de texte et raisonnement scientifique avec GPT-4o, GPT-4o-mini et o3-mini.',
    hasFreeTier: false,
    directBrowserCORS: false,
    keyUrl: providerKeyUrl('openai'),
    description: "Payant uniquement ; crédits prépayés.",
  },
  deepseek: {
    label: 'DeepSeek (V3 Chat & Reasoner)',
    emoji: '🐳',
    region: 'Asie / Global',
    hint: 'Raisonnement CoT ouvert (DeepSeek V4 Pro) et codage haute précision (DeepSeek V4.1 Flash) à tarif ultra-compétitif.',
    hasFreeTier: false,
    directBrowserCORS: false,
    keyUrl: providerKeyUrl('deepseek'),
    description: "Payant, très bon marché ; recharge prépayée.",
  },
  mistral: {
    label: 'Mistral AI (Large 2 & Codestral)',
    emoji: '🌬️',
    region: 'France / UE (Souveraineté RGPD)',
    hint: 'Champion français de l’IA. L’offre gratuite n’inclut plus l’API : une clé payante est requise.',
    hasFreeTier: false,
    directBrowserCORS: false,
    keyUrl: providerKeyUrl('mistral'),
    description: "Payant uniquement : l’offre gratuite n’inclut plus l’API.",
  },
  groq: {
    label: 'Groq Cloud (GPT-OSS 120B & 20B)',
    emoji: '⚡',
    region: 'Inférence LPU Haute Vitesse',
    hint: 'Inférence ultra-rapide (>500 tokens/sec) sur processeurs LPU avec GPT-OSS 120B et Qwen3.8 27B 8x7B. Quotas gratuits très généreux.',
    hasFreeTier: true,
    directBrowserCORS: false,
    keyUrl: providerKeyUrl('groq'),
    description: "Palier gratuit généreux (limites de débit) ; payant à la demande.",
  },
  qwen: {
    label: 'Qwen / DashScope (2.5 Coder & Max)',
    emoji: '🌐',
    region: 'Asie / Global',
    hint: 'Modèles de référence pour le code (Qwen 2.5 Coder 32B) et la logique mathématique.',
    hasFreeTier: true,
    directBrowserCORS: false,
    keyUrl: providerKeyUrl('qwen'),
    description: "Quota gratuit par modèle (puis payant) ; la clé dépend de la région choisie.",
  },
  agnes: {
    label: 'Agnes AI (Agent Intelligent & Multimodal)',
    emoji: '🌸',
    region: 'France / Suisse (Zéro Rétention)',
    hint: 'Orchestration d’agents d’élite, raisonnement scientifique et modèles Agnes 2.5 Flash (512k) avec confidentialité absolue.',
    hasFreeTier: true,
    directBrowserCORS: false,
    keyUrl: providerKeyUrl('agnes'),
    description: "Quota gratuit limité ; payant au-delà.",
  },
  venice: {
    label: 'Venice AI (Zero Censorship & Privacy)',
    emoji: '🎭',
    region: 'Suisse / Décentralisé',
    hint: 'Inférence décentralisée et respect absolu de la vie privée sans conservation des logs.',
    hasFreeTier: false,
    directBrowserCORS: false,
    keyUrl: providerKeyUrl('venice'),
    description: "Payant (abonnement Pro ou crédits) ; modèles non censurés.",
  },
  pollinations: {
    label: 'Pollinations AI',
    emoji: '🌸',
    region: 'Global',
    hint: 'Clé secrète sk_ ; la génération peut consommer le solde Pollen et être facturée.',
    hasFreeTier: false,
    directBrowserCORS: false,
    keyUrl: providerKeyUrl('pollinations'),
    description: 'Clé secrète requise ; coût selon le modèle et le solde du compte.',
  },
  huggingface: {
    label: 'Hugging Face (Inference Providers)',
    emoji: '🤗',
    region: 'Global',
    hint: 'Routeur compatible OpenAI vers des modèles open-weight ; jeton fine-grained « Make calls to Inference Providers ».',
    hasFreeTier: false,
    directBrowserCORS: false,
    keyUrl: providerKeyUrl('huggingface'),
    description: "Payant à l'usage (compte gratuit : 0 crédit ; PRO : 2 $/mois inclus).",
  },
  krea: {
    label: 'Krea AI (Génération & Retouche Visuelle)',
    emoji: '🎨',
    region: 'Global',
    hint: 'Studio visuel et génération d’images photoréalistes en temps réel.',
    hasFreeTier: false,
    directBrowserCORS: false,
    keyUrl: providerKeyUrl('krea'),
    description: "Payant (solde API prépayé).",
  },
  minimax: {
    label: 'MiniMax Video & Audio',
    emoji: '🎬',
    region: 'Global',
    hint: 'Synthèse vidéo et audio de qualité cinématographique.',
    hasFreeTier: false,
    directBrowserCORS: false,
    keyUrl: providerKeyUrl('minimax'),
    description: "Crédits à l’achat ; la clé dépend de la région (International ≠ Chine).",
  },
  cloudflare: {
    label: 'Cloudflare Workers AI (Images & Texte)',
    emoji: '☁️',
    region: 'Global',
    hint: 'Filet de secours gratuit (10 000 Neurons/jour, réinitialisation à 00:00 UTC). Jeton API (permission Workers AI) : dash.cloudflare.com/profile/api-tokens, plus l’Account ID dans Réglages. Sur un forfait Cloudflare payant, le dépassement peut être facturé ; Nexus ne mesure pas ce quota.',
    hasFreeTier: true,
    directBrowserCORS: false,
    keyUrl: providerKeyUrl('cloudflare'),
    docsUrl: providerDocsUrl('cloudflare'),
    pricingUrl: providerPricingUrl('cloudflare'),
    description: "10 000 Neurons/jour inclus ; au-delà, un forfait Cloudflare payant peut être facturé. Jeton API et Account ID requis.",
  },
  meta: {
    label: 'Meta Muse',
    emoji: '🔷',
    region: 'Global',
    hint: 'Modèles Muse (Wonder, Spark, Ember) de Meta, payants à l’usage : aucun palier gratuit, carte bancaire à valider sur dev.meta.ai. Nexus les place après vos modèles gratuits et demande votre accord avec une estimation (≈). La rétention zéro n’est pas garantie : à éviter pour des données sensibles.',
    hasFreeTier: false,
    directBrowserCORS: false,
    keyUrl: providerKeyUrl('meta'),
    docsUrl: providerDocsUrl('meta'),
    pricingUrl: providerPricingUrl('meta'),
    description: 'Payant à l’usage (Wonder ≈ 4 $ / 20 $ par million de jetons entrée / sortie). Pas de rétention zéro garantie.',
  },
  ifm: {
    label: 'IFM K2 Horizon',
    emoji: '🧭',
    region: 'Global',
    hint: 'API texte gratuite : 10 millions de tokens par jour et par clé (réinitialisation à 00:00 UTC). Créer une clé sur platform.ifm.ai/api-keys. Pas d’images en entrée.',
    hasFreeTier: true,
    directBrowserCORS: false,
    keyUrl: providerKeyUrl('ifm'),
    docsUrl: providerDocsUrl('ifm'),
    pricingUrl: providerPricingUrl('ifm'),
    description: "Gratuit : 10 M tokens/jour et par clé ; texte seulement.",
  },
  zai: {
    label: 'Z.ai (GLM)',
    emoji: '🟢',
    region: 'International / Chine (optionnelle)',
    hint: 'GLM-4.7-Flash (texte) et GLM-4.6V-Flash (vision) gratuits. Clé : z.ai/manage-apikey/apikey-list. Région Chine optionnelle (clés non interchangeables). Aucun quota journalier publié.',
    hasFreeTier: true,
    directBrowserCORS: false,
    keyUrl: providerKeyUrl('zai'),
    docsUrl: providerDocsUrl('zai'),
    pricingUrl: providerPricingUrl('zai'),
    description: "Gratuit (texte et vision). Gérer les refus 429 : aucun quota publié.",
  },
  fal: {
    label: 'fal.ai (Images & Vidéo)',
    emoji: '🚀',
    region: 'Global',
    hint: 'Plateforme d’inférence média (images, vidéo) avec modèles FLUX, Kling, etc.',
    hasFreeTier: false,
    directBrowserCORS: false,
    keyUrl: providerKeyUrl('fal'),
    description: 'Payant à l’usage (crédits prépayés).',
  },
  other: {
    label: 'Clé Personnalisée / Autre API',
    emoji: '🔑',
    region: 'Personnalisé',
    hint: 'Point de terminaison personnalisé ou clé tierce compatible OpenAI / REST.',
    hasFreeTier: false,
    directBrowserCORS: false,
    keyUrl: '',
  },
};

export const MASTER_MODELS_CATALOG: ModelSpec[] = [
  // ==========================================
  // 1. GOOGLE GEMINI (API DIRECTE OFFICIELLE)
  // ==========================================
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash (Défaut chat · Réflexion · Vision Native & 1M Contexte)',
    provider: 'gemini',
    caps: ['text', 'vision', 'pdf', 'audio', 'video', 'long', 'fast', 'web', 'code', 'reasoning'],
    tier: 1,
    cost: 'free',
    contextWindow: '1M tokens (1 048 576)',
    contextWindowNum: 1048576,
    maxOutputTokens: 8192,
    speedTps: 150,
    status: 'available',
    freeTier: true,
    rpm: 15,
    tpm: '1M',
    rpd: 1500,
    tpd: 'Infinie (1M ctx max)',
    priorityOrder: 0,
    description: 'Chef d’Orchestre Suprême Multimodal (Vision HD, Audio, Vidéo, Code). Analyse de documents massifs jusqu’à 1 Million de tokens, raisonnement cognitif étendu et pilotage/délégation automatique vers toutes les autres API.',
    // Palier payant officiel (ai.google.dev/gemini-api/docs/pricing, relevé 30/11/2026) ; gratuit sur le palier gratuit.
    pricing: { promptPerM: 0.75, completionPerM: 3.75 },
    capabilitiesDetailed: {
      vision: true,
      audio: true,
      video: true,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'gemini-3.5-flash',
    label: 'Gemini 3.5 Flash (Repli rapide · Vision Native & 1M Contexte)',
    provider: 'gemini',
    caps: ['text', 'vision', 'pdf', 'audio', 'video', 'long', 'fast', 'web', 'code', 'reasoning'],
    tier: 1,
    cost: 'free',
    contextWindow: '1M tokens (1 048 576)',
    contextWindowNum: 1048576,
    maxOutputTokens: 8192,
    speedTps: 220,
    status: 'available',
    freeTier: true,
    rpm: 15,
    tpm: '1M',
    rpd: 1500,
    tpd: 'Infinie (1M ctx max)',
    priorityOrder: 1,
    description: 'Chef d’Orchestre Suprême Multimodal (Vision HD, Audio, Vidéo, Code). Analyse de documents massifs jusqu’à 1 Million de tokens, raisonnement cognitif étendu et pilotage/délégation automatique vers toutes les autres API.',
    // Palier payant officiel (ai.google.dev/gemini-api/docs/pricing, relevé 30/11/2026) ; gratuit sur le palier gratuit.
    pricing: { promptPerM: 0.75, completionPerM: 3.75 },
    capabilitiesDetailed: {
      vision: true,
      audio: true,
      video: true,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'gemini-3.1-pro-preview',
    label: 'Gemini 3.1 Pro (Google Direct · 2M Contexte · Raisonnement Élite)',
    provider: 'gemini',
    caps: ['text', 'vision', 'pdf', 'audio', 'video', 'long', 'code', 'reasoning'],
    tier: 4,
    cost: 'cheap',
    contextWindow: '2M tokens',
    contextWindowNum: 2097152,
    maxOutputTokens: 8192,
    speedTps: 110,
    status: 'available',
    freeTier: false,
    priorityOrder: 2,
    description: 'Modèle de raisonnement maximal avec fenêtre de 2 millions de tokens. Idéal pour l’audit de code massif, la vision complexe et les architectures logicielles lourdes.',
    pricing: { promptPerM: 2.0, completionPerM: 12.0 }, // officiel (≤ 200k jetons), relevé 30/11/2026
    capabilitiesDetailed: {
      vision: true,
      audio: true,
      video: true,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite (Notes · Web Studio · ORB · 1M Contexte)',
    provider: 'gemini',
    caps: ['text', 'vision', 'pdf', 'audio', 'video', 'long', 'fast', 'code'],
    tier: 1,
    cost: 'free',
    contextWindow: '1M tokens',
    contextWindowNum: 1048576,
    maxOutputTokens: 8192,
    speedTps: 280,
    status: 'available',
    freeTier: true,
    priorityOrder: 3,
    description: 'Inférence ultra-rapide à latence minimale pour interactions en direct, streaming continu et vision rapide.',
    pricing: { promptPerM: 0.30, completionPerM: 2.50 }, // palier payant officiel, relevé 30/11/2026
    capabilitiesDetailed: {
      vision: true,
      audio: true,
      video: true,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },

  // ==========================================
  // 2. MISTRAL AI (API DIRECTE OFFICIELLE)
  // ==========================================
  {
    id: 'mistral/mistral-large-latest',
    label: 'Mistral Large 2 (Mistral AI Direct)',
    provider: 'mistral',
    caps: ['text', 'code', 'reasoning', 'long'],
    tier: 4,
    cost: 'cheap',
    contextWindow: '128K tokens',
    contextWindowNum: 128000,
    maxOutputTokens: 8192,
    speedTps: 110,
    status: 'available',
    freeTier: false,
    priorityOrder: 4,
    description: 'Modèle souverain français de premier plan. Raisonnement de pointe, multilingue et conformité RGPD.',
    pricing: { promptPerM: 2.0, completionPerM: 6.0 },
    capabilitiesDetailed: {
      vision: false,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'mistral/codestral-latest',
    label: 'Codestral (Mistral AI Direct · 256K Contexte)',
    provider: 'mistral',
    caps: ['text', 'code', 'fast', 'reasoning', 'long'],
    tier: 3,
    cost: 'cheap',
    contextWindow: '256K tokens',
    contextWindowNum: 256000,
    maxOutputTokens: 8192,
    speedTps: 130,
    status: 'available',
    freeTier: false,
    priorityOrder: 5,
    description: 'Modèle de codage de précision par Mistral AI : 80+ langages informatiques et 256k tokens de contexte.',
    pricing: { promptPerM: 0.30, completionPerM: 0.90 },
    capabilitiesDetailed: {
      vision: false,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'mistral/ministral-8b-latest',
    label: 'Ministral 8B (Mistral AI Direct)',
    provider: 'mistral',
    caps: ['text', 'fast', 'code'],
    tier: 2,
    cost: 'cheap',
    contextWindow: '128K tokens',
    contextWindowNum: 128000,
    maxOutputTokens: 8192,
    speedTps: 160,
    status: 'available',
    freeTier: false,
    priorityOrder: 6,
    description: 'Modèle ultra-léger et rapide pour les requêtes courtes, la réécriture et les tâches instantanées.',
    pricing: { promptPerM: 0.10, completionPerM: 0.10 },
    capabilitiesDetailed: {
      vision: false,
      audio: false,
      video: false,
      code: true,
      reasoning: false,
      toolCalling: true,
      agent: false,
    },
  },

  // ==========================================
  // 3. OPENROUTER (PASSERELLE UNIVERSELLE)
  // ==========================================
  {
    id: 'openrouter/free',
    label: 'OpenRouter Free Router (100% Gratuit · Zéro Crédit)',
    provider: 'openrouter',
    caps: ['text', 'code', 'vision', 'reasoning', 'fast', 'long'],
    tier: 1,
    cost: 'free',
    contextWindow: '128K - 1M tokens',
    contextWindowNum: 128000,
    maxOutputTokens: 8192,
    speedTps: 150,
    status: 'available',
    freeTier: true,
    openRouterTier: 'free_router',
    priorityOrder: 7,
    description: 'Routeur 100% gratuit officiel OpenRouter (https://openrouter.ai/openrouter/free). Sélectionne automatiquement parmi les modèles IA gratuits actifs.',
    pricing: { promptPerM: 0, completionPerM: 0 },
    capabilitiesDetailed: {
      vision: true,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'openrouter/auto',
    label: 'OpenRouter Auto (Routage Dynamique Pro)',
    provider: 'openrouter',
    caps: ['text', 'code', 'vision', 'reasoning', 'fast', 'long'],
    tier: 3,
    cost: 'paid',
    contextWindow: '128K - 2M tokens',
    contextWindowNum: 128000,
    maxOutputTokens: 8192,
    speedTps: 140,
    status: 'available',
    freeTier: false,
    openRouterTier: 'paid_router',
    priorityOrder: 8,
    description: 'Routeur intelligent payant OpenRouter achemine dynamiquement chaque requête vers le meilleur modèle selon le prompt.',
    pricing: { promptPerM: 1.5, completionPerM: 6.0 },
    capabilitiesDetailed: {
      vision: true,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'openrouter/anthropic/claude-sonnet-5.5',
    label: 'Claude Sonnet 5.5 (Anthropic Flagship via OpenRouter)',
    provider: 'openrouter',
    caps: ['text', 'vision', 'pdf', 'code', 'reasoning', 'long', 'fast'],
    tier: 4,
    cost: 'paid',
    contextWindow: '200K tokens',
    contextWindowNum: 200000,
    maxOutputTokens: 16384,
    speedTps: 120,
    status: 'available',
    freeTier: false,
    openRouterTier: 'paid_model',
    priorityOrder: 8.5,
    description: 'Modèle vedette Anthropic : raisonnement hybride de pointe, vision haute fidélité et génération de code d’élite.',
    pricing: { promptPerM: 3.0, completionPerM: 15.0 },
    capabilitiesDetailed: {
      vision: true,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'openrouter/openai/gpt-6.1-sol',
    label: 'GPT-6.1 Sol (OpenAI Flagship via OpenRouter)',
    provider: 'openrouter',
    caps: ['text', 'vision', 'code', 'reasoning', 'fast', 'long'],
    tier: 4,
    cost: 'paid',
    contextWindow: '256K tokens',
    contextWindowNum: 256000,
    maxOutputTokens: 16384,
    speedTps: 140,
    status: 'available',
    freeTier: false,
    openRouterTier: 'paid_model',
    priorityOrder: 8.8,
    description: 'Modèle frontière OpenAI multi-agents et raisonnement logique profond via OpenRouter.',
    pricing: { promptPerM: 2.5, completionPerM: 10.0 },
    capabilitiesDetailed: {
      vision: true,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'openrouter/nvidia/nemotron-3.5-lightning:free',
    label: 'Nemotron 3.5 Lightning Free (NVIDIA 1M tokens · OpenRouter)',
    provider: 'openrouter',
    caps: ['text', 'code', 'reasoning', 'fast', 'long'],
    tier: 1,
    cost: 'free',
    contextWindow: '1M tokens',
    contextWindowNum: 1000000,
    maxOutputTokens: 8192,
    speedTps: 220,
    status: 'available',
    freeTier: true,
    openRouterTier: 'free_model',
    priorityOrder: 7.4,
    description: 'Modèle NVIDIA Nemotron 3.5 Lightning à vitesse fulgurante et contexte géant de 1 million de tokens, 100% gratuit.',
    pricing: { promptPerM: 0, completionPerM: 0 },
    capabilitiesDetailed: {
      vision: false,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'openrouter/anthropic/claude-sonnet-4.5',
    label: 'Claude Sonnet 4.5 (Anthropic via OpenRouter)',
    provider: 'openrouter',
    caps: ['text', 'vision', 'pdf', 'code', 'reasoning', 'long'],
    tier: 4,
    cost: 'paid',
    contextWindow: '200K tokens',
    contextWindowNum: 200000,
    maxOutputTokens: 8192,
    speedTps: 100,
    status: 'available',
    freeTier: false,
    openRouterTier: 'paid_model',
    priorityOrder: 9,
    description: 'Raisonnement et ingénierie de code de pointe via la passerelle OpenRouter.',
    pricing: { promptPerM: 3.0, completionPerM: 15.0 },
    capabilitiesDetailed: {
      vision: true,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },

  {
    id: 'openrouter/openai/gpt-4o',
    label: 'GPT-4o (OpenAI via OpenRouter)',
    provider: 'openrouter',
    caps: ['text', 'vision', 'pdf', 'code', 'reasoning', 'long', 'fast'],
    tier: 3,
    cost: 'paid',
    contextWindow: '128K tokens',
    contextWindowNum: 128000,
    maxOutputTokens: 8192,
    speedTps: 110,
    status: 'available',
    freeTier: false,
    openRouterTier: 'paid_model',
    priorityOrder: 11,
    description: 'Modèle multimodal phare d’OpenAI pour vision, calcul et logique générale accessible via clé OpenRouter.',
    pricing: { promptPerM: 2.50, completionPerM: 10.0 },
    capabilitiesDetailed: {
      vision: true,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'openrouter/openai/gpt-5-nano',
    label: 'GPT-5 Nano (OpenAI via OpenRouter)',
    provider: 'openrouter',
    caps: ['text', 'code', 'reasoning', 'long'],
    tier: 4,
    cost: 'cheap',
    contextWindow: '400K tokens',
    contextWindowNum: 400000,
    maxOutputTokens: 128000,
    speedTps: 80,
    status: 'available',
    freeTier: false,
    openRouterTier: 'paid_model',
    priorityOrder: 12,
    description: 'Raisonnement léger OpenAI, le moins cher de la gamme (remplace o3-mini).',
    pricing: { promptPerM: 0.05, completionPerM: 0.4 },
    capabilitiesDetailed: {
      vision: false,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'openrouter/deepseek/deepseek-chat',
    label: 'DeepSeek Chat (DeepSeek via OpenRouter)',
    provider: 'openrouter',
    caps: ['text', 'code', 'fast', 'long'],
    tier: 2,
    cost: 'cheap',
    contextWindow: '163K tokens',
    contextWindowNum: 163840,
    maxOutputTokens: 8192,
    speedTps: 130,
    status: 'available',
    freeTier: false,
    openRouterTier: 'paid_model',
    priorityOrder: 14,
    description: 'Modèle généraliste ultra-économique pour rédaction et code via OpenRouter.',
    pricing: { promptPerM: 0.32, completionPerM: 0.89 },
    capabilitiesDetailed: {
      vision: false,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'openrouter/deepseek/deepseek-v4.1-flash',
    label: 'DeepSeek V4.1 Flash (DeepSeek via OpenRouter)',
    provider: 'openrouter',
    caps: ['text', 'code', 'fast', 'long'],
    tier: 2,
    cost: 'cheap',
    contextWindow: '1M tokens',
    contextWindowNum: 1000000,
    maxOutputTokens: 32768,
    speedTps: 100,
    status: 'available',
    freeTier: false,
    openRouterTier: 'paid_model',
    priorityOrder: 15,
    description: 'DeepSeek V4.1 Flash via OpenRouter : 1M de contexte, outils et JSON, ~0,02 $/M en entrée et 1 $/M en sortie (payant, non rétention imposée).',
    pricing: { promptPerM: 0.02, completionPerM: 1.0 },
    capabilitiesDetailed: {
      vision: false,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'openrouter/deepseek/deepseek-v4-pro',
    label: 'DeepSeek V4 Pro (DeepSeek via OpenRouter)',
    provider: 'openrouter',
    caps: ['text', 'code', 'fast', 'long'],
    tier: 2,
    cost: 'cheap',
    contextWindow: '1M tokens',
    contextWindowNum: 1000000,
    maxOutputTokens: 32768,
    speedTps: 100,
    status: 'available',
    freeTier: false,
    openRouterTier: 'paid_model',
    priorityOrder: 15,
    description: 'DeepSeek V4 Pro via OpenRouter : raisonnement approfondi, 1M de contexte, ~0,9 $/M en entrée et 1,5 $/M en sortie.',
    pricing: { promptPerM: 0.9, completionPerM: 1.5 },
    capabilitiesDetailed: {
      vision: false,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'openrouter/moonshotai/kimi-k2.5',
    label: 'Kimi K2.5 (Moonshot via OpenRouter)',
    provider: 'openrouter',
    caps: ['text', 'code', 'fast', 'long'],
    tier: 2,
    cost: 'cheap',
    contextWindow: '262K tokens',
    contextWindowNum: 262144,
    maxOutputTokens: 32768,
    speedTps: 100,
    status: 'available',
    freeTier: false,
    openRouterTier: 'paid_model',
    priorityOrder: 15,
    description: 'Kimi K2.5 de Moonshot via OpenRouter : agent, code et outils, 262K de contexte, ~0,5 $/M en entrée et 2,5 $/M en sortie.',
    pricing: { promptPerM: 0.5, completionPerM: 2.5 },
    capabilitiesDetailed: {
      vision: false,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'openrouter/moonshotai/kimi-k3',
    label: 'Kimi K3 (Moonshot via OpenRouter)',
    provider: 'openrouter',
    caps: ['text', 'code', 'fast', 'long'],
    tier: 2,
    cost: 'cheap',
    contextWindow: '1M tokens',
    contextWindowNum: 1000000,
    maxOutputTokens: 32768,
    speedTps: 100,
    status: 'available',
    freeTier: false,
    openRouterTier: 'paid_model',
    priorityOrder: 15,
    description: 'Kimi K3 de Moonshot via OpenRouter : 1M de contexte, ~0,18 $/M en entrée mais 11,5 $/M en sortie (réponses longues = plus cher).',
    pricing: { promptPerM: 0.179, completionPerM: 11.5 },
    capabilitiesDetailed: {
      vision: false,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'openrouter/qwen/qwen-2.5-coder-32b-instruct',
    label: 'Qwen 2.5 Coder 32B (Qwen via OpenRouter)',
    provider: 'openrouter',
    caps: ['text', 'code', 'fast', 'long'],
    tier: 2,
    cost: 'cheap',
    contextWindow: '128K tokens',
    contextWindowNum: 128000,
    maxOutputTokens: 8192,
    speedTps: 130,
    status: 'available',
    freeTier: false,
    openRouterTier: 'paid_model',
    priorityOrder: 16,
    description: 'Spécialiste de la génération de code TypeScript, React, Python et des architectures d’applications.',
    pricing: { promptPerM: 0.15, completionPerM: 0.45 },
    capabilitiesDetailed: {
      vision: false,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },

  // ==========================================
  // 4. GROQ LPU & LOCAL / UTILITAIRE
  // ==========================================
  {
    id: 'groq/openai/gpt-oss-120b',
    label: 'GPT-OSS 120B (Groq LPU Ultra-Rapide)',
    provider: 'groq',
    caps: ['text', 'code', 'fast', 'reasoning', 'long'],
    tier: 2,
    cost: 'free',
    contextWindow: '128K tokens',
    contextWindowNum: 128000,
    maxOutputTokens: 8192,
    speedTps: 500,
    status: 'available',
    freeTier: true,
    priorityOrder: 17,
    description: 'Modèle ouvert 120B sur Groq LPU (repli n°3 du chat), quota gratuit. Remplace GPT-OSS 120B (retiré par Groq).',
    pricing: { promptPerM: 0.59, completionPerM: 0.79 },
    capabilitiesDetailed: {
      vision: false,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'groq/openai/gpt-oss-20b',
    label: 'GPT-OSS 20B (Groq LPU · Ultra-Rapide)',
    provider: 'groq',
    caps: ['text', 'code', 'fast', 'reasoning'],
    tier: 2,
    cost: 'free',
    contextWindow: '128K tokens',
    contextWindowNum: 128000,
    maxOutputTokens: 8192,
    speedTps: 450,
    status: 'available',
    freeTier: true,
    priorityOrder: 18,
    description: 'Modèle ouvert 20B sur Groq LPU, très rapide, quota gratuit. Remplace Qwen3.8 27B 8x7B (décommissionné).',
    pricing: { promptPerM: 0.24, completionPerM: 0.24 },
    capabilitiesDetailed: {
      vision: false,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },

  // ==========================================
  // 5. AGNES AI (AGENT INTELLIGENT & CONFIDENTIEL)
  // ==========================================
  {
    id: 'agnes/agnes-2.5-flash',
    label: 'Agnes 2.5 Flash (Agnes AI · 512k Contexte)',
    provider: 'agnes',
    caps: ['text', 'code', 'fast', 'long', 'reasoning'],
    tier: 1,
    cost: 'cheap',
    contextWindow: '512K tokens',
    contextWindowNum: 512000,
    maxOutputTokens: 8192,
    speedTps: 160,
    status: 'available',
    freeTier: true,
    priorityOrder: 19,
    description: 'Modèle agile d’Agnes AI pour la co-édition, les agents d’élite et le traitement multimodal avec zéro rétention de données.',
    pricing: { promptPerM: 0.15, completionPerM: 0.60 },
    capabilitiesDetailed: {
      vision: true,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'agnes/agnes-3.0-flash',
    label: 'Agnes 3.0 Flash (Agnes AI · Raisonnement Avancé)',
    provider: 'agnes',
    caps: ['text', 'code', 'reasoning', 'vision', 'long'],
    tier: 3,
    cost: 'cheap',
    contextWindow: '512K tokens',
    contextWindowNum: 512000,
    maxOutputTokens: 8192,
    speedTps: 130,
    status: 'available',
    freeTier: false,
    priorityOrder: 20,
    description: 'Raisonnement scientifique et coordination multi-agents haute précision sous politique de confidentialité stricte.',
    pricing: { promptPerM: 0.40, completionPerM: 1.20 },
    capabilitiesDetailed: {
      vision: true,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'gemini-3-flash-preview',
    label: 'Gemini 3 Flash Preview (Google Direct · repli Web Studio)',
    provider: 'gemini',
    caps: ['text', 'vision', 'pdf', 'long', 'fast', 'code'],
    tier: 1,
    cost: 'free',
    contextWindow: '1M tokens',
    contextWindowNum: 1048576,
    maxOutputTokens: 8192,
    speedTps: 200,
    status: 'available',
    freeTier: true,
    priorityOrder: 4,
    description: 'Repli du Web Studio quand gemini-3.5-flash-lite est indisponible.',
    pricing: { promptPerM: 0.15, completionPerM: 0.6 },
    capabilitiesDetailed: {
      vision: true,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'openrouter/openai/gpt-4o-mini',
    label: 'GPT-4o mini (OpenAI via OpenRouter · repli chat)',
    provider: 'openrouter',
    caps: ['text', 'vision', 'fast', 'code'],
    tier: 1,
    cost: 'cheap',
    contextWindow: '128K tokens',
    contextWindowNum: 128000,
    maxOutputTokens: 8192,
    speedTps: 150,
    status: 'available',
    freeTier: false,
    openRouterTier: 'paid_model',
    priorityOrder: 16,
    description: 'Repli n°4 du chat (≈ 0,15 $/M tokens), testé OK. Facturé sur le solde OpenRouter.',
    pricing: { promptPerM: 0.15, completionPerM: 0.6 },
    capabilitiesDetailed: {
      vision: true,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'groq/qwen/qwen3.8-27b',
    label: 'Qwen 3.8 27B (Groq LPU)',
    provider: 'groq',
    caps: ['text', 'code', 'fast', 'reasoning'],
    tier: 2,
    cost: 'free',
    contextWindow: '128K tokens',
    contextWindowNum: 128000,
    maxOutputTokens: 8192,
    speedTps: 400,
    status: 'available',
    freeTier: true,
    priorityOrder: 18,
    description: 'Qwen 3.8 27B sur Groq (testé OK le 25/10/2026).',
    pricing: { promptPerM: 0.2, completionPerM: 0.6 },
    capabilitiesDetailed: {
      vision: false,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    id: 'qwen3.8-flash',
    label: 'Qwen 3.8 Flash (Alibaba DashScope Direct)',
    provider: 'qwen',
    caps: ['text', 'code', 'fast', 'reasoning'],
    tier: 1,
    cost: 'cheap',
    contextWindow: '128K tokens',
    contextWindowNum: 131072,
    maxOutputTokens: 8192,
    speedTps: 150,
    status: 'available',
    freeTier: false,
    priorityOrder: 18,
    description: 'Seul modèle Qwen répondant avec la clé actuelle (les autres sont hors quota gratuit).',
    pricing: { promptPerM: 0.05, completionPerM: 0.4 },
    capabilitiesDetailed: {
      vision: false,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: true,
    },
  },
  {
    // Repli documenté : la liste réelle vient de GET https://api.meta.ai/v1/models (clé de l'utilisateur), cf. server/ai/metaCatalog.ts.
    id: 'muse-wonder-1.0',
    label: 'Meta Muse Wonder 1.0',
    provider: 'meta',
    caps: ['text', 'reasoning', 'code', 'long'],
    tier: 1,
    cost: 'paid',
    contextWindow: '1M tokens',
    contextWindowNum: 1000000,
    status: 'available',
    freeTier: false,
    priorityOrder: 90,
    description: 'Modèle de raisonnement Meta (préversion), payant à l’usage : 4 $ / 20 $ par million de jetons (entrée / sortie).',
    pricing: { promptPerM: 4, completionPerM: 20 },
    capabilitiesDetailed: {
      vision: false,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: false,
      agent: false,
    },
  },
  {
    id: 'IFM/K2-Horizon-375B-A23B',
    label: 'IFM K2 Horizon 375B',
    provider: 'ifm',
    caps: ['text', 'reasoning', 'code'],
    tier: 1,
    cost: 'free',
    contextWindow: '128K tokens',
    contextWindowNum: 128000,
    maxOutputTokens: 16384,
    speedTps: 40,
    status: 'available',
    freeTier: true,
    priorityOrder: 8,
    description: 'Modèle texte gratuit IFM (10 M tokens/jour). Réflexion avant la réponse ; à rejouer dans l’historique multi-tours.',
    pricing: { promptPerM: 0, completionPerM: 0 },
    capabilitiesDetailed: {
      vision: false,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: false,
      agent: false,
    },
  },
  {
    id: 'glm-4.7-flash',
    label: 'GLM-4.7-Flash',
    provider: 'zai',
    caps: ['text', 'fast', 'code'],
    tier: 1,
    cost: 'free',
    contextWindow: '128K tokens',
    contextWindowNum: 128000,
    maxOutputTokens: 16384,
    speedTps: 80,
    status: 'available',
    freeTier: true,
    priorityOrder: 9,
    description: 'Modèle texte gratuit Z.ai (GLM). Aucun quota journalier publié : gérer les refus 429.',
    pricing: { promptPerM: 0, completionPerM: 0 },
    capabilitiesDetailed: {
      vision: false,
      audio: false,
      video: false,
      code: true,
      reasoning: true,
      toolCalling: true,
      agent: false,
    },
  },
  {
    id: 'glm-4.6v-flash',
    label: 'GLM-4.6V-Flash',
    provider: 'zai',
    caps: ['text', 'vision', 'fast'],
    tier: 1,
    cost: 'free',
    contextWindow: '128K tokens',
    contextWindowNum: 128000,
    maxOutputTokens: 8192,
    speedTps: 70,
    status: 'available',
    freeTier: true,
    priorityOrder: 7,
    description: 'Vision gratuite Z.ai : premier choix parmi les modèles vision gratuits de la cascade.',
    pricing: { promptPerM: 0, completionPerM: 0 },
    capabilitiesDetailed: {
      vision: true,
      audio: false,
      video: false,
      code: true,
      reasoning: false,
      toolCalling: true,
      agent: false,
    },
  },
  {
    id: '@cf/meta/llama-3.1-8b-instruct-fp8-fast',
    label: 'Cloudflare Llama 3.1 8B (fp8-fast)',
    provider: 'cloudflare',
    caps: ['text', 'fast'],
    tier: 1,
    cost: 'free',
    contextWindow: '8K tokens',
    contextWindowNum: 8000,
    maxOutputTokens: 2048,
    speedTps: 60,
    status: 'available',
    freeTier: true,
    priorityOrder: 22,
    description: 'Filet de secours gratuit Cloudflare Workers AI (10 000 Neurons/jour). Account ID requis dans Réglages.',
    pricing: { promptPerM: 0, completionPerM: 0 },
    capabilitiesDetailed: {
      vision: false,
      audio: false,
      video: false,
      code: true,
      reasoning: false,
      toolCalling: false,
      agent: false,
    },
  }
];

export function calculateCostEur(
  modelId: string,
  promptTokens: number = 0,
  completionTokens: number = 0
): number {
  const model = MASTER_MODELS_CATALOG.find((m) => m.id === modelId);
  if (!model || !model.pricing || model.cost === 'free') return 0;
  const costUsd =
    (promptTokens / 1_000_000) * model.pricing.promptPerM +
    (completionTokens / 1_000_000) * model.pricing.completionPerM;
  return Number((costUsd * getUsdToEur()).toFixed(5));
}

/**
 * Coût AFFICHÉ sous une réponse : `undefined` quand le modèle servi est inconnu du catalogue et n'est pas
 * un palier gratuit reconnu (avant : 0 ⇒ badge « Gratuit » sur openai/gpt-4o-mini, qui est payant).
 * Les identifiants renvoyés par le serveur sans préfixe (`openai/gpt-4o-mini`) sont résolus via `openrouter/…`.
 */
export function displayCostEur(modelId: string, promptTokens = 0, completionTokens = 0, provider?: string): number | undefined {
  const id = String(modelId || '').trim();
  const candidates = [id, provider ? `${provider}/${id}` : '', `openrouter/${id}`].filter(Boolean);
  const model = candidates.map((c) => MASTER_MODELS_CATALOG.find((m) => m.id === c)).find(Boolean);
  if (model) {
    if (model.cost === 'free' || !model.pricing) return model.cost === 'free' ? 0 : undefined;
    const eur = calculateCostEur(model.id, promptTokens, completionTokens);
    return eur > 0 ? eur : 0.00001; // jamais « Gratuit » pour un modèle payant, même minuscule
  }
  const p = (provider || '').toLowerCase();
  const m = id.toLowerCase();
  if (m === 'openrouter/free' || m.endsWith(':free')) return 0;
  if ((p === 'gemini' || p === 'google' || /^gemini|^gemma/.test(m)) && !/pro/.test(m)) return 0;
  if (p === 'groq') return 0;
  return undefined;
}

/** Tarifs d'origine (codés en dur) de chaque modèle, mémorisés avant toute mise à jour dynamique. */
const BASELINE_PRICING = new Map<string, { promptPerM: number; completionPerM: number } | undefined>();

/**
 * Applique le catalogue dynamique (tarifs des modèles + taux de change) au catalogue en mémoire.
 * Un modèle absent du catalogue retrouve son tarif d'origine. Le drapeau `cost` (gratuit/payant) n'est jamais modifié.
 */
export function applyPricingCatalogToModels(catalog: Pick<PricingCatalog, 'models' | 'fx'>): void {
  setUsdToEur(catalog.fx.rate);
  const byId = new Map(catalog.models.map((m) => [m.id, m]));
  for (const model of MASTER_MODELS_CATALOG) {
    if (!BASELINE_PRICING.has(model.id)) {
      BASELINE_PRICING.set(model.id, model.pricing ? { ...model.pricing } : undefined);
    }
    const live = byId.get(model.id);
    if (live) {
      model.pricing = { promptPerM: live.promptPerM, completionPerM: live.completionPerM };
    } else {
      const base = BASELINE_PRICING.get(model.id);
      if (base) model.pricing = { ...base };
    }
  }
}

/** Libellés : le nom publié par le catalogue live remplace le libellé codé en dur (repli hors ligne). */
const BASELINE_LABELS = new Map<string, string>();
export function applyLiveLabelsToModels(liveModels: Array<{ id?: unknown; name?: unknown; label?: unknown }>): void {
  setLiveModelLabels(liveModels);
  for (const model of MASTER_MODELS_CATALOG) {
    if (!BASELINE_LABELS.has(model.id)) BASELINE_LABELS.set(model.id, model.label);
    model.label = liveModelLabel(model.id, BASELINE_LABELS.get(model.id) as string);
  }
}

// Filter and Sort Models Engine
export function filterAndSortModels(
  models: ModelSpec[],
  options: {
    search?: string;
    capability?: ModelCapability | 'all';
    provider?: string | 'all';
    sort?: ModelSortOption;
  }
): ModelSpec[] {
  const { search = '', capability = 'all', provider = 'all', sort = 'recommended' } = options;

  let filtered = [...models];

  // 1. Search Query filter (name, id, description, context, support URL paste like https://openrouter.ai/openrouter/free)
  if (search.trim()) {
    let q = search.toLowerCase().trim();
    if (q.startsWith('https://openrouter.ai/')) {
      q = q.replace('https://openrouter.ai/', '');
    } else if (q.startsWith('http://openrouter.ai/')) {
      q = q.replace('http://openrouter.ai/', '');
    }
    filtered = filtered.filter(
      (m) =>
        m.label.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.provider.toLowerCase().includes(q) ||
        m.caps.some((c) => c.toLowerCase().includes(q))
    );
  }

  // 2. Capability filter
  if (capability && capability !== 'all') {
    filtered = filtered.filter((m) => m.caps.includes(capability));
  }

  // 3. Provider filter
  if (provider && provider !== 'all') {
    if (provider === 'openrouter_free') {
      filtered = filtered.filter(
        (m) =>
          m.provider === 'openrouter' &&
          (m.freeTier ||
            m.openRouterTier === 'free_router' ||
            m.openRouterTier === 'free_model' ||
            m.id === 'openrouter/free' ||
            m.id.endsWith(':free'))
      );
    } else if (provider === 'openrouter_paid') {
      filtered = filtered.filter(
        (m) =>
          m.provider === 'openrouter' &&
          !m.freeTier &&
          m.openRouterTier !== 'free_router' &&
          m.openRouterTier !== 'free_model' &&
          m.id !== 'openrouter/free' &&
          !m.id.endsWith(':free')
      );
    } else {
      filtered = filtered.filter((m) => m.provider === provider);
    }
  }

  // 4. Sort
  filtered.sort((a, b) => {
    if (sort === 'name') {
      return a.label.localeCompare(b.label);
    }
    if (sort === 'price_asc') {
      const priceA = a.pricing?.promptPerM ?? (a.cost === 'free' ? 0 : 99);
      const priceB = b.pricing?.promptPerM ?? (b.cost === 'free' ? 0 : 99);
      return priceA - priceB;
    }
    if (sort === 'context_desc') {
      const ctxA = a.contextWindowNum || parseInt(a.contextWindow, 10) * 1000 || 0;
      const ctxB = b.contextWindowNum || parseInt(b.contextWindow, 10) * 1000 || 0;
      return ctxB - ctxA;
    }
    if (sort === 'speed_desc') {
      const spdA = a.speedTps || (a.caps.includes('fast') ? 150 : 80);
      const spdB = b.speedTps || (b.caps.includes('fast') ? 150 : 80);
      return spdB - spdA;
    }
    // 'recommended' default: Gemini / top models first, then tier
    if (a.id === 'gemini-3.8-flash') return -1;
    if (b.id === 'gemini-3.8-flash') return 1;
    return (b.tier || 1) - (a.tier || 1);
  });

  return filtered;
}

// CUSTOM DYNAMIC MODEL PRIORITY ORDER MANAGEMENT & CONDUCTOR (CHEF D'ORCHESTRE)
// Hiérarchie de basculement prioritaire : Gemini 3.8 Flash puis 3.5 Flash (Direct) > OpenRouter Free > Groq > Mistral
// Priorité par défaut : MODÈLES GRATUITS FIABLES uniquement (chat + analyse).
// Agnes figure en toute fin : secours texte, jamais en bascule ordinaire.
const DEFAULT_PRIORITY_ORDER = [
  'gemini-3.8-flash',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'groq/openai/gpt-oss-120b',
  'mistral/codestral-latest',
  'agnes/agnes-3.0-flash',
];

export interface ChefPreset {
  id: string;
  name: string;
  provider: string;
  badge: string;
  desc: string;
  freeOrPaid: 'free' | 'paid' | 'byok';
  avatar: string;
  recommendedRole: string;
}

export const CHEF_ORCHESTRATEUR_PRESETS: ChefPreset[] = [
  {
    id: 'gemini-3.5-flash',
    name: 'Gemini 3.5 Flash (Google Direct)',
    provider: 'Google AI Direct',
    badge: 'Chef Vision & 1M Tokens · Gratuit',
    desc: 'Vision multimodale haute fidélité (images, UI, schémas, graphiques, vidéo), 1 million de tokens de contexte, raisonnement cognitif étendu et coordination temps-réel de toutes les autres API spécialisées.',
    freeOrPaid: 'free',
    avatar: '🌐',
    recommendedRole: 'Chef d’Orchestre Suprême (Vision, 1M Tokens, Gratuit & Raisonnement)',
  },
  {
    id: 'gemini-3.1-pro-preview',
    name: 'Gemini 3.1 Pro (Google Direct)',
    provider: 'Google AI Direct',
    badge: 'Grand Raisonnement (2M)',
    desc: 'Fenêtre de contexte géante (2M tokens), vision complexe, architecture logicielle lourde.',
    freeOrPaid: 'paid',
    avatar: '👑',
    recommendedRole: 'Chef de grands projets & vision avancée',
  },
  {
    id: 'mistral/mistral-large-latest',
    name: 'Mistral Large 2 (Mistral AI Direct)',
    provider: 'Mistral AI',
    badge: 'Souveraineté EU & Précision',
    desc: 'Excellence linguistique en français, logique poussée et respect strict de la confidentialité.',
    freeOrPaid: 'paid',
    avatar: '🌬️',
    recommendedRole: 'Chef souverain & conformité RGPD',
  },
  {
    id: 'mistral/codestral-latest',
    name: 'Codestral (Mistral AI Direct)',
    provider: 'Mistral AI',
    badge: 'Expert Code & 256K Contexte',
    desc: 'Spécialiste de la génération de code, du refactoring et de l’analyse d’architecture.',
    freeOrPaid: 'paid',
    avatar: '⚡',
    recommendedRole: 'Chef d’ingénierie logicielle & code',
  },
  {
    id: 'openrouter/free',
    name: 'OpenRouter Free Cascade',
    provider: 'OpenRouter Gateway',
    badge: '100% Zéro Token Payant',
    desc: 'Cascade automatique sur les meilleurs modèles gratuits (GPT-OSS, Qwen 2.5, Gemma, DeepSeek).',
    freeOrPaid: 'free',
    avatar: '🆓',
    recommendedRole: 'Chef économique 100% gratuit',
  },
  {
    id: 'openrouter/auto',
    name: 'OpenRouter Auto Router',
    provider: 'OpenRouter Gateway',
    badge: 'Routage Dynamique IA',
    desc: 'Sélection dynamique automatique du meilleur modèle (+300 modèles) selon le prompt et le contexte.',
    freeOrPaid: 'paid',
    avatar: '🧭',
    recommendedRole: 'Chef universel auto-adaptatif',
  },
  {
    id: 'openrouter/anthropic/claude-sonnet-4.5',
    name: 'Claude Sonnet 5.5 (via OpenRouter)',
    provider: 'OpenRouter / Anthropic',
    badge: 'Maître Architecte (Thinking)',
    desc: 'Capacité de réflexion hybride de pointe, parfait pour diriger et ordonner du code complexe.',
    freeOrPaid: 'paid',
    avatar: '🎭',
    recommendedRole: 'Chef haute précision & architecture logicielle',
  },
  {
    id: 'openrouter/deepseek/deepseek-chat',
    name: 'DeepSeek V4 Pro (via OpenRouter)',
    provider: 'OpenRouter / DeepSeek',
    badge: 'Raisonnement Économique',
    desc: 'Chaîne de pensée approfondie (Chain-of-Thought) et déductions logiques complexes.',
    freeOrPaid: 'paid',
    avatar: '🧠',
    recommendedRole: 'Chef logique pure & analyse mathématique',
  },
  {
    id: 'openrouter/openai/gpt-4o',
    name: 'GPT-4o (via OpenRouter)',
    provider: 'OpenRouter / OpenAI',
    badge: 'Rigueur & Synthèse',
    desc: 'Standard industriel pour la rigueur logique et les instructions complexes.',
    freeOrPaid: 'paid',
    avatar: '💼',
    recommendedRole: 'Chef de projet & gouvernance',
  },
  {
    id: 'groq/openai/gpt-oss-120b',
    name: 'GPT-OSS 120B (Groq LPU)',
    provider: 'Groq',
    badge: 'Ultra-Vitesse (Gratuit)',
    desc: 'Vitesse de dispatch instantanée (>500 t/s) avec quotas gratuits très généreux.',
    freeOrPaid: 'free',
    avatar: '⚡',
    recommendedRole: 'Chef ultra-réactif sans coût',
  },
];

/**
 * Reads all stored API keys across partitions to detect possessed credentials.
 * Consolidates ALL partitions of the ACTIVE account only and merges non-empty
 * credentials so no key is missed.
 *
 * ISOLATION MULTI-COMPTES STRICTE : lorsqu'un compte actif est connecté
 * (`cockpit_active_user_uid` / `cockpit_last_active_uid`), les clés
 * `cockpit_api_keys_usr_<activeUid>` sont lues EN PRIORITÉ et les clés
 * `cockpit_api_keys_usr_<autreUid>` d'un autre compte ne sont JAMAIS scannées.
 */
export function getStoredApiKeysFromStorage(): ApiKeyRecord[] {
  if (typeof localStorage === 'undefined') return [];
  const merged: ApiKeyRecord[] = [];
  const ingestArray = (parsed: unknown) => {
    if (!Array.isArray(parsed)) return;
    for (const item of parsed) {
      if (item && item.key && typeof item.key === 'string' && item.key.trim().length > 0) {
        const prov = item.provider === 'google' || item.id === 'k_gemini_server' ? 'gemini' : item.provider;
        const existingIdx = merged.findIndex(
          (m) => m.provider === prov || m.id === item.id
        );
        if (existingIdx >= 0) {
          merged[existingIdx] = { ...merged[existingIdx], ...item, provider: prov, key: item.key.trim() };
        } else {
          merged.push({ ...item, provider: prov, key: item.key.trim() });
        }
      }
    }
  };
  try {
    const activeUid =
      localStorage.getItem('cockpit_active_user_uid') ||
      localStorage.getItem('cockpit_last_active_uid');
    if (activeUid) {
      const userRaw = localStorage.getItem(`cockpit_api_keys_usr_${activeUid}`);
      if (userRaw) {
        try {
          ingestArray(JSON.parse(userRaw));
        } catch {}
      }
      // Compte connecté : SEULE sa partition est lue. Les anciennes clés partagées / invité d'un autre
      // utilisateur du même navigateur ne doivent jamais servir à ce compte.
      return merged;
    }
    for (let i = 0; i < localStorage.length; i++) {
      const storageKey = localStorage.key(i);
      if (!storageKey) continue;
      // JAMAIS de lecture des partitions `cockpit_api_keys_usr_<autreUid>` d'un autre compte.
      const isUserScopedKey = storageKey.startsWith('cockpit_api_keys_usr_');
      if (isUserScopedKey && (!activeUid || storageKey !== `cockpit_api_keys_usr_${activeUid}`)) {
        continue;
      }
      const isLegacySharedKey =
        storageKey === 'cockpit_api_keys' ||
        storageKey === 'cockpit_api_keys_unauth' ||
        storageKey === 'nexus_api_vault_keys' ||
        storageKey === 'laptek_api_keys' ||
        storageKey === 'cockpit_guest_api_keys' ||
        storageKey.startsWith('smartconnect_api_keys');
      if (isUserScopedKey || isLegacySharedKey) {
        const val = localStorage.getItem(storageKey);
        if (val) {
          try {
            ingestArray(JSON.parse(val));
          } catch {}
        }
      }
    }
  } catch {}
  return merged;
}

/**
 * Returns the user-designated Chef d'Orchestre (lead orchestrator model).
 * S'adapte dynamiquement aux clés possédées : si l'utilisateur possède une clé OpenRouter
 * sans clé Gemini, le Chef bascule IMMÉDIATEMENT sur OpenRouter sans jamais bloquer sur Gemini !
 */
export function getOrchestratorLeadModel(apiKeys?: ApiKeyRecord[]): string {
  const hasProvidedKeys = apiKeys && apiKeys.some((k) => k.key && k.key.trim().length > 0);
  const keys = hasProvidedKeys ? apiKeys! : getStoredApiKeysFromStorage();

  const hasGoogleKey = keys.some(
    (k) => (k.provider === 'google' || k.provider === 'gemini') && k.key?.trim()
  );
  const hasOpenRouterKey = keys.some(
    (k) => k.provider === 'openrouter' && k.key?.trim()
  );
  const hasGroqKey = keys.some((k) => k.provider === 'groq' && k.key?.trim());
  const hasMistralKey = keys.some((k) => k.provider === 'mistral' && k.key?.trim());
  const hasAgnesKey = keys.some((k) => k.provider === 'agnes' && k.key?.trim());

  // Helper pour désigner le meilleur chef alternatif si Gemini n'a pas de clé.
  // Politique gratuit d'abord : seuls des modèles à palier gratuit sont éligibles
  // automatiquement ; Agnes reste le dernier recours avant le routeur free.
  const getBestAlternativeLead = (): string => {
    if (hasGroqKey) return 'groq/openai/gpt-oss-120b';
    if (hasOpenRouterKey) return 'openrouter/free';
    if (hasMistralKey) return 'mistral/codestral-latest';
    if (hasAgnesKey) return 'agnes/agnes-2.5-flash';
    return 'openrouter/free';
  };

  try {
    const saved = localStorage.getItem('cockpit_orchestrator_lead_model');
    if (saved && saved.trim()) {
      const clean = saved.trim();
      // Si le modèle sauvegardé impose Gemini mais que l'utilisateur n'a pas de clé Gemini,
      // basculer obligatoirement et immédiatement vers la clé possédée !
      if (clean.includes('gemini') && !hasGoogleKey) {
        return getBestAlternativeLead();
      }
      return clean;
    }
  } catch {}

  // Si pas de clé Gemini mais présence d'autres clés, le Chef s'adapte automatiquement
  if (!hasGoogleKey) {
    return getBestAlternativeLead();
  }

  // Si clé Gemini disponible
  return 'gemini-3.8-flash';
}

/**
 * Updates the user-designated Chef d'Orchestre (lead orchestrator model).
 * Also re-prioritizes this model to position #0 in the global priority order.
 */
export function setOrchestratorLeadModel(modelId: string): void {
  try {
    const cleanId = (modelId || '').trim();
    if (!cleanId) return;
    localStorage.setItem('cockpit_orchestrator_lead_model', cleanId);
    const currOrder = getCustomModelPriorityOrder().filter((m) => m !== cleanId);
    saveCustomModelPriorityOrder([cleanId, ...currOrder]);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('cockpit_orchestrator_lead_changed', { detail: { leadModel: cleanId } })
      );
    }
  } catch {}
}

/**
 * Check if the Chef d'Orchestre delegation mode is enabled (default: true).
 * When enabled, the Chef decomposes the task and commands specialized/free worker APIs,
 * preserving the Chef's personal token quota.
 */
export function isChefDelegationModeEnabled(): boolean {
  try {
    const val = localStorage.getItem('cockpit_chef_delegation_mode');
    if (val === 'false') return false;
  } catch {}
  return true; // Active par défaut pour préserver les crédits du Chef
}

export function setChefDelegationMode(enabled: boolean): void {
  try {
    localStorage.setItem('cockpit_chef_delegation_mode', String(enabled));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('cockpit_chef_delegation_changed', { detail: { enabled } })
      );
    }
  } catch {}
}

/**
 * Fallback Chef used automatically if the primary Chef runs out of credits or 429 quota.
 */
export function getChefFallbackModel(): string {
  try {
    const saved = localStorage.getItem('cockpit_chef_fallback_model');
    if (saved && saved.trim()) return saved.trim();
  } catch {}
  return 'gemini-3.5-flash';
}

export function setChefFallbackModel(modelId: string): void {
  try {
    const clean = (modelId || '').trim();
    if (clean) {
      localStorage.setItem('cockpit_chef_fallback_model', clean);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('cockpit_account_settings_changed', {
            detail: { chefFallbackModel: clean },
          })
        );
      }
    }
  } catch {}
}

export function getCustomModelPriorityOrder(): string[] {
  try {
    const saved = localStorage.getItem('cockpit_model_priority_order');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (err) {
    // ignore
  }
  return DEFAULT_PRIORITY_ORDER;
}

export function saveCustomModelPriorityOrder(order: string[]): void {
  try {
    localStorage.setItem('cockpit_model_priority_order', JSON.stringify(order));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('cockpit_account_settings_changed', {
          detail: { customPriorityOrder: order },
        })
      );
    }
  } catch (err) {
    // ignore
  }
}

export function getOrderedModelsCatalog(catalog: ModelSpec[] = MASTER_MODELS_CATALOG): ModelSpec[] {
  const customOrder = getCustomModelPriorityOrder();
  const list = [...catalog];
  list.sort((a, b) => {
    const idxA = customOrder.indexOf(a.id);
    const idxB = customOrder.indexOf(b.id);
    const posA = idxA !== -1 ? idxA : (a.priorityOrder ?? 99);
    const posB = idxB !== -1 ? idxB : (b.priorityOrder ?? 99);
    return posA - posB;
  });
  return list;
}

// YOUTUBE LINK EXTRACTION HELPER
export function parseYouTubeLinkData(input: string): { isYouTube: boolean; videoId?: string; cleanUrl?: string } {
  const ytRegex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/i;
  const match = input.match(ytRegex);
  if (match && match[1]) {
    return {
      isYouTube: true,
      videoId: match[1],
      cleanUrl: `https://www.youtube.com/watch?v=${match[1]}`,
    };
  }
  return { isYouTube: false };
}

// SMART AUTO-ROUTING & CHEF D'ORCHESTRE DELEGATION ENGINE
export interface SmartRouteDecision {
  category: string;
  reason: string;
  recommendedModelId: string;
  fallbackChain: string[];
  provider: AIProviderId | string;
  detectedCaps: ModelCapability[];
  confidence: number;
  explanation: string;
  leadModel?: string;
  workerModel?: string;
  isDelegated?: boolean;
  tokenSavingsStrategy?: string;
  estimatedTokensSaved?: number;
}

export function determineSmartAutoRoute(
  prompt: string,
  attachments: Attachment[] = [],
  apiKeys: ApiKeyRecord[] = [],
  catalog: ModelSpec[] = MASTER_MODELS_CATALOG,
  explicitLeadModel?: string
): SmartRouteDecision {
  const text = (prompt || '').toLowerCase();
  const activeLead = explicitLeadModel || getOrchestratorLeadModel(apiKeys);
  const isDelegationActive = isChefDelegationModeEnabled();

  const findProviderForModel = (modelId: string): AIProviderId | string => {
    const spec = catalog.find((m) => m.id === modelId);
    if (spec?.provider) return spec.provider;
    return inferProviderFromModelId(modelId) ?? 'openrouter';
  };

  const leadProvider = findProviderForModel(activeLead);

  // Available worker keys in vault
  const hasGoogle = apiKeys.some((k) => (k.provider === 'google' || k.provider === 'gemini') && k.key?.trim());
  const hasGroq = apiKeys.some((k) => k.provider === 'groq' && k.key?.trim());
  const hasOpenRouter = apiKeys.some((k) => k.provider === 'openrouter' && k.key?.trim());
  const hasMistral = apiKeys.some((k) => k.provider === 'mistral' && k.key?.trim());

  // Fast helper for worker selection - respects available keys to avoid failover loops.
  // Politique gratuit d'abord : la délégation automatique ne choisit QUE des
  // modèles à palier gratuit (Codestral/Groq/OpenRouter free). Les fournisseurs
  // payants ne sont plus jamais sélectionnés en silence comme « ouvriers ».
  // Message court (salutation, question simple) : la délégation coûte une étape et dégrade la réponse — le Chef répond.
  const isShortMessage = (prompt || '').trim().length < 280 && attachments.length === 0;
  const pickBestWorker = (preferCode: boolean, preferSpeed: boolean): string => {
    if (!isDelegationActive || isShortMessage) return activeLead;
    if (preferCode) {
      if (hasMistral) return 'mistral/codestral-latest';
      if (hasGroq) return 'groq/openai/gpt-oss-120b';
      if (hasOpenRouter) return 'openrouter/free';
      return activeLead;
    }
    if (preferSpeed) {
      if (hasGroq) return 'groq/openai/gpt-oss-120b';
      if (hasOpenRouter) return 'openrouter/free';
      if (hasMistral) return 'mistral/codestral-latest';
      return activeLead;
    }
    // General / balanced
    if (hasGroq) return 'groq/openai/gpt-oss-120b';
    if (hasOpenRouter) return 'openrouter/free';
    if (hasMistral) return 'mistral/codestral-latest';
    return activeLead;
  };

  const hasVideo = attachments.some(
    (a) => a.mediaKind === 'video' || (a.type && a.type.startsWith('video/')) || (a.frames && a.frames.length > 0) || text.includes('.mp4') || text.includes('vidéo') || text.includes('video')
  );
  const hasAudio = attachments.some(
    (a) => a.mediaKind === 'audio' || (a.type && a.type.startsWith('audio/')) || text.includes('chanson') || text.includes('audio') || text.includes('musique') || text.includes('mp3')
  );
  const hasImages = attachments.some(
    (a) => a.mediaKind === 'image' || (a.dataUrl && a.dataUrl.startsWith('data:image/')) || (a.type && a.type.startsWith('image/'))
  );
  const hasPdfOrDocs = attachments.some(
    (a) => a.mediaKind === 'pdf' || a.mediaKind === 'doc' || a.mediaKind === 'sheet' || (a.text && a.text.length > 10000)
  );

  const hasPdfNative = attachments.some(
    (a) => a.mediaKind === 'pdf' || (a.type && a.type.includes('pdf')) || (a.name && a.name.toLowerCase().endsWith('.pdf'))
  );

  // PIÈCES JOINTES (images, PDF) : jamais de délégation ni d'ouvrier texte seul (Groq gpt-oss ignorait l'image).
  // Gemini Flash (vision + PDF natif, palier gratuit) d'abord, puis modèles OpenRouter gratuits capables de vision.
  if ((hasImages || hasPdfNative) && !hasVideo && !hasAudio) {
    const visionChain = [
      ...(hasGoogle ? ['gemini-3.5-flash', 'gemini-3-flash-preview', 'gemini-3.5-flash-lite'] : []),
      'openrouter/google/gemma-4-31b-it:free',
      'openrouter/free',
    ];
    const worker = visionChain[0];
    return {
      category: hasImages ? 'Analyse d\'image (vision)' : 'Lecture Native de PDF',
      reason: hasImages
        ? 'Image jointe : routage vers un modèle gratuit capable de vision (jamais un modèle texte seul).'
        : 'PDF joint : lecture native par Gemini (sinon texte extrait).',
      recommendedModelId: worker,
      leadModel: activeLead,
      workerModel: worker,
      isDelegated: false,
      tokenSavingsStrategy: 'Lecture directe, sans délégation',
      estimatedTokensSaved: 0,
      fallbackChain: visionChain,
      provider: findProviderForModel(worker),
      detectedCaps: hasImages ? ['vision'] : ['pdf', 'long', 'vision'],
      confidence: 0.99,
      explanation: `Pièce jointe ➔ ${worker} (vision/PDF natif, gratuit). Délégation désactivée.`,
    };
  }

  if (hasPdfNative) {
    const worker = isDelegationActive ? 'openrouter/free' : activeLead;
    return {
      category: 'Lecture Native de PDF (Base64)',
      reason: 'Document PDF natif détecté. Traité sous la supervision du Chef d\'Orchestre.',
      recommendedModelId: worker,
      leadModel: activeLead,
      workerModel: worker,
      isDelegated: isDelegationActive && worker !== activeLead,
      tokenSavingsStrategy: "Forfait Chef d'Orchestre préservé via délégation d'extraction",
      estimatedTokensSaved: 2000,
      fallbackChain: [
        worker,
        activeLead,
        'gemini-3.5-flash',
        'openrouter/google/gemma-4-31b-it:free',
        'openrouter/free',
      ].filter((v, i, a) => a.indexOf(v) === i),
      provider: findProviderForModel(worker),
      detectedCaps: ['pdf', 'long', 'vision'],
      confidence: 0.99,
      explanation: isDelegationActive
        ? `Chef d'Orchestre (${activeLead}) ➔ Délégation ouvrier (${worker}) pour absorber la lecture lourde sans vider les jetons du Chef.`
        : `Routage direct Chef (${activeLead}).`,
    };
  }

  const ytInfo = parseYouTubeLinkData(prompt);

  const isCode =
    /\b(code|bug|debug|function|fonction|script|api|sql|database|query|python|javascript|typescript|react|html|css|component|refactor|regex|curl|interface|class|enum|git|docker|repository|repo|dossier|fichiers|projet)\b/i.test(
      text
    ) ||
    /```[\s\S]*```/.test(prompt) ||
    text.includes('import ') ||
    text.includes('const ') ||
    text.includes('def ') ||
    text.includes('select ') ||
    text.includes('create table');

  const isProjectRepo =
    /\b(projet|dossier|repository|repo|architecture|fichiers|multi-fichiers|auditer|refactorer le projet)\b/i.test(text);

  const isSocialMedia =
    /\b(instagram|tiktok|linkedin|twitter|x\.com|facebook|post|tweet|story|reels|shorts)\b/i.test(text);

  const isCasualChat =
    !isCode &&
    !isProjectRepo &&
    !hasVideo &&
    !hasAudio &&
    !hasImages &&
    !hasPdfNative &&
    !ytInfo.isYouTube &&
    (/^(bonjour|salut|coucou|hello|hi|hey|bonsoir|qui es[- ]tu|comment (vas[- ]tu|tu vas|ca va|ça va)|merci|tu peux m'aider|présente[- ]toi|parle[- ]moi|raconte|dis[- ]moi|que peux[- ]tu faire)\b/i.test(
      text.trim()
    ) || (text.trim().length > 0 && text.trim().length < 60 && !text.includes('{') && !text.includes('(')));

  // 0. NATURAL HUMAN CONVERSATION / LIVE 3.8
  if (isCasualChat) {
    const worker = hasGoogle ? 'gemini-3.5-flash' : activeLead;
    return {
      category: '💬 Dialogue Humain & Voix Live 3.8',
      reason: 'Échange naturel direct avec l\'Orbe Live 3.8. Réponse chaleureuse, empathique et fluide.',
      recommendedModelId: worker,
      leadModel: activeLead,
      workerModel: worker,
      isDelegated: false,
      tokenSavingsStrategy: "Conversation directe ultra-fluide à faible latence",
      estimatedTokensSaved: 500,
      fallbackChain: [
        worker,
        activeLead,
        'gemini-3.5-flash',
        'openrouter/free',
        'groq/openai/gpt-oss-120b',
      ].filter((v, i, a) => a.indexOf(v) === i),
      provider: findProviderForModel(worker),
      detectedCaps: ['text', 'fast'],
      confidence: 0.99,
      explanation: `Conversation naturelle en direct : KAI Live 3.8 engage un dialogue humain fluide et interactif.`,
    };
  }

  // 1. YOUTUBE SPECIFIC ROUTING
  if (ytInfo.isYouTube) {
    const worker = isDelegationActive ? pickBestWorker(false, true) : activeLead;
    return {
      category: 'Analyse YouTube & Vidéo Web',
      reason: `Lien YouTube détecté (${ytInfo.videoId}). Analyse déléguée sous commandement du Chef.`,
      recommendedModelId: worker,
      leadModel: activeLead,
      workerModel: worker,
      isDelegated: isDelegationActive && worker !== activeLead,
      tokenSavingsStrategy: "Forfait Chef préservé (extraction déléguée)",
      estimatedTokensSaved: 1500,
      fallbackChain: [
        worker,
        activeLead,
        'openrouter/free',
        'gemini-3.5-flash',
        'groq/openai/gpt-oss-120b',
      ].filter((v, i, a) => a.indexOf(v) === i),
      provider: findProviderForModel(worker),
      detectedCaps: ['video', 'web', 'fast'],
      confidence: 0.98,
      explanation: `Chef d'Orchestre (${activeLead}) ➔ Ouvrier (${worker}) exécutant sans consommer le forfait Chef.`,
    };
  }

  // 2. CHANSON / AUDIO ROUTING
  if (hasAudio) {
    const worker = isDelegationActive ? 'openrouter/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free' : activeLead;
    return {
      category: 'Audio & Analyse Musicale',
      reason: 'Fichier audio ou flux sonore détecté.',
      recommendedModelId: worker,
      leadModel: activeLead,
      workerModel: worker,
      isDelegated: isDelegationActive && worker !== activeLead,
      tokenSavingsStrategy: "Forfait Chef préservé (traitement audio délégué)",
      estimatedTokensSaved: 1800,
      fallbackChain: [
        worker,
        activeLead,
        'openrouter/free',
        'gemini-3.5-flash',
        'groq/openai/gpt-oss-120b',
      ].filter((v, i, a) => a.indexOf(v) === i),
      provider: findProviderForModel(worker),
      detectedCaps: ['audio', 'fast'],
      confidence: 0.97,
      explanation: `Chef d'Orchestre (${activeLead}) ➔ Ouvrier Multimodal (${worker}) sous ses ordres.`,
    };
  }

  // 3. VIDÉO NATIVE / CLIPS
  if (hasVideo) {
    // If native video parsing is needed, the Chef handles if capable, otherwise specialized worker
    const worker = activeLead.includes('gemini') ? activeLead : 'openrouter/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free';
    return {
      category: 'Analyse Vidéo Multimodale',
      reason: 'Fichier vidéo ou flux temporel nécessitant compréhension visuelle native.',
      recommendedModelId: worker,
      leadModel: activeLead,
      workerModel: worker,
      isDelegated: worker !== activeLead,
      tokenSavingsStrategy: worker !== activeLead ? "Forfait Chef préservé" : "Prise en charge directe (expertise vidéo)",
      fallbackChain: [
        worker,
        activeLead,
        'gemini-3.5-flash',
        'openrouter/free',
      ].filter((v, i, a) => a.indexOf(v) === i),
      provider: findProviderForModel(worker),
      detectedCaps: ['video', 'vision'],
      confidence: 0.98,
      explanation: `Ordre Vidéo : Chef (${activeLead}) avec ouvrier vidéo (${worker}).`,
    };
  }

  // 4. RÉSEAUX SOCIAUX
  if (isSocialMedia) {
    const worker = pickBestWorker(false, true);
    return {
      category: 'Réseaux Sociaux & Marketing',
      reason: 'Rédaction ou optimisation de posts sociaux déléguée à un ouvrier ultra-rapide.',
      recommendedModelId: worker,
      leadModel: activeLead,
      workerModel: worker,
      isDelegated: isDelegationActive && worker !== activeLead,
      tokenSavingsStrategy: "Forfait Chef préservé à 100%",
      estimatedTokensSaved: 900,
      fallbackChain: [
        worker,
        activeLead,
        'groq/openai/gpt-oss-120b',
        'openrouter/free',
      ].filter((v, i, a) => a.indexOf(v) === i),
      provider: findProviderForModel(worker),
      detectedCaps: ['text', 'fast'],
      confidence: 0.95,
      explanation: `Chef (${activeLead}) ➔ Ouvrier ultra-rapide (${worker}) pour les publications sans coût Chef.`,
    };
  }

  // 5. ANALYSE DE DOSSIER / REPOSITORY / PROJET
  if (isProjectRepo || isCode) {
    const worker = pickBestWorker(true, false);
    return {
      category: isProjectRepo ? 'Analyse de Projet & Repository Code' : 'Coding Agent & Ingénierie',
      reason: 'Tâche de code lourd (TypeScript, Python, SQL, architecture). Ouvrier spécialisé en code assigné.',
      recommendedModelId: worker,
      leadModel: activeLead,
      workerModel: worker,
      isDelegated: isDelegationActive && worker !== activeLead,
      tokenSavingsStrategy: "Préservation massive du forfait Chef (génération de code lourd déportée)",
      estimatedTokensSaved: 3500,
      fallbackChain: [
        worker,
        hasGroq ? 'groq/openai/gpt-oss-120b' : null,
        activeLead,
        hasOpenRouter ? 'openrouter/free' : null,
      ].filter((v): v is string => Boolean(v)).filter((v, i, a) => a.indexOf(v) === i),
      provider: findProviderForModel(worker),
      detectedCaps: ['code', 'reasoning'],
      confidence: 0.98,
      explanation: `Chef d'Orchestre (${activeLead}) commande l'ouvrier spécialisé (${worker}) : des milliers de tokens de code générés sans épuiser le Chef !`,
    };
  }

  // 6. DEFAULT POLYVALENT : DÉLÉGATION CHEF D'ORCHESTRE INTELLIGENTE
  const worker = pickBestWorker(false, true);
  return {
    category: 'Chef d\'Orchestre & Délégation Intelligente',
    reason: isDelegationActive
      ? `Commandé par le Chef (${activeLead}) : tâche déléguée à l'ouvrier (${worker}) pour utiliser plein de tokens sans vider le forfait Chef.`
      : `Piloté directement par le Chef d'Orchestre (${activeLead}).`,
    recommendedModelId: worker,
    leadModel: activeLead,
    workerModel: worker,
    isDelegated: isDelegationActive && worker !== activeLead,
    tokenSavingsStrategy: "Préservation automatique du forfait du Chef d'Orchestre",
    estimatedTokensSaved: 1200,
    fallbackChain: [
      worker,
      hasGroq ? 'groq/openai/gpt-oss-120b' : null,
      hasOpenRouter ? 'openrouter/free' : null,
      activeLead,
      'gemini-3.5-flash',
      hasMistral ? 'mistral/codestral-latest' : null,
    ].filter((v): v is string => Boolean(v)).filter((v, i, a) => a.indexOf(v) === i),
    provider: findProviderForModel(worker),
    detectedCaps: ['text', 'fast'],
    confidence: 0.95,
    explanation: isDelegationActive
      ? `Chef d'Orchestre : ${activeLead} (donne les ordres) ➔ Ouvrier Exécutant : ${worker} (génère la réponse lourde sans toucher aux crédits du Chef).`
      : `Exécution directe par le Chef d'Orchestre (${activeLead}).`,
  };
}

export function autoDetectTaskProfile(
  message: string,
  attachmentsCount: number,
  hasImageOrVideo: boolean
): {
  category: string;
  reason: string;
  recommendedModelId: string;
  requiredCaps: ModelCapability[];
} {
  const decision = determineSmartAutoRoute(message, hasImageOrVideo ? [{ name: 'file', type: 'image/png', size: 1, mediaKind: 'image' }] : []);
  return {
    category: decision.category,
    reason: decision.reason,
    recommendedModelId: decision.recommendedModelId,
    requiredCaps: decision.detectedCaps,
  };
}

/**
 * Synchronise en direct la liste des modèles disponibles auprès des API officielles configurées :
 * - OpenRouter (300+ modèles incluant Claude Sonnet 5.5/3.5, GPT-4o, DeepSeek V4 Pro, GPT-OSS, Qwen 2.5 Coder...)
 * - Google Gemini (Gemini 3.5 Flash, Pro, etc.)
 * - Mistral AI (Mistral Large 2, Codestral, Ministral...)
 */
const LIVE_MODEL_CAPABILITIES: ModelCapability[] = [
  'text', 'vision', 'pdf', 'audio', 'video', 'imagegen', 'web', 'long', 'fast', 'reasoning', 'code',
  'streaming', 'toolCalling', 'structuredOutput', 'imageGeneration', 'imageEditing', 'videoGeneration',
];
const LIVE_MODEL_PROVIDERS: AIProviderId[] = [
  'gemini', 'google', 'openrouter', 'mistral', 'groq', 'agnes', 'pollinations', 'krea', 'minimax',
  'anthropic', 'openai', 'deepseek', 'qwen', 'venice', 'ifm', 'zai', 'meta', 'cloudflare', 'other',
];

/**
 * Fournisseurs « directs » sans liste live côté serveur : leurs fiches du catalogue maître restent toujours
 * visibles (sinon choisir Agnes / IFM / Cloudflare… disparaissait après une synchro et l'app rebasculait en silence).
 */
const ALWAYS_LISTED_DIRECT_PROVIDERS = new Set(['agnes', 'ifm', 'zai', 'meta', 'cloudflare', 'qwen']);

/** Nom nu d'un modèle pour repérer un doublon direct / OpenRouter (ex. openrouter/z-ai/glm-4.7-flash:free → glm-4.7-flash). */
function bareModelName(id: string): string {
  return id.toLowerCase().replace(/^openrouter\//, '').replace(/^[^/]+\//, '').replace(/:free$/, '').replace(/-instruct$/, '');
}

/**
 * Fusionne la liste live avec les fiches directes du catalogue maître, sans doublon :
 * - une fiche `openrouter/…` est TOUJOURS étiquetée OpenRouter (c'est OpenRouter qui est appelé, pas le vendeur) ;
 * - si le même modèle existe en accès direct (Qwen DashScope, Z.ai GLM…), seule la fiche directe est gardée.
 */
export function mergeLiveCatalog(live: ModelSpec[], master: ModelSpec[] = MASTER_MODELS_CATALOG): ModelSpec[] {
  const out: ModelSpec[] = [];
  const ids = new Set<string>();
  const directBare = new Set<string>();
  const push = (m: ModelSpec) => {
    if (ids.has(m.id)) return;
    ids.add(m.id);
    out.push(m);
    if (m.provider !== 'openrouter' && m.provider !== 'other') directBare.add(bareModelName(m.id));
  };
  const relabelled = live.map((m) => (m.id.toLowerCase().startsWith('openrouter/') && m.provider !== 'openrouter' ? { ...m, provider: 'openrouter' as AIProviderId } : m));
  for (const m of master) if (ALWAYS_LISTED_DIRECT_PROVIDERS.has(m.provider as string)) push(m);
  for (const m of relabelled) if (m.provider !== 'openrouter') push(m);
  for (const m of relabelled) {
    if (m.provider === 'openrouter' && directBare.has(bareModelName(m.id)) && !/^openrouter\/(free|auto)$/.test(m.id)) continue;
    push(m);
  }
  return out;
}

/** Normalize the server's provider-specific discovery payload to the ModelSpec UI contract. */
export function normalizeLiveModelSpec(raw: any): ModelSpec | null {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id.trim()) return null;
  const id = raw.id.trim();
  const label = String(raw.label || raw.name || id).trim();
  // Un identifiant openrouter/… est routé par OpenRouter : le libellé du fournisseur doit le dire (jamais le vendeur).
  const provider = id.toLowerCase().startsWith('openrouter/') ? 'openrouter' : LIVE_MODEL_PROVIDERS.includes(raw.provider) ? raw.provider : 'other';
  const rawCaps = Array.isArray(raw.caps) ? raw.caps : Array.isArray(raw.capabilities) ? raw.capabilities : [];
  const caps = rawCaps
    .filter((cap: unknown): cap is string => typeof cap === 'string')
    .map((cap: string) => LIVE_MODEL_CAPABILITIES.find((known) => known.toLowerCase() === cap.toLowerCase()))
    .filter((cap: ModelCapability | undefined): cap is ModelCapability => Boolean(cap));
  if (!caps.includes('text') && !caps.includes('imagegen') && !caps.includes('imageGeneration')) caps.push('text');

  const inputPrice = finiteNonNegative(raw.pricing?.promptPerM ?? raw.inputCostEur ?? raw.inputPriceEurPerM);
  const outputPrice = finiteNonNegative(raw.pricing?.completionPerM ?? raw.outputCostEur ?? raw.outputPriceEurPerM);
  const isFree = Boolean(raw.freeTier || raw.isFreeTier || raw.cost === 'free');
  const contextWindowNum = positiveInteger(raw.contextWindowNum ?? raw.maxTokens);
  const contextWindow = typeof raw.contextWindow === 'string'
    ? raw.contextWindow
    : contextWindowNum
    ? `${contextWindowNum.toLocaleString('fr-FR')} tokens`
    : 'Non précisé';
  const numericTier = Number(raw.tier);
  const tier: ModelSpec['tier'] = numericTier >= 1 && numericTier <= 4
    ? (numericTier as ModelSpec['tier'])
    : isFree ? 1 : 2;
  const cost = raw.cost === 'free' || raw.cost === 'cheap' || raw.cost === 'paid'
    ? raw.cost
    : isFree ? 'free' : inputPrice !== undefined && inputPrice <= 0.5 ? 'cheap' : 'paid';
  const pricing = inputPrice !== undefined && outputPrice !== undefined
    ? { promptPerM: inputPrice, completionPerM: outputPrice }
    : undefined;

  return {
    ...raw,
    id,
    label,
    name: label,
    provider,
    caps,
    tier,
    cost,
    costStatus: raw.costStatus === 'known' || raw.costStatus === 'unknown'
      ? raw.costStatus
      : pricing ? 'known' : 'unknown',
    contextWindow,
    ...(contextWindowNum ? { contextWindowNum } : {}),
    maxOutputTokens: positiveInteger(raw.maxOutputTokens ?? raw.outputTokenLimit),
    description: String(raw.description || raw.tagline || label),
    isLive: raw.isLive ?? true,
    status: raw.status === 'limited' || raw.status === 'unavailable' ? raw.status : 'available',
    freeTier: isFree,
    ...(pricing ? { pricing } : {}),
  };
}

function finiteNonNegative(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function positiveInteger(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

export async function syncLiveModelsCatalog(
  apiKeys: ApiKeyRecord[] = [],
  forceRefresh: boolean = false
): Promise<{ success: boolean; count: number; models: ModelSpec[]; timestamp: string }> {
  try {
    const nowStr = new Date().toISOString();

    const openRouterKey = apiKeys.find((k) => k.provider === 'openrouter' && k.key?.trim())?.key?.trim();
    const groqKey = apiKeys.find((k) => k.provider === 'groq' && k.key?.trim())?.key?.trim();
    const mistralKey = apiKeys.find(
      (k) => (k.provider === 'mistral' || (k.service || '').toLowerCase().includes('mistral') || (k.service || '').toLowerCase().includes('codestral')) && k.key?.trim()
    )?.key?.trim();
    const geminiKey = apiKeys.find(
      (k) => (k.provider === 'gemini' || k.provider === 'google' || k.id === 'k_gemini_server') && k.key?.trim()
    )?.key?.trim();
    const openaiKey = apiKeys.find((k) => k.provider === 'openai' && k.key?.trim())?.key?.trim();
    const anthropicKey = apiKeys.find((k) => (k.provider === 'anthropic' || (k.service || '').toLowerCase().includes('claude')) && k.key?.trim())?.key?.trim();
    const deepseekKey = apiKeys.find((k) => k.provider === 'deepseek' && k.key?.trim())?.key?.trim();
    const qwenKey = apiKeys.find((k) => (k.provider === 'qwen' || (k.service || '').toLowerCase().includes('dashscope') || (k.service || '').toLowerCase().includes('qwen')) && k.key?.trim())?.key?.trim();

    const res = await fetch('/api/models/live-catalog', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        openRouterKey,
        mistralKey,
        geminiKey,
        groqKey,
        openaiKey,
        anthropicKey,
        deepseekKey,
        qwenKey,
        forceRefresh,
      }),
    });

    if (!res.ok) {
      throw new Error(`Erreur serveur (${res.status})`);
    }

    const data = await res.json();
    const liveModels: ModelSpec[] = Array.isArray(data.models)
      ? data.models.map(normalizeLiveModelSpec).filter((model: ModelSpec | null): model is ModelSpec => model !== null)
      : [];
    let returnedModels: ModelSpec[] = liveModels.length > 0 ? mergeLiveCatalog(liveModels) : [];

    if (Array.isArray(data.models)) applyLiveLabelsToModels(data.models);

    // Fallback to MASTER_MODELS_CATALOG if returned empty
    if (returnedModels.length === 0) {
      returnedModels = MASTER_MODELS_CATALOG;
    }

    if (typeof window !== 'undefined') {
      localStorage.setItem('cockpit_synced_models_v1', JSON.stringify(returnedModels));
      localStorage.setItem('cockpit_models_last_sync', nowStr);
      window.dispatchEvent(new CustomEvent('cockpit-models-updated', { detail: returnedModels }));
    }

    return {
      success: true,
      count: returnedModels.length,
      models: returnedModels,
      timestamp: nowStr,
    };
  } catch (err: any) {
    console.warn('[Sync Live Models] Sync failed, using Master Catalog:', err);
    const fallback = MASTER_MODELS_CATALOG;
    const nowStr = new Date().toISOString();
    if (typeof window !== 'undefined') {
      localStorage.setItem('cockpit_synced_models_v1', JSON.stringify(fallback));
      localStorage.setItem('cockpit_models_last_sync', nowStr);
      window.dispatchEvent(new CustomEvent('cockpit-models-updated', { detail: fallback }));
    }
    return {
      success: true,
      count: fallback.length,
      models: fallback,
      timestamp: nowStr,
    };
  }
}


// Au chargement : réapplique les derniers noms live mémorisés (aucun réseau).
if (typeof window !== 'undefined') applyLiveLabelsToModels([]);

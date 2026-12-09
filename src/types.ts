export type AIProviderId =
  | 'gemini'
  | 'google'
  | 'openrouter'
  | 'mistral'
  | 'groq'
  | 'agnes'
  | 'pollinations'
  | 'krea'
  | 'minimax'
  | 'anthropic'
  | 'openai'
  | 'deepseek'
  | 'qwen'
  | 'venice'
  | 'huggingface'
  | 'ifm'
  | 'zai'
  | 'meta'
  | 'cloudflare'
  | 'fal'
  | 'other';

export type ModelCapability =
  | 'text'
  | 'vision'
  | 'pdf'
  | 'audio'
  | 'video'
  | 'imagegen'
  | 'web'
  | 'long'
  | 'fast'
  | 'reasoning'
  | 'code'
  | 'streaming'
  | 'toolCalling'
  | 'structuredOutput'
  | 'imageGeneration'
  | 'imageEditing'
  | 'videoGeneration';

export type CostTier = 'free' | 'cheap' | 'paid';

export type ModelSortOption =
  | 'recommended'
  | 'name'
  | 'price_asc'
  | 'context_desc'
  | 'speed_desc';

export type ProviderHealthState = 'operational' | 'degraded' | 'unavailable';

export interface ModelSpec {
  id: string;
  label: string;
  name?: string;
  provider: AIProviderId;
  caps: ModelCapability[];
  tier: 1 | 2 | 3 | 4;
  cost: CostTier;
  costStatus?: 'known' | 'unknown';
  contextWindow: string;
  contextWindowNum?: number;
  maxOutputTokens?: number;
  description: string;
  isLive?: boolean;
  speedTps?: number;
  modalities?: string[];
  pricing?: {
    promptPerM: number;
    completionPerM: number;
  };
  inputPriceEurPerM?: number;
  outputPriceEurPerM?: number;
  freeTier?: boolean;
  status?: 'available' | 'limited' | 'unavailable';
  lastError?: string;
  latencyMs?: number;
  rpm?: number | string;
  tpm?: number | string;
  rpd?: number | string;
  tpd?: number | string;
  capabilitiesDetailed?: {
    text?: boolean;
    vision?: boolean;
    reasoning?: boolean;
    streaming?: boolean;
    toolCalling?: boolean;
    structuredOutput?: boolean;
    imageGeneration?: boolean;
    imageEditing?: boolean;
    videoGeneration?: boolean;
    audio?: boolean;
    video?: boolean;
    code?: boolean;
    agent?: boolean;
  };
  priorityOrder?: number;
  openRouterTier?: 'free_router' | 'free_model' | 'paid_router' | 'paid_model';
}

export interface Attachment {
  name: string;
  type: string;
  size: number;
  dataUrl?: string | null;
  text?: string | null;
  pages?: number;
  mediaKind?: 'image' | 'pdf' | 'audio' | 'video' | 'sheet' | 'doc';
  frames?: string[];
  frameTimes?: string[];
  videoInfo?: string;
  needsNative?: boolean;
}

export interface WebSource {
  url: string;
  title: string;
}

export interface MessageUsage {
  promptTokens?: number;
  candidatesTokens?: number;
  totalTokens?: number;
  estimatedCostEur?: number;
}

export interface MessageMediaItem {
  id: string;
  type: 'image' | 'video';
  url: string;
  proxyUrl?: string;
  posterUrl?: string;
  prompt: string;
  engine: string;
  model: string;
  aspectRatio?: string;
  seed?: number;
  duration?: number | string;
  freeTier?: boolean;
  creditInfo?: string;
  timestamp?: string;
}

export type ChatExecutionMode = 'solo' | 'squad_relay' | 'consensus' | 'arena_compare' | 'heavy_team';

export interface ChatTeamMember {
  id: string;
  roleName: string;
  modelId: string;
  provider: AIProviderId | string;
  emoji: string;
  systemInstruction?: string;
  enableWebSearch?: boolean;
}

export interface ChatTeamPreset {
  id: string;
  name: string;
  icon: string;
  description: string;
  mode: ChatExecutionMode;
  members: ChatTeamMember[];
}

export interface MessageMultiResponse {
  model: string;
  modelEmoji?: string;
  provider?: string;
  roleName?: string;
  content: string;
  latency?: number;
  sources?: WebSource[];
}

export interface RequestTelemetry {
  latencyMs?: number;
  upstreamLatencyMs?: number;
  ttftMs?: number;
  totalDurationMs?: number;
  tokensPerSec?: number;
  anonymityShield?: {
    shieldActive: boolean;
    ipMasked: boolean;
    zeroRetention: boolean;
    dataCollection: string;
    serverRelay: string;
    clientIpHidden: boolean;
  };
}

export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  model?: string;
  modelEmoji?: string;
  time?: string;
  timestamp?: string;
  latency?: number;
  telemetry?: RequestTelemetry;
  tokensPerSec?: number;
  attachments?: Attachment[];
  imageUrls?: string[];
  media?: MessageMediaItem[];
  sources?: WebSource[];
  /** La recherche web était activée pour cette réponse (bascule « Web Actif »). */
  webSearchRequested?: boolean;
  /** Vrai si un outil de recherche web natif a réellement été utilisé. */
  webSearchApplied?: boolean;
  /** Recherche web lancée automatiquement (question d'actualité détectée par le serveur). */
  webSearchAuto?: boolean;
  usage?: MessageUsage;
  isStreaming?: boolean;
  switchedFrom?: string;
  fallbackReason?: string;
  provider?: string;
  /** Trace de raisonnement IFM à rejouer telle quelle (y compris une chaîne vide). */
  reasoning_content?: string;
  teamRole?: string;
  teamStep?: { current: number; total: number; title: string };
  /** Progression réelle d'une équipe (projet lourd) : tâches, fournisseurs servis, temps mesurés. */
  teamProgress?: import('./lib/teamProgress').TeamProgressSnapshot;
  multiResponses?: MessageMultiResponse[];
  consensusData?: {
    agreements: string[];
    divergences: string[];
    /** Deprecated display field; must never be presented as a factual confidence score. */
    confidence: string;
    /** Heuristic lexical overlap (0–100), not a probability or correctness score. */
    agreementRate?: number | null;
    agreementMethod?: 'lexical_overlap';
    arbiterUsed?: boolean;
    arbiterError?: string;
  };
  orchestratorLead?: string;
  workerModel?: string;
  isDelegated?: boolean;
  delegationReason?: string;
  tokensSavedOnLead?: number;
  tokens?: { prompt?: number; response?: number; total?: number };
  costEur?: number;
}

export interface Conversation {
  id: string;
  title: string;
  messages: Message[];
  model: string;
  created: string;
  profileId: string;
  systemPrompt?: string;
}

export interface ApiKeyRecord {
  id: string;
  provider: AIProviderId | 'other';
  service: string;
  key: string;
  username?: string;
  providerUrl?: string;
  notes?: string;
  date: string;
  baseUrl?: string;
  /**
   * Renseignés par le serveur quand il renvoie une clé MASQUÉE (`key` vide) : une clé existe côté coffre.
   * Renvoyés tels quels au serveur, ils signifient « ne touche pas à cette clé ». Jamais enregistrés.
   */
  hasKey?: boolean;
  keyHint?: string;
  masked?: boolean;
}

export interface Profile {
  id: string;
  name: string;
  emoji: string;
  role: 'user' | 'guest';
  pinHash?: string | null;
  created: string;
  lastLogin?: string;
}

export interface PromptItem {
  id: string;
  cat: 'musique' | 'video' | 'code' | 'redaction' | 'recherche' | 'apprentissage' | 'reflexion' | 'creation' | 'custom' | 'wangp';
  title: string;
  model: string;
  color?: string;
  text: string;
  isCustom?: boolean;
}

export interface ExpenseRecord {
  id: number;
  date: string;
  amount: number;
  desc: string;
  model?: string;
  tokens?: number;
  tokensIn?: number;
  tokensOut?: number;
  /** Jetons de réflexion (inclus dans tokensOut), si le fournisseur les communique. */
  tokensThoughts?: number;
  /** false : le fournisseur n'a renvoyé aucun décompte → affiché « non communiqué » (jamais estimé). */
  tokensReported?: boolean;
  /** Coût au tarif payant OFFICIEL du fournisseur (Gemini : grille ai.google.dev), pour information. */
  officialCostEur?: number;
  isAuto?: boolean;
}

/** Décompte de jetons réellement renvoyé par le fournisseur pour un appel. */
export interface ExpenseUsage {
  promptTokens?: number;
  completionTokens?: number;
  thoughtsTokens?: number;
  totalTokens?: number;
  /** false si le fournisseur n'a rien communiqué. */
  reported: boolean;
  officialCostEur?: number;
}

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  updated: number;
  profileId?: string;
}

export interface AgentWorkflowStep {
  title: string;
  description: string;
  modelSpecialty: string;
  systemPrompt?: string;
  webSearch?: boolean;
  provider?: AIProviderId | string;
  modelId?: string;
  enableSubagent?: boolean;
}

export interface AgentWorkflow {
  id: string;
  name: string;
  icon: string;
  badge: string;
  description: string;
  suggestedPrompt: string;
  steps: AgentWorkflowStep[];
  isCustom?: boolean;
}

export interface AgentWorkflowExecution {
  id: string;
  workflowId: string;
  workflowName: string;
  workflowIcon: string;
  inputPrompt: string;
  timestamp: string;
  durationMs: number;
  totalTokens?: number;
  stepResults: {
    stepIndex: number;
    title: string;
    model: string;
    output: string;
    durationMs: number;
    sources?: { url: string; title: string }[];
  }[];
}

export interface ArenaComparison {
  id: string;
  prompt: string;
  timestamp: string;
  models: {
    modelId: string;
    modelLabel: string;
    response: string;
    latency: number;
    tokens?: number;
    costEur?: number;
    cacheHit?: boolean;
    error?: string;
  }[];
  winnerModelId?: string;
}

export interface SubtitleCue {
  id: number;
  startTime: string; // Format "00:00:01,200"
  endTime: string;   // Format "00:00:04,500"
  startMs: number;
  endMs: number;
  speaker?: string;
  text: string;
}

export interface AudioAnalysisSession {
  id: string;
  title: string;
  audioName: string;
  audioDuration: number;
  audioUrl?: string;
  mimeType: string;
  createdAt: string;
  language: string;
  style: 'standard' | 'short_viral' | 'paragraphs';
  srtContent: string;
  vttContent: string;
  plainText: string;
  cues: SubtitleCue[];
  stats: {
    wordsCount: number;
    cuesCount: number;
    speakingSpeedWpm: number;
    detectedLanguage: string;
    speakersCount?: number;
  };
}

export type LeaderboardCategory = 'agent' | 'chat' | 'code' | 'image' | 'video' | 'all';

export interface LeaderboardModel {
  id: string;
  name: string;
  provider: string;
  providerLogo?: string;
  category: ('agent' | 'chat' | 'code' | 'image' | 'video')[];
  arenaElo: number;
  scoreTask: number; // 0 - 100 benchmark score
  rank: number;
  winRate: number; // e.g. 78%
  speedTps: number; // tokens/sec or sec/img
  contextWindow: string;
  costInput1M: number; // $ per 1M input tokens
  costOutput1M: number; // $ per 1M output tokens
  license: 'Propriétaire' | 'Open Source' | 'Open Weights';
  releaseDate: string;
  badges: string[];
  description: string;
  keyBenchmark: string;
  recommendedFor: string;
  orchestratorModelId?: string;
}

export interface ProjectFileIssue {
  id: string;
  filePath: string;
  line?: number;
  type: 'syntax' | 'seo' | 'security' | 'perf' | 'a11y' | 'broken_link';
  severity: 'critical' | 'warning' | 'info';
  message: string;
  codeSnippet?: string;
  suggestion?: string;
  autoFixable?: boolean;
}

export interface ProjectAuditFile {
  path: string;
  name: string;
  extension: string;
  content: string;
  originalContent: string;
  correctedContent?: string;
  size: number;
  isBinary?: boolean;
  issues: ProjectFileIssue[];
  isFixed?: boolean;
}

export interface ProjectAuditReport {
  projectName: string;
  totalFiles: number;
  totalSize: number;
  overallScore: number; // 0 - 100
  categoriesScore: {
    syntax: number;
    seo: number;
    security: number;
    perf: number;
    a11y: number;
  };
  issuesCount: {
    critical: number;
    warning: number;
    info: number;
  };
  summary: string;
  createdAt: string;
}


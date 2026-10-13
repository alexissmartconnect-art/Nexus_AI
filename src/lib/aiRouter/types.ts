/**
 * MULTI-PROVIDER AI ROUTER — TYPES & CONTRACTS
 * 
 * Production-grade contracts for provider abstraction, model capabilities,
 * routing strategies, task classification, cost control, and quality gates.
 */

export type AIProviderId =
  | 'gemini'
  | 'openrouter'
  | 'groq'
  | 'mistral'
  | 'agnes'
  | 'openai'
  | 'anthropic'
  | 'deepseek'
  | 'qwen'
  | 'local';

export type ModelCapability =
  | 'TEXT'
  | 'FAST'
  | 'CHEAP'
  | 'FREE'
  | 'CODE'
  | 'REASONING'
  | 'LONG_CONTEXT'
  | 'VISION'
  | 'MULTIMODAL'
  | 'TOOLS'
  | 'STRUCTURED_OUTPUT'
  | 'IMAGE'
  | 'AUDIO'
  | 'VIDEO'
  | 'WEB';

export type TaskIntent =
  | 'CHAT'
  | 'SUMMARIZATION'
  | 'TRANSLATION'
  | 'RESEARCH'
  | 'CODING'
  | 'CODE_REVIEW'
  | 'DEBUGGING'
  | 'REASONING'
  | 'LONG_CONTEXT'
  | 'VISION_ANALYSIS'
  | 'DOCUMENT_ANALYSIS'
  | 'WEB_RESEARCH'
  | 'STRUCTURED_EXTRACTION'
  | 'CREATIVE_WRITING'
  | 'IMAGE_TASK'
  | 'AUDIO_TASK'
  | 'VIDEO_TASK'
  | 'AGENTIC_TASK';

export type RoutingStrategy = 'FREE' | 'ECO' | 'BALANCED' | 'MAX_QUALITY';

export type ProviderHealthStatus = 'HEALTHY' | 'DEGRADED' | 'TEMPORARILY_UNAVAILABLE';

export type QualityGateStatus = 'PASS' | 'WARNING' | 'FAIL' | 'NOT_TESTED';

export type CostAccountingType = 'ACTUAL_COST' | 'ESTIMATED_COST';

export type TokenAccountingType = 'MEASURED' | 'ESTIMATED';

export interface ModelMetadata {
  id: string;
  name: string;
  provider: AIProviderId;
  capabilities: ModelCapability[];
  contextWindow: number;
  maxOutputTokens: number;
  pricing: {
    promptPerMillionEur: number;
    completionPerMillionEur: number;
    isVerifiedFree: boolean;
  };
  latencyScoreMs?: number;
  tokensPerSec?: number;
  status: 'active' | 'deprecated' | 'unknown';
}

export interface TaskClassification {
  intent: TaskIntent;
  requiredCapabilities: ModelCapability[];
  isFastPathCandidate: boolean;
  requiresFreshness: boolean;
  hasStrictTimeWindow: boolean;
  complexityScore: number; // 1 to 5
  estimatedTokens: {
    input: number;
    output: number;
  };
}

export interface RouterSelectionDecision {
  selectedModel: ModelMetadata;
  strategy: RoutingStrategy;
  classification: TaskClassification;
  routingReason: string;
  fallbackChain: ModelMetadata[];
  isFastPath: boolean;
  estimatedCostEur: number;
  isFreeTier: boolean;
}

export interface RouterTelemetryRecord {
  requestId: string;
  timestamp: number;
  taskIntent: TaskIntent;
  strategy: RoutingStrategy;
  provider: AIProviderId;
  modelId: string;
  isFastPath: boolean;
  fallbackCount: number;
  timeToFirstTokenMs?: number;
  generationDurationMs: number;
  totalDurationMs: number;
  tokens: {
    input: number;
    output: number;
    total: number;
    accounting: TokenAccountingType;
  };
  cost: {
    amountEur: number;
    type: CostAccountingType;
  };
  toolsUsed: string[];
  qualityStatus: QualityGateStatus;
  qualityNotes?: string[];
  errorCategory?: string;
}

export interface RouterMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp?: string | number;
  attachments?: Array<{
    name?: string;
    type?: string;
    dataUrl?: string;
    text?: string;
    mediaKind?: 'image' | 'pdf' | 'doc' | 'audio' | 'video';
  }>;
}

export interface RouterGenerateRequest {
  messages: RouterMessage[];
  systemInstruction?: string;
  strategy?: RoutingStrategy;
  preferredModelId?: string;
  tools?: Array<{
    name: string;
    description: string;
    parameters: Record<string, any>;
  }>;
  structuredSchema?: Record<string, any>;
  webSearch?: boolean;
  maxTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
  customApiKey?: string;
  userEmail?: string;
}

export interface RouterGenerateResponse {
  text: string;
  model: string;
  provider: AIProviderId;
  decision: RouterSelectionDecision;
  telemetry: RouterTelemetryRecord;
  toolCalls?: Array<{
    name: string;
    args: Record<string, any>;
    result?: any;
  }>;
  sources?: Array<{
    title: string;
    url: string;
    snippet: string;
  }>;
}

export interface AIProvider {
  id: AIProviderId;
  name: string;
  supportsCapability(cap: ModelCapability): boolean;
  estimateCost(modelId: string, inputTokens: number, outputTokens: number): { estimatedCostEur: number; isFree: boolean };
  generate(req: RouterGenerateRequest, model: ModelMetadata): Promise<RouterGenerateResponse>;
  stream(req: RouterGenerateRequest, model: ModelMetadata, onChunk: (text: string) => void): Promise<RouterGenerateResponse>;
  healthCheck(): Promise<{ status: ProviderHealthStatus; latencyMs: number }>;
}

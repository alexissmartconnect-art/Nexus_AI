/**
 * MULTI-PROVIDER AI ROUTER — TASK CLASSIFIER
 * 
 * Classifies user intent, freshness requirement, temporal windows,
 * and extracts the strict set of required capabilities.
 */

import { TaskClassification, TaskIntent, ModelCapability, RouterMessage } from './types';

// Fast greetings and simple queries regex
const FAST_GREETING_REGEX = /^(bonjour|salut|hello|hi|hey|coucou|yo|bonsoir|merci|ça va|ca va|comment vas-tu|qui es-tu|aide|help)\b[!.? ]*$/i;

// Freshness triggers
const FRESHNESS_KEYWORDS = [
  'latest',
  'actuel',
  'actuelle',
  'actuellement',
  'aujourd\'hui',
  'today',
  'récent',
  'récente',
  'dernière',
  'dernier',
  'dernières',
  'derniers',
  'news',
  'actualité',
  'actualités',
  'prix actuel',
  'cours actuel',
  'version actuelle',
  'nouveauté',
  'sortie',
  '2026',
];

// Strict temporal window triggers
const STRICT_TIME_WINDOW_KEYWORDS = [
  'dernières 24h',
  '24 heures',
  'aujourd\'hui',
  'cette semaine',
  'ce mois-ci',
  'depuis hier',
  'last 24 hours',
  'this week',
  'past 7 days',
];

// Coding keywords
const CODE_KEYWORDS = [
  'code',
  'bug',
  'debug',
  'error',
  'erreur',
  'function',
  'fonction',
  'script',
  'api',
  'sql',
  'react',
  'typescript',
  'javascript',
  'python',
  'component',
  'refactor',
  'css',
  'html',
  'tailwind',
  'git',
  'docker',
  'json',
  'regex',
  'endpoint',
  'interface',
];

// Reasoning triggers
const REASONING_KEYWORDS = [
  'prouve',
  'démontre',
  'mathématiques',
  'équation',
  'logique',
  'déduction',
  'pourquoi',
  'raisonnement',
  'algorithme',
  'optimisation complexe',
  'stratégie détaillée',
  'analyse comparative',
];

export function classifyTask(
  messages: RouterMessage[],
  structuredOutputRequested = false,
  toolsRequested = false
): TaskClassification {
  const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user');
  const text = (lastUserMessage?.content || '').trim().toLowerCase();
  const attachments = lastUserMessage?.attachments || [];

  // Compute text length & token estimate (~4 chars per token)
  const fullText = messages.map((m) => m.content).join(' ');
  const estInputTokens = Math.max(10, Math.ceil(fullText.length / 4));

  // 1. Multimodal Checks
  const hasImages = attachments.some(
    (a) => a.mediaKind === 'image' || a.type?.startsWith('image/') || a.dataUrl?.startsWith('data:image/')
  );
  const hasVideo = attachments.some(
    (a) => a.mediaKind === 'video' || a.type?.startsWith('video/')
  );
  const hasAudio = attachments.some(
    (a) => a.mediaKind === 'audio' || a.type?.startsWith('audio/')
  );
  const hasDocs = attachments.some(
    (a) => a.mediaKind === 'pdf' || a.mediaKind === 'doc' || a.name?.endsWith('.pdf') || (a.text && a.text.length > 4000)
  );

  // 2. Freshness & Temporal Intent
  const requiresFreshness = FRESHNESS_KEYWORDS.some((kw) => text.includes(kw));
  const hasStrictTimeWindow = STRICT_TIME_WINDOW_KEYWORDS.some((kw) => text.includes(kw));

  // 3. Fast Path Evaluation
  const isSingleShortTurn = messages.length <= 2 && text.length < 80;
  const isGreeting = FAST_GREETING_REGEX.test(text);
  const isFastPathCandidate =
    !hasImages &&
    !hasVideo &&
    !hasAudio &&
    !hasDocs &&
    !toolsRequested &&
    !structuredOutputRequested &&
    !requiresFreshness &&
    (isGreeting || (isSingleShortTurn && !CODE_KEYWORDS.some((kw) => text.includes(kw))));

  // 4. Intent Detection
  let intent: TaskIntent = 'CHAT';

  if (hasVideo) {
    intent = 'VIDEO_TASK';
  } else if (hasAudio) {
    intent = 'AUDIO_TASK';
  } else if (hasImages) {
    intent = 'VISION_ANALYSIS';
  } else if (hasDocs) {
    intent = 'DOCUMENT_ANALYSIS';
  } else if (structuredOutputRequested) {
    intent = 'STRUCTURED_EXTRACTION';
  } else if (CODE_KEYWORDS.some((kw) => text.includes(kw)) || /```[\s\S]*```/.test(lastUserMessage?.content || '')) {
    if (text.includes('bug') || text.includes('erreur') || text.includes('fix')) {
      intent = 'DEBUGGING';
    } else if (text.includes('review') || text.includes('auditer')) {
      intent = 'CODE_REVIEW';
    } else {
      intent = 'CODING';
    }
  } else if (requiresFreshness || text.includes('cherche') || text.includes('recherche')) {
    intent = 'WEB_RESEARCH';
  } else if (REASONING_KEYWORDS.some((kw) => text.includes(kw))) {
    intent = 'REASONING';
  } else if (text.includes('résume') || text.includes('synthèse') || text.includes('summary')) {
    intent = 'SUMMARIZATION';
  } else if (text.includes('traduis') || text.includes('translate')) {
    intent = 'TRANSLATION';
  } else if (estInputTokens > 25000) {
    intent = 'LONG_CONTEXT';
  }

  // 5. Capability Resolution
  const requiredCapabilities: ModelCapability[] = ['TEXT'];

  if (isFastPathCandidate) {
    requiredCapabilities.push('FAST');
  }

  if (hasImages || hasVideo) {
    requiredCapabilities.push('VISION', 'MULTIMODAL');
  }

  if (hasAudio) {
    requiredCapabilities.push('AUDIO', 'MULTIMODAL');
  }

  if (hasDocs || estInputTokens > 20000) {
    requiredCapabilities.push('LONG_CONTEXT');
  }

  if (intent === 'CODING' || intent === 'DEBUGGING' || intent === 'CODE_REVIEW') {
    requiredCapabilities.push('CODE');
  }

  if (intent === 'REASONING') {
    requiredCapabilities.push('REASONING');
  }

  if (requiresFreshness || intent === 'WEB_RESEARCH') {
    requiredCapabilities.push('WEB');
  }

  if (toolsRequested) {
    requiredCapabilities.push('TOOLS');
  }

  if (structuredOutputRequested) {
    requiredCapabilities.push('STRUCTURED_OUTPUT');
  }

  // 6. Complexity Score (1 to 5)
  let complexityScore = 1;
  if (intent === 'REASONING' || intent === 'DEBUGGING' || (intent === 'CODING' && estInputTokens > 2000)) {
    complexityScore = 5;
  } else if (hasDocs || hasImages || intent === 'WEB_RESEARCH' || toolsRequested) {
    complexityScore = 4;
  } else if (intent === 'CODING' || intent === 'SUMMARIZATION') {
    complexityScore = 3;
  } else if (!isFastPathCandidate) {
    complexityScore = 2;
  }

  const estimatedOutputTokens =
    intent === 'CODING' || intent === 'REASONING'
      ? 1500
      : isFastPathCandidate
      ? 150
      : 600;

  return {
    intent,
    requiredCapabilities: Array.from(new Set(requiredCapabilities)),
    isFastPathCandidate,
    requiresFreshness,
    hasStrictTimeWindow,
    complexityScore,
    estimatedTokens: {
      input: estInputTokens,
      output: estimatedOutputTokens,
    },
  };
}

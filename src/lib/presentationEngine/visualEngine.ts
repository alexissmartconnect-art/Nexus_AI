import { SparkVisual, SparkChartData, SparkProcessStep, SparkBigNumber, SlideLayout } from '../../types/genspark';

/**
 * Procedural executive SVG diagrams (Finance, AI, Boardroom, Tech, Strategy)
 * Built cleanly without external third-party mock imagery (Rule 1 compliant).
 */
const VECTOR_DIAGRAM_COLLECTION: Record<string, string[]> = {
  finance: [
    'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500"><rect width="800" height="500" fill="%2306130e"/><circle cx="400" cy="250" r="160" fill="none" stroke="%2310b981" stroke-width="2" stroke-dasharray="6 6"/><path d="M 150 380 Q 280 320 400 220 T 650 120" fill="none" stroke="%2334d399" stroke-width="4"/><circle cx="650" cy="120" r="8" fill="%2334d399"/><text x="400" y="440" fill="%236ee7b7" font-family="sans-serif" font-size="16" text-anchor="middle" font-weight="bold">FINANCIAL TRAJECTORY & CAPITAL EFFICIENCY</text></svg>',
  ],
  ai: [
    'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500"><rect width="800" height="500" fill="%23070b1e"/><circle cx="400" cy="250" r="80" fill="%2338bdf8" fill-opacity="0.1" stroke="%2338bdf8" stroke-width="2"/><circle cx="280" cy="200" r="40" fill="%23818cf8" fill-opacity="0.1" stroke="%23818cf8" stroke-width="2"/><circle cx="520" cy="200" r="40" fill="%23818cf8" fill-opacity="0.1" stroke="%23818cf8" stroke-width="2"/><line x1="280" y1="200" x2="400" y2="250" stroke="%2338bdf8" stroke-width="2"/><line x1="520" y1="200" x2="400" y2="250" stroke="%2338bdf8" stroke-width="2"/><text x="400" y="440" fill="%2393c5fd" font-family="sans-serif" font-size="16" text-anchor="middle" font-weight="bold">MULTI-MODEL ORCHESTRATION & NEURAL TOPOLOGY</text></svg>',
  ],
  boardroom: [
    'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500"><rect width="800" height="500" fill="%230b0e14"/><rect x="180" y="140" width="440" height="220" rx="16" fill="%231e293b" stroke="%23475569" stroke-width="2"/><rect x="220" y="180" width="100" height="140" rx="8" fill="%23334155"/><rect x="350" y="180" width="100" height="140" rx="8" fill="%23334155"/><rect x="480" y="180" width="100" height="140" rx="8" fill="%230ea5e9" fill-opacity="0.3" stroke="%230ea5e9"/><text x="400" y="440" fill="%23cbd5e1" font-family="sans-serif" font-size="16" text-anchor="middle" font-weight="bold">EXECUTIVE GOVERNANCE & STRATEGIC ALIGNMENT</text></svg>',
  ],
  tech: [
    'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500"><rect width="800" height="500" fill="%23090d16"/><polygon points="400,120 550,200 550,360 400,440 250,360 250,200" fill="none" stroke="%2306b6d4" stroke-width="3"/><circle cx="400" cy="280" r="60" fill="%2306b6d4" fill-opacity="0.15" stroke="%2322d3ee" stroke-width="2"/><text x="400" y="465" fill="%23a5f3fc" font-family="sans-serif" font-size="16" text-anchor="middle" font-weight="bold">SECURE INFRASTRUCTURE & SCALABLE AGENTS</text></svg>',
  ],
  general: [
    'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500"><rect width="800" height="500" fill="%230d1117"/><circle cx="400" cy="250" r="140" fill="none" stroke="%236366f1" stroke-width="2"/><path d="M 260 250 L 540 250 M 400 110 L 400 390" stroke="%23818cf8" stroke-width="1.5" stroke-dasharray="4 4"/><text x="400" y="440" fill="%23c7d2fe" font-family="sans-serif" font-size="16" text-anchor="middle" font-weight="bold">TARGET ARCHITECTURE & VALUE MATRIX</text></svg>',
  ],
};

/**
 * Returns a high-resolution, topic-relevant vector diagram SVG URI
 */
export function getContextualImageUrl(topic: string, index = 0): string {
  const lower = topic.toLowerCase();
  let pool = VECTOR_DIAGRAM_COLLECTION.general;

  if (lower.includes('finance') || lower.includes('banque') || lower.includes('bourse') || lower.includes('trésor') || lower.includes('roi') || lower.includes('budget')) {
    pool = VECTOR_DIAGRAM_COLLECTION.finance;
  } else if (lower.includes('ia') || lower.includes('intelligence') || lower.includes('llm') || lower.includes('modèle') || lower.includes('deep learning')) {
    pool = VECTOR_DIAGRAM_COLLECTION.ai;
  } else if (lower.includes('comex') || lower.includes('codir') || lower.includes('direction') || lower.includes('stratégie') || lower.includes('gouvernance')) {
    pool = VECTOR_DIAGRAM_COLLECTION.boardroom;
  } else if (lower.includes('tech') || lower.includes('cloud') || lower.includes('cyber') || lower.includes('données') || lower.includes('système')) {
    pool = VECTOR_DIAGRAM_COLLECTION.tech;
  }

  return pool[index % pool.length];
}

/**
 * Generates default high-impact data visualization for data_viz slides
 */
export function generateDefaultChart(topic: string): SparkChartData {
  return {
    type: 'bar',
    title: 'Évolution & Gains Mesurés (%)',
    data: [
      { label: 'Gain Productivité', value: 74, unit: '%', color: '#8b5cf6' },
      { label: 'Réduction Coûts', value: 85, unit: '%', color: '#10b981' },
      { label: 'Délai d’Exécution', value: 62, unit: '%', color: '#38bdf8' },
      { label: 'Taux d’Adoption', value: 91, unit: '%', color: '#f59e0b' },
    ],
  };
}

/**
 * Generates default process steps for process layouts
 */
export function generateDefaultProcess(topic: string): SparkProcessStep[] {
  return [
    { step: 1, title: 'Cadrage & Audit', description: 'Cartographie des besoins et définition des KPIs cibles', metric: 'Semaines 1-2' },
    { step: 2, title: 'Prototypage & Sandbox', description: 'Expérimentation en environnement sécurisé et isolé', metric: 'Semaines 3-6' },
    { step: 3, title: 'Déploiement Pilote', description: 'Intégration auprès des équipes métiers pionnières', metric: 'Mois 2-3' },
    { step: 4, title: 'Mise à l’Échelle', description: 'Généralisation et gouvernance continue de l’écosystème', metric: 'Mois 4+' },
  ];
}

/**
 * Generates big number headline metric
 */
export function generateDefaultBigNumber(topic: string): SparkBigNumber {
  return {
    value: '8.4x',
    label: 'Accélération Opérationnelle Constatée',
    description: 'Facteur moyen de multiplication de la productivité après déploiement de l’architecture ciblée.',
    contextBadge: 'Benchmark Benchmark Exécutif 2026',
  };
}

/**
 * Calculates responsive typography classes for a slide title depending on its character length
 * to prevent unsightly line breaks and viewport overflow.
 */
export function calculateTitleTypography(titleLength: number): {
  titleClass: string;
  maxCharsPerLine: number;
} {
  if (titleLength < 35) {
    return { titleClass: 'text-2xl sm:text-4xl font-extrabold', maxCharsPerLine: 40 };
  } else if (titleLength < 60) {
    return { titleClass: 'text-xl sm:text-3xl font-extrabold', maxCharsPerLine: 55 };
  } else {
    return { titleClass: 'text-lg sm:text-2xl font-bold', maxCharsPerLine: 70 };
  }
}

import { SparkPresentation, PromptAnalysis, StoryboardItem } from '../../types/genspark';
import { ApiKeyRecord } from '../../types';
import { analyzePresentationPrompt } from './analyzer';
import { generatePresentationStoryboard } from './storyboarder';
import { generateSlideDeckContent } from './slideGenerator';
import { auditAndSelfCorrectPresentation } from './qcAgent';

export interface GenerationProgressCallback {
  (step: 'analyzing' | 'storyboarding' | 'content' | 'visuals' | 'qc' | 'done', progressPercent: number, label: string): void;
}

export interface PresentationPipelineOptions {
  prompt: string;
  defaultModel?: string;
  apiKeys?: ApiKeyRecord[];
  targetSlideCount?: number;
  onProgress?: GenerationProgressCallback;
}

/**
 * End-to-End Multi-Agent Presentation Pipeline:
 * Orchestrates the full GenSpark presentation creation workflow:
 * 1. Analyze prompt requirements & extract parameters
 * 2. Build structured narrative storyboard
 * 3. Generate detailed content & assign specialized layouts
 * 4. Compose visual design, assets, and typography
 * 5. Run automated Quality Control (QC) & self-correct defects
 * 6. Return fully typed SparkPresentation ready for preview & PPTX/PDF export
 */
export async function runFullPresentationPipeline(opts: PresentationPipelineOptions): Promise<SparkPresentation> {
  const { prompt, defaultModel = 'auto', apiKeys = [], targetSlideCount, onProgress } = opts;

  // Step 1: Prompt Analysis
  onProgress?.('analyzing', 15, 'Analyse stratégique du besoin, public cible et tonalité...');
  const analysis: PromptAnalysis = await analyzePresentationPrompt({
    prompt,
    defaultModel,
    apiKeys,
    targetSlideCount,
  });

  // Step 2: Storyboard Generation
  onProgress?.('storyboarding', 35, 'Conception du storyboard narratif et attribution des layouts...');
  const storyboard: StoryboardItem[] = await generatePresentationStoryboard({
    analysis,
    defaultModel,
    apiKeys,
  });

  // Step 3: Content Generation & Layout Assignment
  onProgress?.('content', 60, 'Génération du contenu rédactionnel, indicateurs et notes d’orateur...');
  const rawSlides = await generateSlideDeckContent({
    analysis,
    storyboard,
    defaultModel,
    apiKeys,
  });

  // Step 4: Visuals & Composition
  onProgress?.('visuals', 80, 'Composition visuelle, intégration des photographies et graphiques...');
  const preliminaryPresentation: SparkPresentation = {
    id: `deck-${Date.now()}`,
    title: analysis.topic,
    description: `Présentation de ${rawSlides.length} diapositives conçue pour : ${analysis.audience}`,
    author: 'GenSpark Multi-IA Engine',
    date: new Date().toISOString().split('T')[0],
    theme: analysis.visualStyle,
    aspectRatio: '16:9',
    slides: rawSlides,
    promptAnalysis: analysis,
    storyboard,
  };

  // Step 5: Quality Control & Self-Correction
  onProgress?.('qc', 95, 'Audit de contrôle qualité automatique (lisibilité, contrastes, cohérence)...');
  const { correctedPresentation } = auditAndSelfCorrectPresentation(preliminaryPresentation, storyboard);

  // Done
  onProgress?.('done', 100, 'Présentation finalisée avec succès et validée par l’agent QC.');

  return correctedPresentation;
}

import { PromptAnalysis, SlideTheme } from '../../types/genspark';
import { executeOrchestratedChat } from '../orchestratorEngine';
import { ApiKeyRecord } from '../../types';

export interface AnalyzerOptions {
  prompt: string;
  defaultModel?: string;
  apiKeys?: ApiKeyRecord[];
  targetSlideCount?: number;
}

/**
 * Intelligent Prompt Analyzer:
 * Analyzes the user's raw prompt and extracts all operational dimensions:
 * topic, audience, objective, tone, slide count, deck type, detail level, language, visual style, constraints.
 * Uses intelligent default fallbacks if information is implicit.
 */
export async function analyzePresentationPrompt(opts: AnalyzerOptions): Promise<PromptAnalysis> {
  const { prompt, defaultModel = 'auto', apiKeys = [], targetSlideCount } = opts;

  // 1. Fast heuristic extraction for baseline & fallback
  const lower = prompt.toLowerCase();

  // Extract explicit slide count if mentioned (e.g. "10 slides", "5 diapositives")
  const countMatch = lower.match(/(\d+)\s*(slides?|diapos?|diapositives?|pages?)/);
  const detectedCount = countMatch ? Math.min(Math.max(parseInt(countMatch[1], 10), 3), 15) : (targetSlideCount || 10);

  // Audience detection
  let defaultAudience = 'Comité de Direction (Codir / Comex)';
  if (lower.includes('investisseur') || lower.includes('vc') || lower.includes('levée')) {
    defaultAudience = 'Investisseurs & Fonds de Capital-Risque (VC)';
  } else if (lower.includes('technique') || lower.includes('dev') || lower.includes('architecte')) {
    defaultAudience = 'Équipe Technique & Architectes Informatiques';
  } else if (lower.includes('client') || lower.includes('prospect') || lower.includes('vente')) {
    defaultAudience = 'Clients Entreprises & Décideurs Achat (B2B)';
  } else if (lower.includes('formation') || lower.includes('équipe') || lower.includes('collaborateur')) {
    defaultAudience = 'Collaborateurs Internes & Managers Opérationnels';
  }

  // Visual style detection
  let defaultTheme: SlideTheme = 'obsidian';
  if (lower.includes('finance') || lower.includes('banque') || lower.includes('patrimoine') || lower.includes('wealth')) {
    defaultTheme = 'emerald';
  } else if (lower.includes('direction') || lower.includes('conseil') || lower.includes('board') || lower.includes('executive')) {
    defaultTheme = 'royal';
  } else if (lower.includes('cyber') || lower.includes('cloud') || lower.includes('saas') || lower.includes('tech')) {
    defaultTheme = 'cyber';
  } else if (lower.includes('lumière') || lower.includes('blanc') || lower.includes('light') || lower.includes('sobre')) {
    defaultTheme = 'quartz';
  } else if (lower.includes('marketing') || lower.includes('énergie') || lower.includes('créatif')) {
    defaultTheme = 'sunset';
  }

  // 2. Invoke AI Orchestration for Deep Semantic Requirement Analysis
  try {
    const systemInstruction = `Tu es le Directeur de Stratégie & Planification de Présentations Exécutives IA (inspiré de McKinsey, Apple Keynote et Genspark).
Analyse le prompt utilisateur pour en extraire la fiche de cadrage stratégique complète.
Renvoie UNIQUEMENT un objet JSON strictement conforme à la structure ci-dessous, sans texte avant ni après.

Structure JSON obligatoire :
{
  "topic": "Sujet clair et synthétique",
  "audience": "Public cible précis (ex: Comité de direction, Investisseurs VC, Clients grands comptes)",
  "objective": "Objectif stratégique (ex: Convaincre et valider un budget de transformation IA)",
  "tone": "Ton éditorial (ex: Exécutif, Chiffré, Stratégique, Pédagogique)",
  "slideCount": ${detectedCount},
  "deckType": "Type de présentation (ex: Boardroom Strategic Briefing, Pitch Deck, Tech Architecture, GTM Launch)",
  "detailLevel": "Synthétique" | "Équilibré" | "Approfondi",
  "language": "Français" | "Anglais",
  "visualStyle": "obsidian" | "emerald" | "cyber" | "sunset" | "quartz" | "royal",
  "constraints": ["Contrainte 1", "Contrainte 2"]
}`;

    const res = await executeOrchestratedChat({
      systemInstruction,
      messages: [
        {
          id: `req-analysis-${Date.now()}`,
          role: 'user',
          content: `Analyse ce besoin de présentation :\n"${prompt}"\nNombre de slides cible souhaité : ${detectedCount}`,
          timestamp: new Date().toISOString(),
        },
      ],
      selectedModel: defaultModel,
      apiKeys,
    });

    const raw = res.text || '';
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
      const parsed = JSON.parse(match[0]);
      return {
        topic: parsed.topic || prompt,
        audience: parsed.audience || defaultAudience,
        objective: parsed.objective || 'Convaincre et orienter la prise de décision stratégique',
        tone: parsed.tone || 'Exécutif, Percutant et Factuel',
        slideCount: Math.min(Math.max(parsed.slideCount || detectedCount, 3), 15),
        deckType: parsed.deckType || 'Présentation Stratégique Exécutive',
        detailLevel: (['Synthétique', 'Équilibré', 'Approfondi'].includes(parsed.detailLevel) ? parsed.detailLevel : 'Équilibré') as any,
        language: parsed.language || 'Français',
        visualStyle: (['obsidian', 'emerald', 'cyber', 'sunset', 'quartz', 'royal'].includes(parsed.visualStyle) ? parsed.visualStyle : defaultTheme) as SlideTheme,
        constraints: Array.isArray(parsed.constraints) ? parsed.constraints : ['Chiffrer les impacts', 'Progression narrative claire'],
      };
    }
  } catch (err) {
    console.warn('[Analyzer] LLM analysis fallback to heuristic:', err);
  }

  // Heuristic Fallback
  return {
    topic: prompt.slice(0, 100),
    audience: defaultAudience,
    objective: 'Éclairer les décideurs et accélérer la mise en œuvre',
    tone: 'Exécutif & Stratégique',
    slideCount: detectedCount,
    deckType: 'Pitch Stratégique Exécutif',
    detailLevel: 'Équilibré',
    language: 'Français',
    visualStyle: defaultTheme,
    constraints: ['Mettre en valeur les métriques et KPIs', 'Rythmer la progression avec des visuels adaptés'],
  };
}

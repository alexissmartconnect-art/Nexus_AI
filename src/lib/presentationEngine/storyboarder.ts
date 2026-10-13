import { PromptAnalysis, StoryboardItem, SlideLayout } from '../../types/genspark';
import { executeOrchestratedChat } from '../orchestratorEngine';
import { ApiKeyRecord } from '../../types';

export interface StoryboarderOptions {
  analysis: PromptAnalysis;
  defaultModel?: string;
  apiKeys?: ApiKeyRecord[];
}

/**
 * Intelligent Storyboard Generator:
 * Creates a rigorous narrative progression where each slide has a unique function,
 * avoiding repetitive formats and selecting the most appropriate layout among the 18 specialized layouts.
 */
export async function generatePresentationStoryboard(opts: StoryboarderOptions): Promise<StoryboardItem[]> {
  const { analysis, defaultModel = 'auto', apiKeys = [] } = opts;

  // 1. Define typical narrative arcs for fallback
  const count = analysis.slideCount;

  // AI Storyboard Generation
  try {
    const systemInstruction = `Tu es le Directeur de Création et Storyteller Exécutif de GenSpark AI.
Ta mission est de concevoir le storyboard (plan narratif) d'une présentation de ${count} diapositives.
Chaque diapositive doit avoir un rôle narratif unique, une fonction précise et un layout visuel spécifique parmi les 18 layouts autorisés.

Liste des layouts autorisés :
- "cover" (Page de garde prestigieuse avec titre, sous-titre et date)
- "title_content" (Titre percutant + points clés d'introduction ou de cadrage)
- "two_columns" (Double perspective, analyse comparative ou forces en présence)
- "three_columns" (3 piliers stratégiques, leviers ou solutions)
- "timeline" (Jalons temporels chronologiques)
- "roadmap" (Feuille de route trimestrielle / annuelle par phases)
- "kpi_dashboard" (Tableau de bord de 3 à 4 métriques financières ou opérationnelles)
- "big_number" (Un méga-chiffre électrochoc au centre avec contexte d'impact)
- "comparison" (Avant vs Après ou Status Quo vs Nouvelle Stratégie)
- "process" (Processus séquentiel pas-à-pas en 3 ou 4 étapes clés)
- "architecture" (Schéma d'architecture technique, organisationnelle ou flux de données)
- "quote" (Témoignage d'analyste, citation client ou directive d'autorité)
- "image_text" (Scène visuelle immersive à fort impact émotionnel ou technologique)
- "data_viz" (Graphique de répartition, diagramme de flux ou progression de rentabilité)
- "table" (Tableau de synthèse décisionnelle ou matrice de choix)
- "conclusion" (Synthèse exécutive, recommandation finale et appel à l'action)

Règles impératives :
1. La slide 1 DOIT être "cover".
2. La dernière slide (slide ${count}) DOIT être "conclusion".
3. VARIE les layouts ! Interdit d'avoir 2 fois de suite le même layout.
4. Assure une progression dramatique et logique : Cadrage -> Diagnostic / Problème -> Métriques / Électrochoc -> Solutions & Piliers -> Déploiement -> Décision.

Renvoie UNIQUEMENT un tableau JSON d'objets StoryboardItem :
[
  {
    "slideNumber": 1,
    "function": "Couverture & Vision",
    "suggestedLayout": "cover",
    "goal": "Capter l'attention immédiate du comité avec un titre prestigieux",
    "keyMessage": "Message clé de la diapositive"
  },
  ...
]`;

    const res = await executeOrchestratedChat({
      systemInstruction,
      messages: [
        {
          id: `storyboard-req-${Date.now()}`,
          role: 'user',
          content: `Construis le storyboard de ${count} slides pour ce projet :\nSujet : ${analysis.topic}\nAudience : ${analysis.audience}\nObjectif : ${analysis.objective}\nTon : ${analysis.tone}\nType : ${analysis.deckType}`,
          timestamp: new Date().toISOString(),
        },
      ],
      selectedModel: defaultModel,
      apiKeys,
    });

    const raw = res.text || '';
    const match = raw.match(/\[[\s\S]*\]/);
    if (match) {
      const parsed: any[] = JSON.parse(match[0]);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.slice(0, count).map((item, idx) => ({
          slideNumber: idx + 1,
          function: item.function || `Étape ${idx + 1}`,
          suggestedLayout: validateLayout(item.suggestedLayout, idx, count),
          goal: item.goal || 'Transmettre une information claire et décisionnelle',
          keyMessage: item.keyMessage || analysis.topic,
        }));
      }
    }
  } catch (err) {
    console.warn('[Storyboarder] AI storyboard fallback to template:', err);
  }

  // Fallback Storyboard Arc based on standard executive framework
  return createFallbackStoryboard(analysis);
}

function validateLayout(layout: any, index: number, total: number): SlideLayout {
  if (index === 0) return 'cover';
  if (index === total - 1) return 'conclusion';
  const allowed: SlideLayout[] = [
    'cover', 'title_content', 'two_columns', 'three_columns', 'timeline', 'roadmap',
    'kpi_dashboard', 'big_number', 'comparison', 'process', 'architecture', 'quote',
    'image_text', 'full_image', 'data_viz', 'table', 'conclusion', 'metrics', 'features_3', 'problem_solution',
  ];
  return allowed.includes(layout) ? layout : (index % 2 === 0 ? 'three_columns' : 'two_columns');
}

function createFallbackStoryboard(analysis: PromptAnalysis): StoryboardItem[] {
  const count = analysis.slideCount;
  const standardSequence: { fn: string; layout: SlideLayout; goal: string }[] = [
    { fn: 'Couverture & Vision', layout: 'cover', goal: 'Positionner le titre et la promesse de valeur' },
    { fn: 'Contexte & Mutation du Marché', layout: 'title_content', goal: 'Poser les forces macroéconomiques et technologiques' },
    { fn: 'Problématique & Risques du Statu Quo', layout: 'comparison', goal: 'Démontrer l’urgence d’agir face aux inefficiences actuelles' },
    { fn: 'Chiffres Clés & Données d’Impact', layout: 'big_number', goal: 'Créer un électrochoc avec un indicateur incontournable' },
    { fn: 'Tableau de Bord & Indicateurs', layout: 'kpi_dashboard', goal: 'Présenter la cartographie chiffrée des opportunités' },
    { fn: 'Piliers de la Stratégie', layout: 'three_columns', goal: 'Déployer les 3 axes d’intervention majeurs' },
    { fn: 'Architecture Opérationnelle & Flux', layout: 'architecture', goal: 'Montrer la robustesse de l’écosystème mis en place' },
    { fn: 'Processus de Déploiement', layout: 'process', goal: 'Détailler les 4 étapes d’exécution pragmatique' },
    { fn: 'Feuille de Route & Jalons', layout: 'roadmap', goal: 'Donner de la visibilité sur les phases trimestrielles' },
    { fn: 'Synthèse & Recommandations du Comex', layout: 'conclusion', goal: 'Formaliser les arbitrages requis et le passage à l’action' },
  ];

  // Adjust sequence to target slide count
  const result: StoryboardItem[] = [];
  for (let i = 0; i < count; i++) {
    if (i === 0) {
      result.push({
        slideNumber: 1,
        function: standardSequence[0].fn,
        suggestedLayout: 'cover',
        goal: standardSequence[0].goal,
        keyMessage: analysis.topic,
      });
    } else if (i === count - 1) {
      result.push({
        slideNumber: count,
        function: standardSequence[standardSequence.length - 1].fn,
        suggestedLayout: 'conclusion',
        goal: standardSequence[standardSequence.length - 1].goal,
        keyMessage: 'Validation des prochaines étapes et mobilisation des ressources',
      });
    } else {
      // Pick distributed step from standard sequence
      const stepIdx = Math.min(Math.floor((i / (count - 1)) * (standardSequence.length - 2)) + 1, standardSequence.length - 2);
      const step = standardSequence[stepIdx];
      result.push({
        slideNumber: i + 1,
        function: step.fn,
        suggestedLayout: step.layout,
        goal: step.goal,
        keyMessage: `Approfondissement stratégique : ${step.fn}`,
      });
    }
  }

  return result;
}

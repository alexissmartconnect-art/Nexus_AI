import { PromptAnalysis, StoryboardItem, SparkSlide, SlideLayout } from '../../types/genspark';
import { executeOrchestratedChat } from '../orchestratorEngine';
import { ApiKeyRecord } from '../../types';
import { getContextualImageUrl, generateDefaultChart, generateDefaultProcess, generateDefaultBigNumber } from './visualEngine';

export interface SlideGeneratorOptions {
  analysis: PromptAnalysis;
  storyboard: StoryboardItem[];
  defaultModel?: string;
  apiKeys?: ApiKeyRecord[];
}

/**
 * Intelligent Slide Content Generator:
 * Generates the complete, deeply contextual JSON for each slide according to its specific layout.
 * Enriches each slide with real figures, metrics, structured points, and speaker notes.
 */
export async function generateSlideDeckContent(opts: SlideGeneratorOptions): Promise<SparkSlide[]> {
  const { analysis, storyboard, defaultModel = 'auto', apiKeys = [] } = opts;

  try {
    const systemInstruction = `Tu es le Rédacteur Stratégique et Architecte de Contenu IA de GenSpark.
À partir du cadrage stratégique et du storyboard narratif fourni, tu dois générer le contenu détaillé et percutant de chaque diapositive.

Directives de rédaction de niveau Comité de Direction / McKinsey :
1. Titres : Courts (4 à 8 mots), percutants, orientés vers l'action ou le bénéfice.
2. Sous-titres : Une phrase claire posant l'enjeu direct.
3. Données & Métriques : Privilégie des chiffres concrets (+85%, 3.4x, 1.2M€, 99.9%, -40% de délai).
4. Puces : Pas de pavés de texte ! Des formulations synthétiques avec mot-clé en début de puce.
5. Speaker Notes : Ce que l'orateur doit dire pour captiver le comité (3 à 4 phrases).
6. Respecte scrupuleusement le layout assigné par le storyboard à chaque slide !

Pour chaque layout spécifique, fournis les champs requis :
- "cover" : badge, title, subtitle, date, author
- "big_number" : bigNumber { "value": "...", "label": "...", "description": "..." }
- "kpi_dashboard" : metrics [ { "value": "...", "label": "...", "subtext": "..." } ] (3 ou 4 métriques)
- "three_columns" : items [ { "title": "...", "description": "...", "badge": "..." } ] (3 items)
- "two_columns" : twoColumns { "leftTitle": "...", "leftPoints": [...], "rightTitle": "...", "rightPoints": [...] }
- "comparison" : comparison { "beforeTitle": "...", "beforePoints": [...], "afterTitle": "...", "afterPoints": [...] }
- "process" : processSteps [ { "step": 1, "title": "...", "description": "...", "metric": "..." } ]
- "quote" : quote { "text": "...", "author": "...", "role": "..." }
- "data_viz" : chartData { "type": "bar", "title": "...", "data": [ { "label": "...", "value": 75, "unit": "%" } ] }
- "roadmap" : timeline [ { "phase": "Q1 2026", "title": "...", "date": "T1", "points": [...] } ]
- "table" : tableData { "headers": ["Critère", "Option A", "Option Cible"], "rows": [ [...] ] }
- "conclusion" : bullets, cta { "title": "...", "buttonText": "...", "subtext": "..." }

Renvoie UNIQUEMENT un tableau JSON valide de SparkSlide :
[
  {
    "id": "slide-1",
    "layout": "cover",
    "badge": "Vision Stratégique",
    "title": "Titre Percutant",
    "subtitle": "Sous-titre explicatif",
    "speakerNotes": "Introduction...",
    "bullets": [...]
  }
]`;

    const res = await executeOrchestratedChat({
      systemInstruction,
      messages: [
        {
          id: `gen-slides-${Date.now()}`,
          role: 'user',
          content: `Génère le contenu complet des ${storyboard.length} slides pour ce projet :
Sujet : ${analysis.topic}
Audience : ${analysis.audience}
Objectif : ${analysis.objective}
Ton : ${analysis.tone}
Langue : ${analysis.language}

Storyboard prévu :
${JSON.stringify(storyboard, null, 2)}`,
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
        return parsed.map((item, idx) => {
          const sbItem = storyboard[idx] || { suggestedLayout: 'title_content' as SlideLayout, function: 'Étape' };
          const layout = (item.layout || sbItem.suggestedLayout) as SlideLayout;

          const slide: SparkSlide = {
            id: item.id || `slide-${idx + 1}`,
            layout,
            badge: item.badge || sbItem.function || 'Stratégie',
            title: item.title || `Diapositive ${idx + 1}`,
            subtitle: item.subtitle || '',
            speakerNotes: item.speakerNotes || 'Présentez cette diapositive en mettant en avant les bénéfices opérationnels.',
            bullets: Array.isArray(item.bullets) ? item.bullets : undefined,
            metrics: Array.isArray(item.metrics) ? item.metrics : undefined,
            items: Array.isArray(item.items) ? item.items : undefined,
            comparison: item.comparison || undefined,
            bigNumber: item.bigNumber || (layout === 'big_number' ? generateDefaultBigNumber(analysis.topic) : undefined),
            chartData: item.chartData || (layout === 'data_viz' ? generateDefaultChart(analysis.topic) : undefined),
            processSteps: item.processSteps || (layout === 'process' ? generateDefaultProcess(analysis.topic) : undefined),
            tableData: item.tableData || undefined,
            twoColumns: item.twoColumns || undefined,
            quote: item.quote || undefined,
            cta: item.cta || undefined,
            timeline: item.timeline || undefined,
            visual: {
              imageUrl: getContextualImageUrl(analysis.topic, idx),
              alt: item.title,
              position: 'right',
            },
          };

          return slide;
        });
      }
    }
  } catch (err) {
    console.warn('[SlideGenerator] AI generation fallback to deterministic synthesis:', err);
  }

  // Fallback slide generation
  return generateDeterministicSlides(analysis, storyboard);
}

function generateDeterministicSlides(analysis: PromptAnalysis, storyboard: StoryboardItem[]): SparkSlide[] {
  return storyboard.map((sb, idx) => {
    const layout = sb.suggestedLayout;
    const isFirst = idx === 0;
    const isLast = idx === storyboard.length - 1;

    const baseSlide: SparkSlide = {
      id: `slide-${idx + 1}`,
      layout,
      badge: sb.function,
      title: isFirst ? analysis.topic : `${sb.function} : Orientations Clés`,
      subtitle: isFirst ? `Synthèse exécutive préparée pour le ${analysis.audience}` : sb.goal,
      speakerNotes: `Cette diapositive aborde ${sb.function.toLowerCase()} avec pour objectif d'orienter les décisions du ${analysis.audience}.`,
      visual: {
        imageUrl: getContextualImageUrl(analysis.topic, idx),
        alt: sb.function,
        position: 'right',
      },
    };

    if (layout === 'cover') {
      baseSlide.bullets = [
        `Préparé pour : ${analysis.audience}`,
        `Objectif : ${analysis.objective}`,
        `Date : ${new Date().toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}`,
      ];
    } else if (layout === 'big_number') {
      baseSlide.bigNumber = generateDefaultBigNumber(analysis.topic);
    } else if (layout === 'kpi_dashboard' || layout === 'metrics') {
      baseSlide.metrics = [
        { value: '+85%', label: 'Gain de Productivité', subtext: 'Automatisation des flux récurrents' },
        { value: '3.4x', label: 'Vitesse d’Exécution', subtext: 'Réduction du Time-to-Market' },
        { value: '-40%', label: 'Coût Opérationnel', subtext: 'Optimisation des charges récurrentes' },
      ];
    } else if (layout === 'three_columns' || layout === 'features_3') {
      baseSlide.items = [
        { title: 'Axe 1 : Modernisation', description: 'Renouvellement des outils et adoption des architectures agiles.', badge: 'Priorité' },
        { title: 'Axe 2 : Gouvernance', description: 'Contrôle des flux, sécurité des données et conformité réglementaire.', badge: 'Sécurité' },
        { title: 'Axe 3 : Performance', description: 'Suivi continu des indicateurs de rentabilité et d’impact.', badge: 'Valeur' },
      ];
    } else if (layout === 'comparison' || layout === 'problem_solution') {
      baseSlide.comparison = {
        beforeTitle: 'Approche Traditionnelle (Statu Quo)',
        beforePoints: ['Outils fragmentés sans interopérabilité', 'Temps passé sur tâches répétitives', 'Manque de visibilité consolidée'],
        afterTitle: 'Nouvelle Organisation Cible',
        afterPoints: ['Plateforme unifiée et gouvernance centralisée', 'Concentration sur les tâches à haute valeur', 'Reporting prédictif en temps réel'],
      };
    } else if (layout === 'process') {
      baseSlide.processSteps = generateDefaultProcess(analysis.topic);
    } else if (layout === 'data_viz') {
      baseSlide.chartData = generateDefaultChart(analysis.topic);
    } else if (layout === 'two_columns') {
      baseSlide.twoColumns = {
        leftTitle: 'Enjeux Métiers & Marché',
        leftPoints: ['Évolution rapide des exigences clients', 'Pression concurrentielle accrue'],
        rightTitle: 'Réponses Stratégiques',
        rightPoints: ['Intégration d’outils d’aide à la décision', 'Optimisation continue de la chaîne de valeur'],
      };
    } else if (layout === 'quote') {
      baseSlide.quote = {
        text: 'L’enjeu n’est plus d’expérimenter de manière isolée, mais d’orchestrer une transformation globale au cœur des processus décisionnels.',
        author: 'Direction de la Stratégie & Innovation',
        role: 'Rapport Exécutif 2026',
      };
    } else if (layout === 'conclusion') {
      baseSlide.bullets = [
        'Validation des orientations stratégiques et du budget prévisionnel',
        'Lancement de la phase pilote sur un périmètre maîtrisé',
        'Mise en place d’un comité de pilotage mensuel',
      ];
      baseSlide.cta = {
        title: 'Passage à l’Action',
        buttonText: 'Valider les Prochaines Étapes',
        subtext: 'Prochaine session de revue : J+30',
      };
    } else {
      baseSlide.bullets = [
        'Identification des points de levier à fort impact',
        'Optimisation des ressources et réduction des frictions opérationnelles',
        'Gouvernance rigoureuse et sécurisation des déploiements',
      ];
    }

    return baseSlide;
  });
}

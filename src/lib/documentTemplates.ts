import { ApiKeyRecord } from '../types';
import { imageRequestExtras } from './studioFree';
import { executeOrchestratedChat } from './orchestratorEngine';

export type TemplateType =
  | 'report'
  | 'case-study'
  | 'guide'
  | 'whitepaper'
  | 'proposal'
  | 'newsletter';

export interface TemplateSection {
  title: string;
  instruction: string;
  examples?: string[];
}

export interface DocumentTemplate {
  id: TemplateType;
  name: string;
  description: string;
  iconEmoji: string;
  sections: TemplateSection[];
  imagePromptPattern: (topic: string, sectionTitle: string) => string;
  pdfStyle?: {
    primaryColorHex: string;
    accentColorHex: string;
  };
}

export const DOCUMENT_TEMPLATES: Record<TemplateType, DocumentTemplate> = {
  report: {
    id: 'report',
    name: 'Rapport Stratégique & Analytique',
    description: 'Document exécutif complet avec contexte, données, métriques chiffrées et recommandations.',
    iconEmoji: '📊',
    sections: [
      { title: 'Résumé Exécutif', instruction: 'Génère un résumé clair de 2 paragraphes avec les points clés et les objectifs.' },
      { title: 'Contexte & Enjeux', instruction: 'Explique le contexte du marché, les défis actuels et les chiffres clés.' },
      { title: 'Analyse Méthodologique & Données', instruction: 'Présente la méthodologie, les données recueillies et les faits marquants sous forme chiffrée.' },
      { title: 'Résultats & Impact', instruction: 'Détaille les résultats obtenus avec métriques chiffrées et enseignements majeurs.' },
      { title: 'Recommandations & Plan d’Action', instruction: 'Formule 4 à 5 recommandations stratégiques concrètes et prioritaires.' },
    ],
    imagePromptPattern: (topic, sectionTitle) =>
      `high quality executive data report visual about ${topic} section ${sectionTitle}, professional 3D infographic, clean dark dashboard aesthetics, highly detailed`,
    pdfStyle: {
      primaryColorHex: '#3B82F6',
      accentColorHex: '#6366F1',
    },
  },

  'case-study': {
    id: 'case-study',
    name: 'Étude de Cas (Success Story)',
    description: 'Format idéal pour présenter une problématique client, la solution déployée et le ROI.',
    iconEmoji: '🎯',
    sections: [
      { title: 'Le Profil Client & Challenge Initial', instruction: 'Décris le client, son secteur d’activité et le problème majeur à résoudre.' },
      { title: 'La Solution Déployée', instruction: 'Explique la stratégie et la technologie mise en œuvre pas à pas.' },
      { title: 'Résultats Chiffrés & ROI', instruction: 'Présente les gains de productivité, la réduction des coûts et l’impact avec métriques précises.' },
      { title: 'Facteurs Clés de Succès & Témoignage', instruction: 'Synthétise ce qui a fait le succès du projet et fournit une citation représentative.' },
    ],
    imagePromptPattern: (topic, sectionTitle) =>
      `modern business case study banner for ${topic} illustrating ${sectionTitle}, executive photography, sleek lighting, clean high contrast`,
  },

  guide: {
    id: 'guide',
    name: 'Guide Complet Pas à Pas',
    description: 'Guide pratique et pédagogique découpé en étapes claires et conseils d’experts.',
    iconEmoji: '📘',
    sections: [
      { title: 'Introduction & Objectifs', instruction: 'Présente ce que le lecteur va apprendre et les prérequis nécessaires.' },
      { title: 'Étape 1 : Fondations & Configuration', instruction: 'Détaille la première étape essentielle avec instructions concrètes.' },
      { title: 'Étape 2 : Implémentation Pratique', instruction: 'Détaille la mise en œuvre pratique avec exemples et bonnes pratiques.' },
      { title: 'Étape 3 : Optimisation & Bonnes Pratiques', instruction: 'Donne les astuces d’experts pour optimiser les résultats et éviter les pièges.' },
      { title: 'Conseils Pro & Ressources', instruction: 'Liste les outils recommandés et une checklist récapitulative.' },
    ],
    imagePromptPattern: (topic, sectionTitle) =>
      `clean step by step tutorial visual for ${topic} section ${sectionTitle}, modern tech diagram, dark mode UI illustration`,
  },

  whitepaper: {
    id: 'whitepaper',
    name: 'Livre Blanc / Whitepaper',
    description: 'Analyse approfondie de tendance industrielle, prospective et leadership d’opinion.',
    iconEmoji: '📜',
    sections: [
      { title: 'Introduction & État de l’Art', instruction: 'Dresse l’état des lieux de l’industrie et la vision globale.' },
      { title: 'Les Transformations Technologiques', instruction: 'Analyse les ruptures technologiques et les tendances de fond.' },
      { title: 'Analyse d’Impact Stratégique', instruction: 'Détaille l’impact opérationnel, économique et organisationnel.' },
      { title: 'Perspectives & Feuille de Route', instruction: 'Offre une vision prospective à 3-5 ans avec roadmap de transformation.' },
    ],
    imagePromptPattern: (topic, sectionTitle) =>
      `futuristic whitepaper illustration about ${topic} - ${sectionTitle}, abstract technology network background, violet cyber theme`,
  },

  proposal: {
    id: 'proposal',
    name: 'Proposition Commerciale & Offre',
    description: 'Proposition de valeur structurée pour appel d’offres ou devis stratégique.',
    iconEmoji: '💼',
    sections: [
      { title: 'Compréhension du Besoin', instruction: 'Montre une compréhension intime des attentes du prospect.' },
      { title: 'Notre Offre & Livrables', instruction: 'Présente les modules d’intervention, la méthodologie et les livrables.' },
      { title: 'Planning & Jalons du Projet', instruction: 'Détaille le calendrier prévisionnel par phases avec jalons.' },
      { title: 'Investissement & Prochaines Étapes', instruction: 'Présente le cadrage budgétaire et les étapes pour valider le projet.' },
    ],
    imagePromptPattern: (topic, sectionTitle) =>
      `commercial project proposal visual for ${topic} showcasing ${sectionTitle}, corporate executive aesthetic, sleek, professional`,
  },

  newsletter: {
    id: 'newsletter',
    name: 'Newsletter & Briefing Exécutif',
    description: 'Format condensé impactant avec actualités, analyse express et liens d’action.',
    iconEmoji: '📬',
    sections: [
      { title: 'Le Fait Marquant de la Semaine', instruction: 'Analyse le sujet principal en 3 paragraphes dynamiques.' },
      { title: '3 Chiffres à Retenir', instruction: 'Présente 3 données ou statistiques majeures avec décryptage.' },
      { title: 'Outils & Tendances à Suivre', instruction: 'Recommande 3 outils ou nouveautés stratégiques.' },
      { title: 'Conclusion & Question à la Communauté', instruction: 'Termine avec un appel à l’action ou une question ouverte engagée.' },
    ],
    imagePromptPattern: (topic, sectionTitle) =>
      `executive newsletter header image for ${topic} topic ${sectionTitle}, vibrant digital art, clean layout`,
  },
};

/**
 * Generates a full GenSpark-style document using a selected template and AI model orchestration.
 */
export async function generateDocumentFromTemplate(
  templateType: TemplateType,
  topic: string,
  apiKeys: ApiKeyRecord[],
  selectedModel: string = 'agnes/agnes-2.5-flash',
  includeImages: boolean = true
): Promise<{ markdown: string; title: string; template: DocumentTemplate; imagesGenerated?: { section: string; url: string; prompt: string }[] }> {
  const template = DOCUMENT_TEMPLATES[templateType] || DOCUMENT_TEMPLATES.report;
  const now = new Date().toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  let fullMarkdown = `# ${topic}\n\n`;
  fullMarkdown += `*Rapport exécutif généré via le Studio créatif — ${template.name} | ${now}*\n\n---\n\n`;

  // Generate sections sequentially / in parallel with Agnes 2.5 Flash
  const sectionResults = await Promise.all(
    template.sections.map(async (sec) => {
      const prompt = `Tu es un expert en rédaction exécutive propulsé par Agnes AI (contexte 512k tokens). Rédige la section "${sec.title}" pour un document de type "${template.name}" sur le sujet suivant : "${topic}".
Instruction spécifique : ${sec.instruction}.
Rédige en français avec un ton professionnel, structuré, chiffré si pertinent, avec sous-titres ou puces. Ne répète pas le titre de la section dans la réponse.`;

      const aiRes = await executeOrchestratedChat({
        messages: [{ id: '1', role: 'user', content: prompt, timestamp: new Date().toISOString() }],
        selectedModel: selectedModel || 'agnes/agnes-2.5-flash',
        apiKeys,
        systemInstruction: 'Tu es un analyste exécutif senior. Ton de publication de référence (Gartner, Harvard Business Review). Style direct et impactant.',
      });

      return {
        title: sec.title,
        content: aiRes.text || 'Contenu indisponible.',
      };
    })
  );

  const imagesGenerated: { section: string; url: string; prompt: string }[] = [];

  // Combine sections and generate genuine Agnes AI images if requested
  for (const sec of sectionResults) {
    fullMarkdown += `## ${sec.title}\n\n${sec.content}\n\n`;

    if (includeImages) {
      const imgPrompt = template.imagePromptPattern(topic, sec.title);
      try {
        const agnesApiKey = apiKeys.find(
          (key) => (key.provider === 'agnes' || key.service.toLowerCase().includes('agnes')) && key.key?.trim(),
        )?.key?.trim();
        const imgRes = await fetch('/api/media/generate-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: imgPrompt,
            engine: 'agnes',
            model: 'agnes-image-2.0-flash',
            aspectRatio: '16:9',
            customApiKey: agnesApiKey,
                ...imageRequestExtras(),
          }),
        });

        if (imgRes.ok) {
          const imgData = await imgRes.json();
          if (imgData.ok && (imgData.imageUrl || imgData.proxyUrl)) {
            const finalUrl = imgData.proxyUrl || imgData.imageUrl;
            imagesGenerated.push({ section: sec.title, url: finalUrl, prompt: imgPrompt });
            fullMarkdown += `![Visualisation : ${sec.title}](${finalUrl})\n*Illustration générée par IA (${imgData.label || imgData.model || 'modèle gratuit'})*\n\n`;
          }
        }
      } catch {
        // En cas de non-disponibilité réseau, ne pas injecter d'image fake
      }
    }
    fullMarkdown += `---\n\n`;
  }

  return {
    markdown: fullMarkdown,
    title: topic,
    template,
    imagesGenerated,
  };
}

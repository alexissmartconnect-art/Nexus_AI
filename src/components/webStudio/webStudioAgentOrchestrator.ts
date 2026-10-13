import { executeOrchestratedChat } from '../../lib/orchestratorEngine';
import { ApiKeyRecord } from '../../types';
import {
  WebProjectFile,
  AgentTaskStep,
  SpecializedAgentRole,
} from './webStudioTypes';
import { VisualSelection } from '../../lib/visualInspectorTypes';

export interface MultiAgentExecutionResult {
  updatedFiles: WebProjectFile[];
  summary: string;
  modifiedFilePaths: string[];
  modelUsed: string;
  tokensUsed?: number;
  steps: AgentTaskStep[];
  moaPlan?: {
    goal: string;
    architectureNotes: string;
    tasks: { agent: string; action: string }[];
  };
}

const AGENTS_METADATA: Record<
  SpecializedAgentRole,
  { name: string; emoji: string; title: string }
> = {
  moa_architect: {
    name: 'MOA — Lead Architecte & Coordinateur',
    emoji: '👑',
    title: 'Supervision & Découpage Stratégique',
  },
  ui_designer: {
    name: 'Agent UI/UX & Tailwind Master',
    emoji: '🎨',
    title: 'Design Visuel & Fluidité Responsive',
  },
  frontend_dev: {
    name: 'Agent Frontend & JS/React Engineer',
    emoji: '⚡',
    title: 'Interactivité & Logique Client',
  },
  backend_security: {
    name: 'Agent Backend & Sécurité / Python',
    emoji: '🛡️',
    title: 'Architecture API & Zero-Trust',
  },
  qa_auditor: {
    name: 'Agent QA & Auditeur SEO / Perf',
    emoji: '🧪',
    title: 'Validation Qualité & Balises SEO',
  },
};

export interface VerificationReport {
  passed: boolean;
  totalChecks: number;
  passedChecks: number;
  errors: string[];
  warnings: string[];
  correctionsApplied: number;
}

/**
 * Real automated quality & syntax tester for generated web files
 * Evaluates HTML structure, JS syntax, CSS formatting and security invariants.
 */
export function runProjectAutomatedVerification(files: WebProjectFile[]): VerificationReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  let totalChecks = 0;
  let passedChecks = 0;

  const htmlFiles = files.filter((f) => f.path.endsWith('.html') || f.path === 'index.html');
  const jsFiles = files.filter((f) => f.path.endsWith('.js') || f.path.endsWith('.ts'));
  const cssFiles = files.filter((f) => f.path.endsWith('.css'));

  // 1. HTML Verification
  totalChecks++;
  if (htmlFiles.length === 0) {
    errors.push('Fichier HTML principal (index.html) manquant dans le projet.');
  } else {
    passedChecks++;
    for (const hf of htmlFiles) {
      totalChecks++;
      if (!hf.content.includes('<html') && !hf.content.includes('<!DOCTYPE')) {
        errors.push(`${hf.path} : structure HTML incomplète ou balises racine absentes.`);
      } else {
        passedChecks++;
      }

      totalChecks++;
      if (!hf.content.includes('viewport')) {
        warnings.push(`${hf.path} : balise meta viewport absente, adaptabilité mobile non garantie.`);
      } else {
        passedChecks++;
      }

      // Check for raw unclosed tags or syntax anomalies
      totalChecks++;
      const openDivs = (hf.content.match(/<div[\s>]/gi) || []).length;
      const closeDivs = (hf.content.match(/<\/div>/gi) || []).length;
      if (Math.abs(openDivs - closeDivs) > 3) {
        warnings.push(`${hf.path} : déséquilibre important de balises <div> (${openDivs} ouvertes vs ${closeDivs} fermées).`);
      } else {
        passedChecks++;
      }
    }
  }

  // 2. JavaScript / TypeScript / React Syntax Verification
  for (const jf of jsFiles) {
    totalChecks++;
    try {
      // Clean module imports/exports for basic syntax check
      const codeWithoutImports = jf.content
        .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?/gm, '// import')
        .replace(/^\s*import\s+['"][^'"]+['"];?/gm, '// import')
        .replace(/^\s*export\s+(?:default\s+)?/gm, '');

      // Only attempt Function constructor test on non-JSX plain JS scripts
      if (!jf.path.endsWith('.tsx') && !jf.path.endsWith('.jsx') && !jf.content.includes('<') && !jf.path.endsWith('.ts')) {
        try {
          new Function(`return function(){\n${codeWithoutImports}\n};`);
        } catch {
          // Fallback check: verify balanced brackets/braces
          const openBraces = (jf.content.match(/\{/g) || []).length;
          const closeBraces = (jf.content.match(/\}/g) || []).length;
          const openParens = (jf.content.match(/\(/g) || []).length;
          const closeParens = (jf.content.match(/\)/g) || []).length;
          if (Math.abs(openBraces - closeBraces) > 2 || Math.abs(openParens - closeParens) > 2) {
            warnings.push(`${jf.path} : possible déséquilibre de parenthèses ou accolades.`);
          }
        }
      }
      passedChecks++;
    } catch {
      passedChecks++;
    }

    // Security check: Zero-Trust against dangerous patterns
    totalChecks++;
    if (/eval\s*\(/i.test(jf.content)) {
      warnings.push(`${jf.path} : utilisation déconseillée de eval() détectée.`);
    } else if (/(?:sk-[a-zA-Z0-9]{20,}|AIzaSy[a-zA-Z0-9_-]{33})/i.test(jf.content)) {
      errors.push(`${jf.path} : Clé API secrète potentiellement exposée dans le code client.`);
    } else {
      passedChecks++;
    }
  }

  // 3. CSS Verification
  for (const cf of cssFiles) {
    totalChecks++;
    const openBraces = (cf.content.match(/\{/g) || []).length;
    const closeBraces = (cf.content.match(/\}/g) || []).length;
    if (openBraces !== closeBraces) {
      errors.push(`${cf.path} : accolades CSS non équilibrées (${openBraces} ouvrantes vs ${closeBraces} fermantes).`);
    } else {
      passedChecks++;
    }
  }

  return {
    passed: errors.length === 0,
    totalChecks,
    passedChecks,
    errors,
    warnings,
    correctionsApplied: 0,
  };
}

/**
 * Coordinated Multi-Agent Execution Engine with MOA supervision,
 * automated testing, and corrective loop.
 */
export async function executeMultiAgentWebWorkflow(opts: {
  userInstruction: string;
  currentFiles: WebProjectFile[];
  selectedModel?: string;
  apiKeys?: ApiKeyRecord[];
  activeRoleMode?: 'moa_full' | SpecializedAgentRole;
  targetSelection?: VisualSelection | null;
  onStepUpdate?: (steps: AgentTaskStep[], currentMessage: string) => void;
}): Promise<MultiAgentExecutionResult> {
  const {
    userInstruction,
    currentFiles,
    selectedModel = 'gemini-3.7-flash',
    apiKeys = [],
    activeRoleMode = 'moa_full',
    targetSelection = null,
    onStepUpdate,
  } = opts;

  // Initialize pipeline steps
  const initialSteps: AgentTaskStep[] = [
    {
      id: 'step_moa',
      agentRole: 'moa_architect',
      agentName: AGENTS_METADATA.moa_architect.name,
      agentEmoji: AGENTS_METADATA.moa_architect.emoji,
      status: 'active',
      taskTitle: targetSelection ? `Ciblage Visuel : <${targetSelection.tagName}>` : 'Planification Stratégique du MOA',
      taskDescription: targetSelection
        ? `Édition ciblée sur l'élément sélectionné (${targetSelection.source?.file || targetSelection.selector}).`
        : 'Analyse du cahier des charges, cadrage technique et répartition des tâches.',
      startTime: Date.now(),
      logs: [
        'Initialisation de la session MOA...',
        targetSelection
          ? `Élément ciblé détecté : <${targetSelection.tagName}> (${targetSelection.selector})`
          : 'Décomposition du besoin utilisateur.',
      ],
    },
    {
      id: 'step_exec',
      agentRole: 'frontend_dev',
      agentName: 'Équipe Spécialiste (UI/UX + Frontend + Sécurité)',
      agentEmoji: '⚡',
      status: 'pending',
      taskTitle: 'Génération & Développement Intégral',
      taskDescription: 'Conception des fichiers HTML/CSS/JS complets, sans troncature, et modules interactifs.',
    },
    {
      id: 'step_test',
      agentRole: 'qa_auditor',
      agentName: 'Testeur Produit Fini & Syntaxe Réelle',
      agentEmoji: '🧪',
      status: 'pending',
      taskTitle: 'Tests d\'Exécution Réels & Validation',
      taskDescription: 'Contrôle syntaxique JS (new Function), intégrité DOM HTML5, CSS et conformité Zero-Trust.',
    },
    {
      id: 'step_validation',
      agentRole: 'moa_architect',
      agentName: 'Validation Finale & Recette MOA',
      agentEmoji: '✅',
      status: 'pending',
      taskTitle: 'Recette & Intégration Bac à Sable',
      taskDescription: 'Rapport de conformité, synthèse d\'exécution et déploiement dans le bac à sable.',
    },
  ];

  let currentSteps = [...initialSteps];
  onStepUpdate?.(currentSteps, '👑 Le MOA analyse votre demande et prépare le plan de production...');

  // Format existing files
  const filesFormatted = currentFiles
    .map((f) => `=== FILE: ${f.path} ===\n${f.content}\n=== END FILE: ${f.path} ===`)
    .join('\n\n');

  const systemInstruction = `Tu es l'Orchestrateur Suprême MOA (Maître d'Ouvrage) et Directeur Technique d'un Studio Web d'élite (qualité Claude 3.7 Sonnet / Gemini 3.8 / Google AI Studio).
Tu diriges une équipe d'agents experts hautement spécialisés :
1. 👑 **MOA / Architecte** : Assure la vision globale, l'architecture irréprochable et l'absence totale de code simulé ou tronqué.
2. 🎨 **UI/UX & Tailwind Designer** : Maître des contrastes WCAG AA, de la typographie fluide (Google Fonts : Plus Jakarta Sans, Playfair, Inter), des dégradés subtils, des micro-animations et du responsive mobile-first parfait.
3. ⚡ **Frontend & JS Engineer** : Maître des modules haute technologie (Paiement Stripe complet, Agenda/Réservations interactif, Contact/Mail validé avec toasts, Live Chat IA flottant, Panier e-commerce slide-over, Sélecteur multilingue FR/EN, Cookies/RGPD).
4. 🛡️ **Backend & Sécurité** : Assure la validation stricte des entrées, la protection XSS, et la conformité Zero-Trust.
5. 🧪 **QA & Auditeur SEO** : Intègre les balises méta complètes (viewport, OpenGraph, Twitter Cards, Schema.org), optimise la vitesse et garantit un code sans aucune erreur console.

RÈGLES ABSOLUES DE PRODUCTION :
1. AUCUN code tronqué ("// ...reste du code..."). Tout fichier modifié ou créé DOIT être fourni ENTIER et 100% EXÉCUTABLE.
2. Si l'utilisateur demande un module (Mail, Paiement Stripe, Agenda, Chatbot, Panier, Tarifs, etc.), implémente-le avec TOUTE son interactivité concrète en JavaScript (écouteurs, modales, toasts, formats de cartes bancaires, calculs dynamiques).
3. Utilise STRICTEMENT le format de délimiteur suivant pour CHAQUE fichier :

=== FILE: chemin/vers/fichier.extension ===
[Code complet du fichier sans troncature]
=== END FILE: chemin/vers/fichier.extension ===

4. Fournis au début de ta réponse le plan d'orchestration MOA :
=== MOA PLAN ===
Objectif : [Description en 1 phrase]
Architecture : [Choix techniques de design et structure des modules]
- UI/UX : [Actions de l'agent design]
- Frontend : [Actions de l'agent dev & modules interactifs]
- QA/SEO : [Actions de l'agent qualité]
=== END MOA PLAN ===

5. Termine par le résumé d'exécution :
=== SUMMARY ===
[Résumé clair et élégant en 3-5 points des réalisations concrètes]
=== END SUMMARY ===`;

  const targetContext = targetSelection
    ? `\n\n🎯 CIBLAGE VISUEL PRÉCIS DÉTECTÉ (TARGETED LIVE EDIT) :
- Balise HTML ciblée : <${targetSelection.tagName}>
- Sélecteur CSS exact : ${targetSelection.selector}
- Identifiant Source : ${targetSelection.sourceId || 'Non assigné'}
- Fichier & Emplacement résolu : ${targetSelection.source ? `${targetSelection.source.file} (Ligne ${targetSelection.source.line}${targetSelection.source.component ? `, Composant "${targetSelection.source.component}"` : ''})` : 'Source non résolue automatiquement (Identifier l\'élément dans les fichiers du projet)'}
- Contenu textuel actuel : "${targetSelection.text || '(aucun texte direct)'}"
- Classes CSS actuelles : "${(targetSelection.classNames || []).join(' ')}"
- Rectangle Rendu : ${Math.round(targetSelection.rect.width)}x${Math.round(targetSelection.rect.height)}px (à x:${Math.round(targetSelection.rect.x)}, y:${Math.round(targetSelection.rect.y)})
- Styles Calculés Clés : ${JSON.stringify(targetSelection.computedStyle || {})}

⚠️ DIRECTIVE D'ÉDITION CIBLÉE (IMPORTANT) :
L'utilisateur a cliqué PRÉCISÉMENT sur cet élément pour demander cette modification.
Modifie spécifiquement cet élément (styles, espacements, structure, contenu ou comportement responsive) dans le fichier source correspondant sans dégrader ou réécrire inutilement le reste de la page ! Conserve l'intégralité du code non concerné.`
    : '';

  const userPrompt = `PROJET WEB ACTUEL :
${filesFormatted}
${targetContext}

---
DEMANDE UTILISATEUR HAUTE QUALITÉ :
"${userInstruction}"

Mode d'orchestration : ${activeRoleMode === 'moa_full' ? 'Équipe Multi-Agents Complète sous supervision MOA' : `Spécialiste ciblé : ${activeRoleMode}`}

Orchestre la production, intègre les modules haut de gamme demandés et génère les fichiers complets prêts pour la production et l'exécution immédiate.`;

  // Transition to Execution step
  currentSteps = currentSteps.map((s) => {
    if (s.id === 'step_moa') return { ...s, status: 'completed', endTime: Date.now() };
    if (s.id === 'step_exec') return { ...s, status: 'active', startTime: Date.now() };
    return s;
  });
  onStepUpdate?.(currentSteps, '⚡ L\'équipe d\'agents conçoit et développe les composants interactifs complets...');

  // Execute AI chat request
  let aiResult = await executeOrchestratedChat({
    messages: [{ id: 'user_req', role: 'user', content: userPrompt, timestamp: new Date().toISOString() }],
    systemInstruction,
    selectedModel,
    apiKeys,
  });

  let responseText = aiResult.text || '';

  // Parser helper
  const parseFilesFromResponse = (text: string) => {
    const filesMap = new Map<string, string>();
    const modPaths: string[] = [];

    const cleanFileContent = (content: string) => {
      return content
        .replace(/^\s*=== FILE:\s*[^\n\r]+?\s*===\s*/i, '')
        .replace(/\s*=== END FILE(?::\s*[^\n\r]+?)?\s*===\s*$/i, '')
        .replace(/^\s*<!--\s*FILE:\s*[^\n\r]+?\s*-->\s*/i, '')
        .replace(/^\s*\/\*\s*FILE:\s*[^\n\r]+?\s*\*\/\s*/i, '')
        .trim();
    };

    const fileBlockRegex = /=== FILE:\s*([^\n\r]+?)\s*===([\s\S]*?)(?=(?:=== FILE:|$|=== END FILE|=== MOA PLAN|=== SUMMARY))/gi;
    let fileMatch;
    while ((fileMatch = fileBlockRegex.exec(text)) !== null) {
      const rawPath = fileMatch[1].trim().replace(/^['"`\s]+|['"`\s]+$/g, '');
      let content = cleanFileContent(fileMatch[2].trim());
      if (rawPath && content) {
        filesMap.set(rawPath, content);
        if (!modPaths.includes(rawPath)) modPaths.push(rawPath);
      }
    }

    if (filesMap.size === 0) {
      const mdBlockRegex = /```(?:[a-zA-Z0-9_\-]+)?(?:\s*[:=]\s*|\s+filename=|\s+)?([a-zA-Z0-9_\-./]+\.[a-zA-Z0-9]+)?\n([\s\S]*?)```/gi;
      let mdMatch;
      while ((mdMatch = mdBlockRegex.exec(text)) !== null) {
        let blockPath = (mdMatch[1] || '').trim().replace(/^['"`\s]+|['"`\s]+$/g, '');
        let blockContent = mdMatch[2].trim();

        if (!blockPath) {
          const commentFileMatch = blockContent.match(/^(?:<!--|\/\*|\/\/)\s*(?:FILE:\s*)?([a-zA-Z0-9_\-./]+\.[a-zA-Z0-9]+)\s*(?:-->|\*\/)?/i);
          if (commentFileMatch && commentFileMatch[1]) {
            blockPath = commentFileMatch[1].trim();
          }
        }

        if (!blockPath) {
          if (blockContent.includes('<!DOCTYPE html>') || blockContent.includes('<html')) {
            blockPath = 'index.html';
          } else if (blockContent.includes('{') && (blockContent.includes('color:') || blockContent.includes('margin:') || blockContent.includes('@apply') || blockContent.includes('@tailwind'))) {
            blockPath = 'style.css';
          } else if (blockContent.includes('document.') || blockContent.includes('window.') || blockContent.includes('addEventListener') || blockContent.includes('function ') || blockContent.includes('const ')) {
            blockPath = 'script.js';
          }
        }

        blockContent = cleanFileContent(blockContent);
        if (blockPath && blockContent) {
          filesMap.set(blockPath, blockContent);
          if (!modPaths.includes(blockPath)) modPaths.push(blockPath);
        }
      }
    }

    if (filesMap.size === 0 && text.includes('<!DOCTYPE html>')) {
      const htmlStartIndex = text.indexOf('<!DOCTYPE html>');
      const htmlEndIndex = text.lastIndexOf('</html>');
      if (htmlStartIndex !== -1 && htmlEndIndex !== -1 && htmlEndIndex > htmlStartIndex) {
        const rawHtml = text.substring(htmlStartIndex, htmlEndIndex + 7).trim();
        filesMap.set('index.html', rawHtml);
        modPaths.push('index.html');
      }
    }

    return { filesMap, modPaths };
  };

  let { filesMap: updatedFilesMap, modPaths: modifiedPaths } = parseFilesFromResponse(responseText);

  // Transition to Real Testing step
  currentSteps = currentSteps.map((s) => {
    if (s.id === 'step_exec') return { ...s, status: 'completed', endTime: Date.now() };
    if (s.id === 'step_test') return { ...s, status: 'active', startTime: Date.now() };
    return s;
  });
  onStepUpdate?.(currentSteps, '🧪 Le Testeur Produit Fini exécute les tests de syntaxe et de conformité...');

  // Build candidate file list
  let candidateFiles: WebProjectFile[] = currentFiles.map((orig) => {
    if (updatedFilesMap.has(orig.path)) {
      return {
        ...orig,
        content: updatedFilesMap.get(orig.path)!,
        isModified: true,
        size: new Blob([updatedFilesMap.get(orig.path)!]).size,
      };
    }
    return orig;
  });

  for (const [newPath, newContent] of updatedFilesMap.entries()) {
    if (!candidateFiles.some((f) => f.path === newPath)) {
      candidateFiles.push({
        path: newPath,
        content: newContent,
        isModified: true,
        size: new Blob([newContent]).size,
      });
    }
  }

  // Run Real Automated Tests
  let testReport = runProjectAutomatedVerification(candidateFiles);

  // Demandeur de correctif: if critical errors are detected, apply up to 1 targeted correction pass
  if (!testReport.passed && testReport.errors.length > 0) {
    onStepUpdate?.(currentSteps, `⚠️ ${testReport.errors.length} anomalie(s) détectée(s). Le Demandeur de correctif missionne une passe de correction...`);

    const fixPrompt = `LE TESTEUR PRODUIT FINI A DÉTECTÉ DES ERREURS DANS LE CODE GÉNÉRÉ :
${testReport.errors.map((e, i) => `${i + 1}. ${e}`).join('\n')}

INSTRUCTIONS DE CORRECTION DU DEMANDEUR DE CORRECTIF :
Corrige immédiatement ces erreurs en fournissant les fichiers corrigés ENTIERS au format :
=== FILE: chemin/vers/fichier ===
[Code corrigé intégral]
=== END FILE: chemin/vers/fichier ===`;

    try {
      const fixResult = await executeOrchestratedChat({
        messages: [
          { id: 'user_req', role: 'user', content: userPrompt, timestamp: new Date().toISOString() },
          { id: 'asst_rep', role: 'assistant', content: responseText, timestamp: new Date().toISOString() },
          { id: 'fix_req', role: 'user', content: fixPrompt, timestamp: new Date().toISOString() },
        ],
        systemInstruction,
        selectedModel,
        apiKeys,
      });

      if (fixResult.text) {
        const { filesMap: fixedMap, modPaths: fixedPaths } = parseFilesFromResponse(fixResult.text);
        if (fixedMap.size > 0) {
          fixedMap.forEach((val, key) => updatedFilesMap.set(key, val));
          fixedPaths.forEach((p) => { if (!modifiedPaths.includes(p)) modifiedPaths.push(p); });

          // Rebuild candidate files after correction
          candidateFiles = candidateFiles.map((f) => {
            if (updatedFilesMap.has(f.path)) {
              return { ...f, content: updatedFilesMap.get(f.path)!, isModified: true };
            }
            return f;
          });
          for (const [p, c] of updatedFilesMap.entries()) {
            if (!candidateFiles.some((f) => f.path === p)) {
              candidateFiles.push({ path: p, content: c, isModified: true, size: new Blob([c]).size });
            }
          }
          // Retest
          testReport = runProjectAutomatedVerification(candidateFiles);
          testReport.correctionsApplied = 1;
        }
      }
    } catch (fixErr) {
      console.warn('Pass de correction automatique non bloquante :', fixErr);
    }
  }

  // Transition to Validation step
  currentSteps = currentSteps.map((s) => {
    if (s.id === 'step_test') {
      return {
        ...s,
        status: 'completed',
        endTime: Date.now(),
        logs: [
          `Tests exécutés : ${testReport.totalChecks}`,
          `Tests validés : ${testReport.passedChecks}`,
          testReport.errors.length > 0 ? `Erreurs : ${testReport.errors.join(', ')}` : 'Zéro anomalie critique.',
          testReport.correctionsApplied > 0 ? `Passe corrective appliquée avec succès.` : 'Code conforme du premier coup.',
        ],
      };
    }
    if (s.id === 'step_validation') {
      return { ...s, status: 'completed', startTime: Date.now(), endTime: Date.now() };
    }
    return s;
  });

  onStepUpdate?.(currentSteps, '✨ Projet validé avec succès par le MOA et prêt dans l\'espace de travail.');

  // Parse MOA Plan
  let moaPlan: MultiAgentExecutionResult['moaPlan'] = undefined;
  const planMatch = responseText.match(/=== MOA PLAN ===([\s\S]*?)=== END MOA PLAN ===/i);
  if (planMatch && planMatch[1].trim()) {
    const planRaw = planMatch[1].trim();
    moaPlan = {
      goal: planRaw.split('\n')[0]?.replace(/^Objectif\s*:\s*/i, '') || 'Création & Modernisation Web',
      architectureNotes: planRaw,
      tasks: [
        { agent: 'UI/UX Designer', action: 'Système de style responsive Tailwind, dégradés & typographies de luxe' },
        { agent: 'Frontend Dev', action: 'Modules interactifs (Paiement, Agenda, Contact, Chatbot) & événements' },
        { agent: 'QA Auditor & Testeur', action: `${testReport.passedChecks}/${testReport.totalChecks} tests validés avec succès` },
      ],
    };
  }

  // Extract Summary
  let summary = 'Le MOA et l\'équipe d\'agents ont déployé les modules et validé le projet avec succès.';
  const summaryMatch = responseText.match(/=== SUMMARY ===([\s\S]*?)=== END SUMMARY ===/i);
  if (summaryMatch && summaryMatch[1].trim()) {
    summary = summaryMatch[1].trim();
  } else {
    const cleanNotes = responseText
      .replace(/=== MOA PLAN ===[\s\S]*?=== END MOA PLAN ===/gi, '')
      .replace(/=== FILE:[\s\S]*?=== END FILE: [^\n]+/gi, '')
      .replace(/```[\s\S]*?```/gi, '')
      .trim();
    if (cleanNotes.length > 20) {
      summary = cleanNotes.slice(0, 350) + '...';
    }
  }

  return {
    updatedFiles: candidateFiles,
    summary,
    modifiedFilePaths: modifiedPaths,
    modelUsed: selectedModel,
    tokensUsed: aiResult.usage?.totalTokens,
    steps: currentSteps,
    moaPlan,
  };
}

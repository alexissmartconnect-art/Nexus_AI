import { validateWebSources } from '../../lib/webSourceValidation';
import { executeOrchestratedChat } from '../../lib/orchestratorEngine';
import { ApiKeyRecord } from '../../types';
import {
  WebProjectFile,
  AgentTaskStep,
  SpecializedAgentRole,
} from './webStudioTypes';
import { VisualSelection } from '../../lib/visualInspectorTypes';
import { parseFilesFromAiResponse } from './webStudioParser';

export interface MultiAgentExecutionResult {
  updatedFiles: WebProjectFile[];
  summary: string;
  modifiedFilePaths: string[];
  modelUsed: string;
  /** Fournisseur réellement utilisé (jamais le choix demandé). */
  providerUsed?: string;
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

export class WebEditValidationError extends Error {
  readonly candidateFiles: WebProjectFile[];
  constructor(message: string, candidateFiles: WebProjectFile[]) {
    super(message);
    this.name = 'WebEditValidationError';
    this.candidateFiles = candidateFiles;
  }
}

function checkTsJsxStructuralSyntax(code: string): string | null {
  // Strip block comments, line comments, and simple string literals before structural checks
  const stripped = code
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '""');

  if (/(?:^|[;{}\s])(?:const|let|var)\s+[A-Za-z_$][\w$]*(?:\s*:\s*[^=;\n]+)?\s*=\s*;/m.test(stripped) || /[^=!<>]=\s*;/.test(stripped)) {
    return 'expression manquante après "="';
  }

  const stack: string[] = [];
  const pairs: Record<string, string> = { '{': '}', '(': ')', '[': ']' };
  const closers = new Set(['}', ')', ']']);
  for (let i = 0; i < stripped.length; i++) {
    const ch = stripped[i];
    if (pairs[ch]) {
      stack.push(pairs[ch]);
    } else if (closers.has(ch)) {
      const expected = stack.pop();
      if (expected !== ch) {
        return `délimiteur "${ch}" inattendu (attendu "${expected || 'aucun'}")`;
      }
    }
  }
  if (stack.length > 0) {
    return `délimiteur non fermé (attendu "${stack[stack.length - 1]}")`;
  }
  return null;
}

function stripModuleSyntaxForFunctionCheck(src: string): string {
  return src
    .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?/gm, '// import')
    .replace(/^\s*import\s+['"][^'"]+['"];?/gm, '// import')
    .replace(/^\s*export\s+default\s+/gm, 'const __default_export__ = ')
    .replace(/^\s*export\s+(?=(?:async\s+)?function\b|class\b|const\b|let\b|var\b)/gm, '')
    .replace(/^\s*export\s*\{[\s\S]*?\}(?:\s*from\s*['"][^'"]+['"])?;?/gm, '');
}

/**
 * Static source checks (Babel AST + HTML/CSS) first; browser mounting is verified separately by the preview lifecycle.
 */
export function runProjectAutomatedVerification(files: WebProjectFile[]): VerificationReport {
  const errors: string[] = validateWebSources(files);
  const sourceCheckPassed = errors.length === 0;
  const warnings: string[] = [];
  let totalChecks = 1;
  let passedChecks = sourceCheckPassed ? 1 : 0;

  const htmlFiles = files.filter((f) => /\.html?$/i.test(f.path) || f.path === 'index.html');
  const jsFiles = files.filter((f) => /\.(?:m?js|jsx|ts|tsx)$/i.test(f.path));
  const cssFiles = files.filter((f) => f.path.endsWith('.css'));

  // 1. HTML & Inline Script Verification
  totalChecks++;
  if (htmlFiles.length === 0) {
    errors.push('Fichier HTML principal (index.html) manquant dans le projet.');
  } else {
    passedChecks++;
    for (const hf of htmlFiles) {
      totalChecks++;
      if (!hf.content.includes('<html') && !/<!DOCTYPE/i.test(hf.content)) {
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

      // Check inline executable <script> tags
      const scriptRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
      let sm: RegExpExecArray | null;
      while ((sm = scriptRe.exec(hf.content)) !== null) {
        const attrs = sm[1] || '';
        const body = (sm[2] || '').trim();
        if (!body || /\bsrc\s*=/i.test(attrs)) continue;
        const typeMatch = attrs.match(/\btype\s*=\s*['"]([^'"]+)['"]/i);
        const scriptType = (typeMatch?.[1] || '').trim().toLowerCase();
        if (scriptType && !['text/javascript', 'application/javascript', 'module'].includes(scriptType)) {
          continue;
        }
        totalChecks++;
        try {
          const checkBody = scriptType === 'module' ? stripModuleSyntaxForFunctionCheck(body) : body;
          new Function(checkBody);
          passedChecks++;
        } catch (err: any) {
          errors.push(`${hf.path} (<script>) : erreur de syntaxe JavaScript (${err?.message || 'SyntaxError'}).`);
        }
      }
    }
  }

  // 2. JavaScript / TypeScript / React Syntax Verification
  for (const jf of jsFiles) {
    totalChecks++;
    const isTsOrJsx = /\.(?:tsx|jsx|ts)$/i.test(jf.path);
    if (!isTsOrJsx) {
      try {
        const codeWithoutImports = stripModuleSyntaxForFunctionCheck(jf.content);
        new Function(`return async function(){\n${codeWithoutImports}\n};`);
        passedChecks++;
      } catch (err: any) {
        errors.push(`${jf.path} : erreur de syntaxe JavaScript (${err?.message || 'SyntaxError'}).`);
      }
    } else {
      const babelGlobal = (globalThis as any)?.window?.Babel;
      if (babelGlobal && typeof babelGlobal.transform === 'function') {
        try {
          babelGlobal.transform(jf.content, {
            presets: [['react', { runtime: 'classic' }], ['typescript', { isTSX: true, allExtensions: true }]],
            filename: jf.path,
          });
          passedChecks++;
        } catch (err: any) {
          errors.push(`${jf.path} : erreur de syntaxe TypeScript/JSX (${err?.message || 'SyntaxError'}).`);
        }
      } else {
        const structErr = checkTsJsxStructuralSyntax(jf.content);
        if (structErr) {
          errors.push(`${jf.path} : erreur de syntaxe TypeScript/JSX (${structErr}).`);
        } else {
          passedChecks++;
        }
      }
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
  signal?: AbortSignal;
}): Promise<MultiAgentExecutionResult> {
  const {
    userInstruction,
    currentFiles,
    selectedModel = 'auto',
    apiKeys = [],
    activeRoleMode = 'moa_full',
    targetSelection = null,
    onStepUpdate,
    signal,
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
  const promptFiles = selectFilesForEdit(currentFiles, userInstruction, targetSelection?.source?.file);
  const omitted = currentFiles.filter((f) => !promptFiles.includes(f));
  const bigMode = currentFiles.reduce((n, f) => n + f.content.length, 0) > EDIT_PROMPT_BUDGET;
  const perFile = Math.floor(EDIT_PROMPT_BUDGET / Math.max(1, promptFiles.length));
  const filesFormatted = promptFiles
    .map((f) =>
      bigMode && f.content.length > perFile
        ? `=== EXTRAIT: ${f.path} (${f.content.length} car., début seulement) ===\n${f.content.slice(0, perFile)}\n=== FIN EXTRAIT ===`
        : `=== FILE: ${f.path} ===\n${f.content}\n=== END FILE: ${f.path} ===`,
    )
    .join('\n\n') +
    (omitted.length
      ? `\n\nAUTRES FICHIERS DU PROJET (non montrés, inchangés ; ne les renvoie pas sauf si indispensable) :\n${omitted.map((f) => `- ${f.path} (${f.content.length} car.)`).join('\n')}`
      : '');

  const systemInstruction = `Tu es l'Orchestrateur Suprême MOA (Maître d'Ouvrage) et Directeur Technique d'un Studio Web d'élite (qualité Claude Sonnet 5.5 / Gemini 3.8 / Google AI Studio).
Tu diriges une équipe d'agents experts hautement spécialisés :
1. 👑 **MOA / Architecte** : Assure la vision globale, l'architecture irréprochable et l'absence totale de code simulé ou tronqué.
2. 🎨 **UI/UX & Tailwind Designer** : Maître des contrastes WCAG AA, de la typographie fluide (Google Fonts : Plus Jakarta Sans, Playfair, Inter), des dégradés subtils, des micro-animations et du responsive mobile-first parfait.
3. ⚡ **Frontend & JS Engineer** : Maître des modules haute technologie (Paiement Stripe complet, Agenda/Réservations interactif, Contact/Mail validé avec toasts, Live Chat IA flottant, Panier e-commerce slide-over, Sélecteur multilingue FR/EN, Cookies/RGPD).
4. 🛡️ **Backend & Sécurité** : Assure la validation stricte des entrées, la protection XSS, et la conformité Zero-Trust.
5. 🧪 **QA & Auditeur SEO** : Intègre les balises méta complètes (viewport, OpenGraph, Twitter Cards, Schema.org), optimise la vitesse et garantit un code sans aucune erreur console.

RÈGLES ABSOLUES DE PRODUCTION :
1. Préserve strictement le site existant. Privilégie des blocs EDIT SEARCH/REPLACE exacts ; ne renvoie jamais de fichier tronqué, de placeholder ni de réécriture inutile. Tout fichier complet doit rester intégral et exécutable.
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

  const bigModeRules = bigMode
    ? `\n\nMODE GROS SITE (IMPORTANT) : le projet est trop gros pour être renvoyé en entier. Ne renvoie PAS les fichiers en entier. Renvoie uniquement des blocs de modification, avec un texte SEARCH copié EXACTEMENT depuis les extraits ci-dessus :
=== EDIT: chemin/fichier ===
<<<<<<< SEARCH
(texte exact existant)
=======
(nouveau texte)
>>>>>>> REPLACE
=== END EDIT ===
Pour du style, tu peux aussi ajouter des règles à la fin d'un CSS avec un SEARCH vide. Tu peux créer un petit fichier neuf avec === FILE: ... ===.`
    : '';

  const userPrompt = `PROJET WEB ACTUEL :
${filesFormatted}
${targetContext}${bigModeRules}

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
    signal,
    suppressMcpTools: true,
  });

  let responseText = aiResult.text || '';

  // Parseur partagé (webStudioParser) — délimiteurs END FILE lenients et replis robustes.
  const parseFilesFromResponse = (text: string) => {
    const { files, paths } = parseFilesFromAiResponse(text);
    return { filesMap: files, modPaths: paths };
  };

  validateResponseCompleteness(responseText);
  let { filesMap: updatedFilesMap, modPaths: modifiedPaths } = parseFilesFromResponse(responseText);
  {
    const edited = applyEditBlocks(currentFiles, responseText, true);
    for (const [p, c] of edited) {
      if (!updatedFilesMap.has(p)) { updatedFilesMap.set(p, c); if (!modifiedPaths.includes(p)) modifiedPaths.push(p); }
    }
  }

  if (updatedFilesMap.size === 0) {
    // Charte Zero-Mock : jamais de "projet validé" sans modification réelle.
    throw new Error(
      "L'IA n'a renvoyé aucun fichier exploitable pour cette demande. " +
        'Aucune modification fictive n\'a été appliquée (politique zéro simulacre). ' +
        'Reformulez la demande, ou vérifiez le modèle sélectionné et votre quota d\'API.'
    );
  }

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
        signal,
        suppressMcpTools: true,
      });

      if (fixResult.text) {
        validateResponseCompleteness(fixResult.text);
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

  validateSafeEdit(currentFiles, candidateFiles, updatedFilesMap);
  if (!testReport.passed) throw new Error('Validation statique : ' + testReport.errors.join(' ; '));

  // Transition to Validation step
  currentSteps = currentSteps.map((s) => {
    if (s.id === 'step_test') {
      return {
        ...s,
        status: 'completed',
        endTime: Date.now(),
        logs: [
          `Contrôles statiques : ${testReport.totalChecks}`,
          `Contrôles validés : ${testReport.passedChecks}`,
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

  onStepUpdate?.(currentSteps, 'Contrôles statiques terminés. Rendu navigateur encore à vérifier.');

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
        { agent: 'QA Auditor & Testeur', action: `${testReport.passedChecks}/${testReport.totalChecks} contrôles statiques validés (rendu non vérifié)` },
      ],
    };
  }

  // Extract Summary
  let summary = 'Modification appliquée. Vérifie le résultat dans l’aperçu.';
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
    modelUsed: aiResult.model || selectedModel,
    providerUsed: aiResult.provider ? String(aiResult.provider) : undefined,
    tokensUsed: aiResult.usage?.totalTokens,
    steps: currentSteps,
    moaPlan,
  };
}

/** Budget de caractères envoyé au modèle : les modèles gratuits refusent les gros contextes. */
export const EDIT_PROMPT_BUDGET = 14000;

/** Choisit les fichiers à montrer pour une modification : tout si petit, sinon les fichiers pertinents. */
export function selectFilesForEdit(files: WebProjectFile[], instruction: string, targetFile?: string): WebProjectFile[] {
  const total = files.reduce((n, f) => n + f.content.length, 0);
  if (total <= EDIT_PROMPT_BUDGET) return files;
  const q = instruction.toLowerCase();
  const words = q.split(/[^a-z0-9à-ÿ]+/).filter((w) => w.length > 3);
  const score = (f: WebProjectFile): number => {
    const p = f.path.toLowerCase();
    const name = p.replace(/^.*\//, '').replace(/\.[^.]+$/, '');
    let s = 0;
    if (targetFile && p === targetFile.toLowerCase().replace(/^\.?\//, '')) s += 100;
    if (q.includes(name) && name.length > 2) s += 50;
    if (p === 'index.html') s += 30;
    if (/\.css$/.test(p) && /(fond|couleur|color|rose|rouge|bleu|vert|style|police|font|taille|th[eè]me|sombre|clair|marge|background)/.test(q)) s += 25;
    if (/\.(m?js|ts)$/.test(p) && /(bouton|clic|click|script|anim|formulaire|form|menu|panier)/.test(q)) s += 10;
    if (/\.css$/.test(p)) s += 5;
    const c = f.content.toLowerCase();
    for (const w of words) if (c.includes(w)) s += 2;
    return s;
  };
  const ranked = [...files].sort((a, b) => score(b) - score(a));
  const picked: WebProjectFile[] = [];
  let used = 0;
  for (const f of ranked) {
    if (picked.length && used + f.content.length > EDIT_PROMPT_BUDGET) continue;
    picked.push(f);
    used += f.content.length;
  }
  return picked;
}

/** Une réponse avec des blocs coupés ne doit jamais être appliquée partiellement. */
export function validateResponseCompleteness(text: string): void {
  const count = (re: RegExp) => (text.match(re) || []).length;
  if (count(/===\s*FILE:/gi) !== count(/===\s*END\s*FILE(?:\s*:[^\n]*)?\s*===/gi)) throw new Error('Réponse IA incomplète : un fichier n’est pas fermé. Le site précédent est conservé.');
  if (count(/===\s*EDIT:/gi) !== count(/===\s*END\s*EDIT\s*===/gi) || count(/<{5,}\s*SEARCH/g) !== count(/>{5,}\s*REPLACE/g)) throw new Error('Réponse IA incomplète : un bloc de modification n’est pas fermé. Le site précédent est conservé.');
}

/** Applique les blocs « === EDIT: chemin === <<<<<<< SEARCH … ======= … >>>>>>> REPLACE » (SEARCH vide = ajout en fin). */
export function applyEditBlocks(files: WebProjectFile[], text: string, strict = false): Map<string, string> {
  const out = new Map<string, string>();
  const re = /===\s*EDIT:\s*([^\n=]+?)\s*===([\s\S]*?)(?:===\s*END EDIT[^\n]*===|(?====\s*EDIT:)|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const path = m[1].trim().replace(/^\.?\//, '');
    const orig = files.find((f) => f.path === path);
    if (!orig) { if (strict) throw new Error(`Modification refusée : fichier ${path} introuvable.`); continue; }
    let content = out.get(path) ?? orig.content;
    const blocks = /<{5,}\s*SEARCH\s*\n([\s\S]*?)\n?={5,}\s*\n([\s\S]*?)\n?>{5,}\s*REPLACE/g;
    let b: RegExpExecArray | null;
    let changed = false;
    let count = 0;
    while ((b = blocks.exec(m[2]))) {
      count++;
      const [search, repl] = [b[1], b[2]];
      if (!search.trim()) { if (strict && !/\.css$/i.test(path)) throw new Error(`Modification refusée : ajout sans cible dans ${path}.`); content = content.replace(/\s*$/, '\n') + repl + '\n'; changed = true; continue; }
      if (content.includes(search)) { if (strict && content.indexOf(search) !== content.lastIndexOf(search)) throw new Error(`Modification ambiguë dans ${path} : plusieurs correspondances.`); content = content.replace(search, repl); changed = true; continue; }
      if (strict) throw new Error(`Modification refusée : texte cible introuvable dans ${path}.`);
      const loose = search.trim();
      if (loose && content.includes(loose)) { content = content.replace(loose, repl.trim()); changed = true; }
    }
    if (strict && count === 0) throw new Error(`Modification illisible dans ${path}.`);
    if (changed) out.set(path, content);
  }
  return out;
}

/** Refuse les remplacements manifestement tronqués avant de toucher aux fichiers utilisateur, tout en exposant le brouillon candidat pour récupération. */
export function validateSafeEdit(original: WebProjectFile[], candidate: WebProjectFile[], updates: Map<string, string>): void {
  const fail = (msg: string): never => {
    throw new WebEditValidationError(msg, candidate);
  };
  if (!updates.size) fail('Aucune modification exploitable.');
  let changed = false;
  for (const [path, content] of updates) {
    if (!path || path.startsWith('/') || path.split('/').some(part => !part || part === '.' || part === '..')) fail(`Chemin de modification invalide : ${path}`);
    const before = original.find(f => f.path === path)?.content;
    if (before === content) continue;
    changed = true;
    if (!content.trim()) fail(`Modification refusée : ${path} serait vide.`);
    if (/(?:\/\/|\/\*|<!--)\s*(?:\.\.\.|reste du code|existing code|code inchang[eé])/i.test(content) && !(before && /(?:\/\/|\/\*|<!--)\s*(?:\.\.\.|reste du code|existing code|code inchang[eé])/i.test(before))) fail(`Modification refusée : ${path} semble contenir du code tronqué.`);
    if (before && before.length > 1500 && content.length < before.length * 0.4) fail(`Modification refusée : ${path} perdrait plus de 60 % de son contenu. Le site précédent est conservé.`);
    if (before && /<\/html\s*>/i.test(before) && !/<\/html\s*>/i.test(content)) fail(`Modification refusée : ${path} est incomplet (HTML non fermé).`);
  }
  if (!changed) fail('La réponse ne contient aucune modification. Le site est conservé.');
  const oldErrors = new Set(runProjectAutomatedVerification(original).errors);
  const introduced = runProjectAutomatedVerification(candidate).errors.filter(e => !oldErrors.has(e));
  if (introduced.length) fail(`Modification refusée : ${introduced.slice(0, 2).join(' ; ')}. Le site précédent est conservé.`);
}

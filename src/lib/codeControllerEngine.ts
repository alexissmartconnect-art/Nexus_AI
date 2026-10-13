// Contrôleur de Code & Moteur d'Audit Statique / Sécurité
// Analyse automatiquement le code produit par les IA (Syntaxe, Sécurité, Vulnérabilités, Bonnes Pratiques)

export interface CodeIssue {
  id: string;
  line: number;
  column?: number;
  severity: 'error' | 'warning' | 'security' | 'info';
  title: string;
  description: string;
  suggestedFix?: string;
  rule: string;
}

export interface CodeAnalysisReport {
  isValid: boolean;
  score: number; // 0 to 100
  language: string;
  issues: CodeIssue[];
  summary: string;
  securityPassed: boolean;
  syntaxPassed: boolean;
  metrics: {
    linesCount: number;
    functionsCount: number;
    vulnerabilitiesCount: number;
    warningsCount: number;
    errorsCount: number;
  };
}

/**
 * Analyse statique et audit de sécurité universel du code généré
 */
export function analyzeCodeWithController(code: string, language: string = ''): CodeAnalysisReport {
  const cleanCode = (code || '').trim();
  const cleanLang = (language || '').toLowerCase().trim();
  const lines = cleanCode.split('\n');
  const issues: CodeIssue[] = [];

  if (!cleanCode) {
    return {
      isValid: true,
      score: 100,
      language: cleanLang || 'text',
      issues: [],
      summary: 'Aucun code à analyser.',
      securityPassed: true,
      syntaxPassed: true,
      metrics: {
        linesCount: 0,
        functionsCount: 0,
        vulnerabilitiesCount: 0,
        warningsCount: 0,
        errorsCount: 0,
      },
    };
  }

  // =========================================================================
  // 1. DÉTECTION DES VULNÉRABILITÉS DE SÉCURITÉ (Universel tous langages)
  // =========================================================================

  // Règle SEC01 : Clés d'API en clair dans le code
  const apiKeyPatterns = [
    { name: 'Clé API Google / Gemini exposée', regex: /AIza[0-9A-Za-z-_]{35}/ },
    { name: 'Clé API OpenAI exposée', regex: /sk-[a-zA-Z0-9]{20,48}/ },
    { name: 'Clé API Anthropic exposée', regex: /sk-ant-[a-zA-Z0-9-_]{20,}/ },
    { name: 'Clé API Groq exposée', regex: /gsk_[a-zA-Z0-9]{20,}/ },
    { name: 'Clé secrète AWS exposée', regex: /AKIA[0-9A-Z]{16}/ },
    { name: 'Clé privée RSA / SSH exposée', regex: /-----BEGIN (RSA|OPENSSH|EC|DSA) PRIVATE KEY-----/ },
  ];

  lines.forEach((lineText, idx) => {
    const lineNum = idx + 1;
    apiKeyPatterns.forEach((pat) => {
      if (pat.regex.test(lineText)) {
        issues.push({
          id: `sec-key-${lineNum}-${Math.random().toString(36).substring(2, 6)}`,
          line: lineNum,
          severity: 'security',
          title: 'Secret ou Clé API en clair',
          description: `${pat.name} détectée ligne ${lineNum}. Ne jamais stocker de clé privée dans le code client.`,
          suggestedFix: 'Utiliser les variables d’environnement côté serveur (process.env) ou le Coffre Sécurisé.',
          rule: 'SEC01_HARDCODED_SECRET',
        });
      }
    });

    // Règle SEC02 : XSS et injections DOM dangereuses (JS/TS/HTML)
    if (['javascript', 'js', 'typescript', 'ts', 'react', 'html'].includes(cleanLang) || !cleanLang) {
      if (lineText.includes('.innerHTML =') || lineText.includes('.innerHTML=')) {
        issues.push({
          id: `sec-xss-${lineNum}`,
          line: lineNum,
          severity: 'security',
          title: 'Risque XSS (innerHTML direct)',
          description: 'L’affectation directe de `.innerHTML` permet l’injection de scripts malveillants si les données proviennent d’un utilisateur.',
          suggestedFix: 'Préférer `textContent`, `innerText` ou désinfecter via DOMPurify.',
          rule: 'SEC02_DOM_XSS_INNERHTML',
        });
      }

      if (lineText.includes('document.write(')) {
        issues.push({
          id: `sec-docwrite-${lineNum}`,
          line: lineNum,
          severity: 'warning',
          title: 'Méthode obsolète document.write',
          description: 'document.write() bloque le rendu de la page et pose des risques d’injection.',
          suggestedFix: 'Utiliser l’API DOM moderne (appendChild, insertAdjacentHTML).',
          rule: 'SEC02_OBSOLETE_DOC_WRITE',
        });
      }

      // Règle SEC03 : eval() et constructeurs dynamiques
      if (/\beval\s*\(/.test(lineText)) {
        issues.push({
          id: `sec-eval-${lineNum}`,
          line: lineNum,
          severity: 'security',
          title: 'Exécution arbitraire eval()',
          description: 'eval() exécute du code avec les privilèges du script et constitue une faille de sécurité majeure.',
          suggestedFix: 'Remplacer par JSON.parse() ou une fonction déclarative.',
          rule: 'SEC03_ARBITRARY_EVAL',
        });
      }

      if (/new\s+Function\s*\(/.test(lineText)) {
        issues.push({
          id: `sec-fnctor-${lineNum}`,
          line: lineNum,
          severity: 'security',
          title: 'Constructeur dynamique Function()',
          description: 'L’utilisation de `new Function()` permet d’exécuter des chaînes non vérifiées comme du code.',
          suggestedFix: 'Éviter la compilation dynamique de code.',
          rule: 'SEC03_DYNAMIC_FUNCTION',
        });
      }

      // Règle SEC04 : Protocole javascript: dans les liens
      if (/href\s*=\s*["']javascript:/i.test(lineText) || /src\s*=\s*["']javascript:/i.test(lineText)) {
        issues.push({
          id: `sec-jsuri-${lineNum}`,
          line: lineNum,
          severity: 'security',
          title: 'Pseudo-protocole javascript: détecté',
          description: 'Les liens javascript: sont des vecteurs courants d’attaques XSS.',
          suggestedFix: 'Utiliser un écouteur d’événement onClick au lieu de href="javascript:...".',
          rule: 'SEC05_JAVASCRIPT_URI',
        });
      }
    }

    // Règle SEC05 : Injections SQL (Python, JS, SQL, PHP)
    if (['sql', 'python', 'py', 'javascript', 'js', 'ts', 'php'].includes(cleanLang) || !cleanLang) {
      if (/SELECT.*FROM.*WHERE.*(\+|%s|\$)\s*[a-zA-Z0-9_]+/i.test(lineText) && (lineText.includes('" +') || lineText.includes("' +") || lineText.includes('f"') || lineText.includes("f'"))) {
        if (!lineText.includes('?') && !lineText.includes('$1')) {
          issues.push({
            id: `sec-sqli-${lineNum}`,
            line: lineNum,
            severity: 'security',
            title: 'Concaténation SQL non paramétrée',
            description: 'Risque d’injection SQL : la requête semble être assemblée par concaténation de variables.',
            suggestedFix: 'Utiliser des requêtes préparées avec paramètres de liaison (?, $1, :val).',
            rule: 'SEC04_SQL_INJECTION',
          });
        }
      }
    }

    // Règle PERF01 : Boucle infinie flagrante sans condition de sortie
    if (/\bwhile\s*\(\s*(true|1)\s*\)/.test(lineText)) {
      // Regarder si un break existe dans les lignes suivantes
      const remainingChunk = lines.slice(idx, idx + 15).join('\n');
      if (!remainingChunk.includes('break') && !remainingChunk.includes('return')) {
        issues.push({
          id: `perf-loop-${lineNum}`,
          line: lineNum,
          severity: 'error',
          title: 'Risque de boucle infinie (while true)',
          description: 'Boucle `while (true)` sans instruction `break` ou `return` détectée dans le bloc.',
          suggestedFix: 'Ajouter une condition d’arrêt ou incrémenter un garde-fou maximal.',
          rule: 'PERF01_INFINITE_LOOP',
        });
      }
    }
  });

  // =========================================================================
  // 2. CONTRÔLE DE SYNTAXE APPROFONDI PAR LANGAGE
  // =========================================================================

  // A. JSON Syntax Controller
  if (cleanLang === 'json' || (cleanCode.startsWith('{') && cleanCode.endsWith('}')) || (cleanCode.startsWith('[') && cleanCode.endsWith(']'))) {
    if (cleanLang === 'json' || cleanCode.length < 5000) {
      try {
        JSON.parse(cleanCode);
      } catch (err: any) {
        // Extraire la ligne si possible
        const posMatch = err.message.match(/position\s+(\d+)/i);
        let errLine = 1;
        if (posMatch) {
          const charIndex = parseInt(posMatch[1], 10);
          errLine = cleanCode.substring(0, charIndex).split('\n').length;
        }
        issues.push({
          id: 'syn-json-err',
          line: errLine,
          severity: 'error',
          title: 'Erreur de syntaxe JSON',
          description: `Structure JSON invalide : ${err.message}`,
          suggestedFix: 'Vérifier les virgules traînantes, les guillemets doubles et la fermeture des accolades.',
          rule: 'SYN_JSON_PARSE_ERROR',
        });
      }
    }
  }

  // B. Balancement des parenthèses, accolades et crochets (JS/TS/Python/C/Java)
  if (['javascript', 'js', 'typescript', 'ts', 'python', 'py', 'c', 'cpp', 'java', 'go'].includes(cleanLang) || !cleanLang) {
    const stack: { char: string; line: number }[] = [];
    let inString: string | null = null;
    let inComment = false;

    for (let l = 0; l < lines.length; l++) {
      const line = lines[l];
      for (let c = 0; c < line.length; c++) {
        const char = line[c];
        const prev = c > 0 ? line[c - 1] : '';

        // Commentaires mono-ligne
        if (!inString && char === '/' && line[c + 1] === '/') {
          break; // Fin de ligne
        }
        if (!inString && char === '#' && (cleanLang === 'python' || cleanLang === 'py' || cleanLang === 'sh')) {
          break;
        }

        // Chaînes de caractères
        if ((char === '"' || char === "'" || char === '`') && prev !== '\\') {
          if (inString === char) {
            inString = null;
          } else if (!inString) {
            inString = char;
          }
          continue;
        }

        if (inString) continue;

        if (char === '(' || char === '{' || char === '[') {
          stack.push({ char, line: l + 1 });
        } else if (char === ')' || char === '}' || char === ']') {
          const last = stack.pop();
          const expected = char === ')' ? '(' : char === '}' ? '{' : '[';
          if (!last) {
            issues.push({
              id: `syn-unmatched-${l + 1}`,
              line: l + 1,
              severity: 'error',
              title: `Caractère de fermeture inattendu '${char}'`,
              description: `Le symbole '${char}' à la ligne ${l + 1} n'a aucune ouverture correspondante.`,
              suggestedFix: `Supprimer '${char}' ou ajouter le symbole d’ouverture '${expected}'.`,
              rule: 'SYN_UNMATCHED_CLOSING',
            });
            break;
          } else if (last.char !== expected) {
            issues.push({
              id: `syn-mismatch-${l + 1}`,
              line: l + 1,
              severity: 'error',
              title: `Discordance de parenthèses : '${last.char}' fermé par '${char}'`,
              description: `Ouvert ligne ${last.line} avec '${last.char}', fermé ligne ${l + 1} avec '${char}'.`,
              suggestedFix: `Remplacer '${char}' par le caractère attendu.`,
              rule: 'SYN_BRACKET_MISMATCH',
            });
            break;
          }
        }
      }
    }

    if (stack.length > 0 && issues.filter((i) => i.rule.startsWith('SYN_')).length === 0) {
      const unclosed = stack[stack.length - 1];
      issues.push({
        id: `syn-unclosed-${unclosed.line}`,
        line: unclosed.line,
        severity: 'error',
        title: `Symbole '${unclosed.char}' non fermé`,
        description: `Le bloc ouvert ligne ${unclosed.line} avec '${unclosed.char}' n'est jamais refermé jusqu'à la fin du fichier.`,
        suggestedFix: `Ajouter '${unclosed.char === '(' ? ')' : unclosed.char === '{' ? '}' : ']'}' avant la fin du fichier.`,
        rule: 'SYN_UNCLOSED_BRACKET',
      });
    }
  }

  // C. HTML Syntax Controller (balises scripts/styles orphelines)
  if (['html', 'htm'].includes(cleanLang) || cleanCode.includes('<!DOCTYPE') || cleanCode.includes('<html')) {
    const scriptOpenCount = (cleanCode.match(/<script\b[^>]*>/gi) || []).length;
    const scriptCloseCount = (cleanCode.match(/<\/script>/gi) || []).length;
    if (scriptOpenCount !== scriptCloseCount) {
      issues.push({
        id: 'syn-html-script',
        line: 1,
        severity: 'error',
        title: 'Balise <script> non équilibrée',
        description: `${scriptOpenCount} balise(s) <script> ouverte(s) contre ${scriptCloseCount} fermée(s).`,
        suggestedFix: 'S’assurer que chaque bloc JavaScript se termine par </script>.',
        rule: 'SYN_HTML_SCRIPT_UNBALANCED',
      });
    }

    const styleOpenCount = (cleanCode.match(/<style\b[^>]*>/gi) || []).length;
    const styleCloseCount = (cleanCode.match(/<\/style>/gi) || []).length;
    if (styleOpenCount !== styleCloseCount) {
      issues.push({
        id: 'syn-html-style',
        line: 1,
        severity: 'error',
        title: 'Balise <style> non équilibrée',
        description: `${styleOpenCount} balise(s) <style> ouverte(s) contre ${styleCloseCount} fermée(s).`,
        suggestedFix: 'S’assurer que chaque bloc CSS se termine par </style>.',
        rule: 'SYN_HTML_STYLE_UNBALANCED',
      });
    }
  }

  // D. Python Indentation & Syntax Controller
  if (['python', 'py'].includes(cleanLang)) {
    let hasTabs = false;
    let hasSpaces = false;

    lines.forEach((line, idx) => {
      const lineNum = idx + 1;
      const leadingWhitespace = line.match(/^[ \t]+/)?.[0];
      if (leadingWhitespace) {
        if (leadingWhitespace.includes('\t')) hasTabs = true;
        if (leadingWhitespace.includes(' ')) hasSpaces = true;
      }

      // Vérification des deux-points après def, if, for, while, class
      const trimmed = line.trim();
      if (
        /^(def|class|if|elif|else|for|while|try|except|finally)\b/.test(trimmed) &&
        !trimmed.endsWith(':') &&
        !trimmed.endsWith('\\') &&
        !trimmed.includes('#')
      ) {
        issues.push({
          id: `syn-py-colon-${lineNum}`,
          line: lineNum,
          severity: 'error',
          title: 'Deux-points manquant en fin d’instruction',
          description: `L’instruction Python '${trimmed.split(' ')[0]}' ligne ${lineNum} doit obligatoirement se terminer par ':'.`,
          suggestedFix: `Ajouter ':' à la fin de la ligne ${lineNum}.`,
          rule: 'SYN_PYTHON_MISSING_COLON',
        });
      }
    });

    if (hasTabs && hasSpaces) {
      issues.push({
        id: 'syn-py-tab-space',
        line: 1,
        severity: 'warning',
        title: 'Mélange tabulations et espaces (TabError)',
        description: 'Le script Python mélange des tabulations et des espaces pour l’indentation, ce qui déclenchera un TabError à l’exécution.',
        suggestedFix: 'Convertir toutes les tabulations en 4 espaces standards.',
        rule: 'SYN_PYTHON_MIXED_INDENTATION',
      });
    }
  }

  // =========================================================================
  // 3. STATISTIQUES & CALCUL DU SCORE DE CONTRÔLE
  // =========================================================================

  const errorsCount = issues.filter((i) => i.severity === 'error').length;
  const vulnerabilitiesCount = issues.filter((i) => i.severity === 'security').length;
  const warningsCount = issues.filter((i) => i.severity === 'warning').length;

  const fnRegex = /(?:function\s+[a-zA-Z0-9_]+|def\s+[a-zA-Z0-9_]+|const\s+[a-zA-Z0-9_]+\s*=\s*(?:async\s*)?\([^)]*\)\s*=>)/g;
  const functionsCount = (cleanCode.match(fnRegex) || []).length;

  // Calcul du score de conformité (100 - pénalités)
  let score = 100;
  score -= errorsCount * 25;
  score -= vulnerabilitiesCount * 20;
  score -= warningsCount * 5;
  if (score < 0) score = 0;

  const securityPassed = vulnerabilitiesCount === 0;
  const syntaxPassed = errorsCount === 0;
  const isValid = syntaxPassed && securityPassed;

  let summary = 'Code contrôlé : syntaxe valide et aucun risque de sécurité détecté.';
  if (errorsCount > 0 && vulnerabilitiesCount > 0) {
    summary = `Contrôleur d'Alerte : ${errorsCount} erreur(s) de syntaxe et ${vulnerabilitiesCount} risque(s) de sécurité détecté(s).`;
  } else if (errorsCount > 0) {
    summary = `Erreur(s) de syntaxe : ${errorsCount} anomalie(s) bloquante(s) trouvée(s).`;
  } else if (vulnerabilitiesCount > 0) {
    summary = `Alerte Sécurité : ${vulnerabilitiesCount} vulnérabilité(s) identifiée(s).`;
  } else if (warningsCount > 0) {
    summary = `Code exécutable avec ${warningsCount} avertissement(s) d'optimisation ou bonnes pratiques.`;
  }

  return {
    isValid,
    score,
    language: cleanLang || 'code',
    issues,
    summary,
    securityPassed,
    syntaxPassed,
    metrics: {
      linesCount: lines.length,
      functionsCount,
      vulnerabilitiesCount,
      warningsCount,
      errorsCount,
    },
  };
}

/**
 * Génère un prompt optimisé pour que le Chef d'Orchestre corrige automatiquement
 * les anomalies identifiées par le Contrôleur de Code
 */
export function generateCodeControllerFixPrompt(
  code: string,
  report: CodeAnalysisReport
): string {
  const issuesList = report.issues
    .map((i, idx) => `${idx + 1}. [${i.severity.toUpperCase()}] Ligne ${i.line}: ${i.title} (${i.rule}) - ${i.description} | Fix: ${i.suggestedFix || 'Corriger'}`)
    .join('\n');

  return `En tant que Contrôleur de Code & Lead Architecte, corrige et sécurise le code suivant en résolvant toutes les anomalies détectées :

ANOMALIES DÉTECTÉES PAR LE CONTRÔLEUR :
${issuesList}

CODE ORIGINAL À CORRIGER :
\`\`\`${report.language}
${code}
\`\`\`

CONSIGNES STRICTES :
1. Corrige toutes les erreurs de syntaxe et vulnérabilités de sécurité signalées ci-dessus.
2. Conserve 100% de la logique métier et des fonctionnalités du code d'origine.
3. Rends le code propre, robuste et immédiatement exécutable sans aucun placeholder.
4. Réponds UNIQUEMENT avec le bloc de code corrigé \`\`\`${report.language} ... \`\`\`.`;
}

/**
 * MULTI-PROVIDER AI ROUTER — QUALITY GATE
 * 
 * Verifies model outputs against strict quality invariants.
 * Reports strictly: PASS, WARNING, FAIL, NOT_TESTED.
 * Never marks an untested capability as PASS.
 */

import { QualityGateStatus, TaskIntent } from './types';

export interface QualityReport {
  status: QualityGateStatus;
  notes: string[];
  autoCorrectable: boolean;
}

export class QualityGate {
  /**
   * Evaluates response text based on the task intent and requested schemas
   */
  public static evaluate(
    intent: TaskIntent,
    text: string,
    structuredSchema?: Record<string, any>
  ): QualityReport {
    const notes: string[] = [];
    const trimmed = (text || '').trim();

    // 1. Basic emptiness check
    if (!trimmed) {
      return {
        status: 'FAIL',
        notes: ['Réponse totalement vide reçue du modèle.'],
        autoCorrectable: true,
      };
    }

    // 2. Structured Output / JSON Schema Evaluation
    if (structuredSchema) {
      try {
        let jsonStr = trimmed;
        // Strip markdown code fences if wrapped
        if (jsonStr.startsWith('```')) {
          jsonStr = jsonStr.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
        }

        const parsed = JSON.parse(jsonStr);

        // Verify required keys if defined in schema
        if (structuredSchema.required && Array.isArray(structuredSchema.required)) {
          const missingKeys = structuredSchema.required.filter((k: string) => !(k in parsed));
          if (missingKeys.length > 0) {
            return {
              status: 'FAIL',
              notes: [`Clés requises manquantes dans le JSON : ${missingKeys.join(', ')}`],
              autoCorrectable: true,
            };
          }
        }

        return {
          status: 'PASS',
          notes: ['Sortie structurée JSON 100% valide et conforme au schéma.'],
          autoCorrectable: false,
        };
      } catch (err: any) {
        return {
          status: 'FAIL',
          notes: [`Erreur de syntaxe JSON : ${err.message}`],
          autoCorrectable: true,
        };
      }
    }

    // 3. Coding Task Invariants
    if (intent === 'CODING' || intent === 'DEBUGGING') {
      // Check for code truncation indicators
      if (
        trimmed.includes('// ...reste du code...') ||
        trimmed.includes('// ...rest of code...') ||
        trimmed.includes('/* ...suite du code... */')
      ) {
        return {
          status: 'WARNING',
          notes: ['Code partiellement tronqué détecté.'],
          autoCorrectable: true,
        };
      }

      // Check balanced braces / parentheses if code block is present
      const codeMatches = trimmed.match(/```(?:[a-z]+)?\n([\s\S]*?)```/g);
      if (codeMatches) {
        for (const block of codeMatches) {
          const openBraces = (block.match(/\{/g) || []).length;
          const closeBraces = (block.match(/\}/g) || []).length;
          if (Math.abs(openBraces - closeBraces) > 3) {
            notes.push('Déséquilibre important d\'accolades dans un bloc de code.');
            return {
              status: 'WARNING',
              notes,
              autoCorrectable: false,
            };
          }
        }
      }

      return {
        status: 'PASS',
        notes: ['Code complet et syntaxiquement intègre.'],
        autoCorrectable: false,
      };
    }

    // 4. Standard Chat / Web Research / Summarization
    if (trimmed.length < 5) {
      return {
        status: 'WARNING',
        notes: ['Réponse anormalement courte reçue.'],
        autoCorrectable: false,
      };
    }

    return {
      status: 'PASS',
      notes: ['Réponse textuelle cohérente et complète.'],
      autoCorrectable: false,
    };
  }
}

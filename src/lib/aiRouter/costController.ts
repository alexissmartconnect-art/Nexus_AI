/**
 * MULTI-PROVIDER AI ROUTER — COST CONTROLLER & TOKEN ACCOUNTING
 * 
 * Strictly distinguishes ACTUAL_COST from ESTIMATED_COST, and MEASURED tokens
 * from ESTIMATED tokens. Enforces session budgets and free-tier priority.
 */

import { CostAccountingType, TokenAccountingType, ModelMetadata } from './types';

export interface CostEstimate {
  estimatedCostEur: number;
  costType: CostAccountingType;
  isFreeTier: boolean;
  inputTokens: number;
  outputTokens: number;
  tokenAccounting: TokenAccountingType;
}

export class CostController {
  private static sessionTotalCostEur = 0;
  private static sessionTokens = 0;

  /**
   * Calculates estimated cost based on published rates.
   * Marked explicitly as ESTIMATED_COST.
   */
  public static calculateEstimate(
    model: ModelMetadata,
    inputTokens: number,
    outputTokens: number
  ): CostEstimate {
    if (model.pricing.isVerifiedFree || (model.pricing.promptPerMillionEur === 0 && model.pricing.completionPerMillionEur === 0)) {
      return {
        estimatedCostEur: 0,
        costType: 'ESTIMATED_COST',
        isFreeTier: true,
        inputTokens,
        outputTokens,
        tokenAccounting: 'ESTIMATED',
      };
    }

    const inputCost = (inputTokens / 1_000_000) * model.pricing.promptPerMillionEur;
    const outputCost = (outputTokens / 1_000_000) * model.pricing.completionPerMillionEur;
    const total = Math.max(0, inputCost + outputCost);

    return {
      estimatedCostEur: Number(total.toFixed(6)),
      costType: 'ESTIMATED_COST',
      isFreeTier: false,
      inputTokens,
      outputTokens,
      tokenAccounting: 'ESTIMATED',
    };
  }

  /**
   * Records real usage if reported by the provider.
   * If actual tokens/cost are provided, marks them as ACTUAL_COST and MEASURED.
   */
  public static recordUsage(
    model: ModelMetadata,
    measuredInputTokens?: number,
    measuredOutputTokens?: number,
    actualCostReportedEur?: number
  ): {
    tokens: { input: number; output: number; total: number; accounting: TokenAccountingType };
    cost: { amountEur: number; type: CostAccountingType };
  } {
    const isMeasured = typeof measuredInputTokens === 'number' && typeof measuredOutputTokens === 'number';
    const inTok = measuredInputTokens || 0;
    const outTok = measuredOutputTokens || 0;
    const totalTok = inTok + outTok;

    let finalCost = 0;
    let costType: CostAccountingType = 'ESTIMATED_COST';

    if (model.pricing.isVerifiedFree) {
      finalCost = 0;
      costType = 'ACTUAL_COST';
    } else if (typeof actualCostReportedEur === 'number' && actualCostReportedEur >= 0) {
      finalCost = actualCostReportedEur;
      costType = 'ACTUAL_COST';
    } else {
      const estimate = this.calculateEstimate(model, inTok, outTok);
      finalCost = estimate.estimatedCostEur;
      costType = 'ESTIMATED_COST';
    }

    this.sessionTotalCostEur += finalCost;
    this.sessionTokens += totalTok;

    return {
      tokens: {
        input: inTok,
        output: outTok,
        total: totalTok,
        accounting: isMeasured ? 'MEASURED' : 'ESTIMATED',
      },
      cost: {
        amountEur: Number(finalCost.toFixed(6)),
        type: costType,
      },
    };
  }

  /**
   * Session metrics
   */
  public static getSessionStats(): { sessionTotalCostEur: number; sessionTokens: number } {
    return {
      sessionTotalCostEur: Number(this.sessionTotalCostEur.toFixed(5)),
      sessionTokens: this.sessionTokens,
    };
  }

  /**
   * Check if request exceeds maximum budget ceiling (e.g. 0.20€ for single request)
   */
  public static checkBudgetCeiling(estimatedCostEur: number, maxCeilingEur = 0.50): boolean {
    return estimatedCostEur <= maxCeilingEur;
  }
}

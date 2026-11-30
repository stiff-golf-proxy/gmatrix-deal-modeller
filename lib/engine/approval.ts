/** Approval rules (§3): a deal needs Admin or Management approval if it breaches any configured limit. */

import type { ScenarioResult } from './types';

export interface ApprovalRules {
  /** Minimum gross margin, % (e.g. 30). null = no floor. */
  minGrossMarginPct: number | null;
  /** Maximum peak cash requirement, rand. null = no limit. */
  maxPeakCash: number | null;
  /** Total contract value above which approval is needed, rand. null = no threshold. */
  tcvThreshold: number | null;
}

export interface ApprovalReason {
  rule: 'MARGIN_FLOOR' | 'PEAK_CASH' | 'TCV_THRESHOLD';
  message: string;
  actual: number;
  limit: number;
}

export interface ApprovalCheck {
  required: boolean;
  reasons: ApprovalReason[];
}

export function checkApproval(result: ScenarioResult, rules: ApprovalRules): ApprovalCheck {
  const reasons: ApprovalReason[] = [];
  const margin = result.grossMargin.total;
  if (rules.minGrossMarginPct !== null) {
    const actual = margin === null ? 0 : margin * 100;
    if (actual < rules.minGrossMarginPct - 1e-9) {
      reasons.push({
        rule: 'MARGIN_FLOOR',
        message: `Gross margin ${actual.toFixed(1)}% is below the ${rules.minGrossMarginPct}% floor.`,
        actual,
        limit: rules.minGrossMarginPct,
      });
    }
  }
  if (rules.maxPeakCash !== null && result.peakCashRequirement > rules.maxPeakCash + 1e-6) {
    reasons.push({
      rule: 'PEAK_CASH',
      message: 'Peak cash need exceeds the limit.',
      actual: result.peakCashRequirement,
      limit: rules.maxPeakCash,
    });
  }
  if (rules.tcvThreshold !== null && result.tcv > rules.tcvThreshold + 1e-6) {
    reasons.push({
      rule: 'TCV_THRESHOLD',
      message: 'Total contract value exceeds the approval threshold.',
      actual: result.tcv,
      limit: rules.tcvThreshold,
    });
  }
  return { required: reasons.length > 0, reasons };
}

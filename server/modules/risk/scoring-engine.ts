import crypto from 'node:crypto';
import type { RiskDecision, RiskLevel } from '../../../src/shared/schemas/risk-desk.ts';
import type {
  RiskAssessmentRecord,
  RiskRuleRecord,
  RiskSignalRecord,
  RuleCategory,
  RuleExecutionRecord,
  SystemSettingsRecord,
  TransactionFeatures,
} from '../risk-desk/domain.ts';
import { evaluateRules } from './rule-evaluator.ts';

export interface ScoringStrategy {
  readonly name: string;
  score(
    features: TransactionFeatures,
    rules: RiskRuleRecord[],
    settings: SystemSettingsRecord,
  ): {
    assessment: RiskAssessmentRecord;
    executions: RuleExecutionRecord[];
  };
}

/**
 * Category caps prevent double-counting correlated signals (e.g., two device
 * rules firing together contribute max 100% of strongest + 50% of secondary).
 */
const CATEGORY_MAX_CONTRIBUTION: Record<RuleCategory, number> = {
  AMOUNT: 35,
  DEVICE: 30,
  LOCATION: 30,
  VELOCITY: 30,
  IP: 25,
  BEHAVIOR: 30,
};

export function classifyRisk(
  score: number,
  settings: Pick<SystemSettingsRecord, 'low_threshold_max' | 'medium_threshold_max'>,
): { risk_level: RiskLevel; decision: RiskDecision } {
  if (score <= settings.low_threshold_max) {
    return { risk_level: 'LOW', decision: 'ALLOW' };
  }
  if (score <= settings.medium_threshold_max) {
    return { risk_level: 'MEDIUM', decision: 'REVIEW' };
  }
  return { risk_level: 'HIGH', decision: 'BLOCK' };
}

/**
 * Phase 4 & 5: Deterministic Weighted Additive Scoring Strategy with
 * category-level correlation damping and full explainability output.
 */
export class WeightedCorrelationAwareStrategy implements ScoringStrategy {
  public readonly name = 'WEIGHTED_CORRELATION_AWARE_V1';

  score(
    features: TransactionFeatures,
    rules: RiskRuleRecord[],
    settings: SystemSettingsRecord,
  ): { assessment: RiskAssessmentRecord; executions: RuleExecutionRecord[] } {
    const assessmentId = crypto.randomUUID();
    const now = new Date().toISOString();
    const evaluations = evaluateRules(rules, features);

    const categoryTotals = new Map<RuleCategory, number>();
    const signals: RiskSignalRecord[] = [];
    const executions: RuleExecutionRecord[] = [];
    let rawSum = 0;

    for (const evaluation of evaluations) {
      const { rule, matched, reason } = evaluation;
      let applied = 0;
      let dedupNote: string | null = null;

      if (matched) {
        const raw = rule.risk_contribution;
        rawSum += raw;
        const alreadyApplied = categoryTotals.get(rule.category) ?? 0;
        const cap = CATEGORY_MAX_CONTRIBUTION[rule.category];

        if (alreadyApplied === 0) {
          applied = Math.min(raw, cap);
        } else {
          const damped = Math.round(raw * 0.5);
          applied = Math.max(0, Math.min(damped, cap - alreadyApplied));
          dedupNote = `Correlated ${rule.category} signal damped (raw +${raw} → +${applied}, cap ${cap}).`;
        }

        categoryTotals.set(rule.category, alreadyApplied + applied);

        signals.push({
          id: crypto.randomUUID(),
          assessment_id: assessmentId,
          rule_id: rule.id,
          rule_name: rule.name,
          category: rule.category,
          raw_contribution: raw,
          applied_contribution: applied,
          deduplication_note: dedupNote,
          explanation: reason,
        });
      }

      executions.push({
        id: crypto.randomUUID(),
        transaction_id: features.transaction_id,
        assessment_id: assessmentId,
        rule_id: rule.id,
        rule_name: rule.name,
        rule_version: rule.version,
        category: rule.category,
        matched,
        raw_contribution: matched ? rule.risk_contribution : 0,
        applied_contribution: applied,
        reason,
        executed_at: now,
      });
    }

    const totalApplied = signals.reduce((sum, s) => sum + s.applied_contribution, 0);
    const clampedScore = Math.max(0, Math.min(100, Math.round(totalApplied)));
    const { risk_level, decision } = classifyRisk(clampedScore, settings);

    const explanation =
      signals.length === 0
        ? `No risk rules triggered. Aggregate score ${clampedScore}/100 falls within ALLOW threshold (0–${settings.low_threshold_max}).`
        : `Triggered ${signals.length} rule(s): ${signals
            .map((s) => `${s.rule_name} (+${s.applied_contribution})`)
            .join(', ')}. Clamped aggregate score ${clampedScore}/100 → ${decision} (${risk_level} risk).`;

    const assessment: RiskAssessmentRecord = {
      id: assessmentId,
      transaction_id: features.transaction_id,
      score: clampedScore,
      raw_sum: rawSum,
      risk_level,
      decision,
      strategy: this.name,
      explanation,
      thresholds_snapshot: {
        low_max: settings.low_threshold_max,
        medium_max: settings.medium_threshold_max,
      },
      features,
      signals,
      evaluated_rules_count: evaluations.length,
      triggered_rules_count: signals.length,
      assessed_at: now,
    };

    return { assessment, executions };
  }
}

export class RiskEvaluatorFactory {
  static createDefault(): ScoringStrategy {
    return new WeightedCorrelationAwareStrategy();
  }
}

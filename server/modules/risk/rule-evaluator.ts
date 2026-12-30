import type {
  RuleConditionGroup,
  RuleConditionLeaf,
} from '../../../src/shared/schemas/risk-desk.ts';
import type { RiskRuleRecord, TransactionFeatures } from '../risk-desk/domain.ts';

export interface RuleEvaluationResult {
  rule: RiskRuleRecord;
  matched: boolean;
  reason: string;
}

/**
 * Phase 3: Specification pattern evaluator for leaf predicates.
 */
export function evaluateLeafCondition(
  leaf: RuleConditionLeaf,
  features: TransactionFeatures,
): { matched: boolean; detail: string } {
  const actual = features[leaf.field];
  const expected = leaf.value;

  let matched = false;
  switch (leaf.operator) {
    case 'GT':
      matched = typeof actual === 'number' && typeof expected === 'number' && actual > expected;
      break;
    case 'GTE':
      matched = typeof actual === 'number' && typeof expected === 'number' && actual >= expected;
      break;
    case 'LT':
      matched = typeof actual === 'number' && typeof expected === 'number' && actual < expected;
      break;
    case 'LTE':
      matched = typeof actual === 'number' && typeof expected === 'number' && actual <= expected;
      break;
    case 'EQ':
      matched = String(actual).toLowerCase() === String(expected).toLowerCase();
      break;
    case 'NEQ':
      matched = String(actual).toLowerCase() !== String(expected).toLowerCase();
      break;
    case 'IN':
      matched =
        Array.isArray(expected) &&
        expected.map((v) => v.toLowerCase()).includes(String(actual).toLowerCase());
      break;
    case 'CONTAINS':
      matched = String(actual).toLowerCase().includes(String(expected).toLowerCase());
      break;
  }

  const formattedExpected = Array.isArray(expected) ? `[${expected.join(', ')}]` : String(expected);
  return {
    matched,
    detail: `${leaf.field}=${String(actual)} ${leaf.operator} ${formattedExpected}`,
  };
}

/**
 * Evaluates a composable AND / OR condition group against a feature vector.
 */
export function evaluateConditionGroup(
  group: RuleConditionGroup,
  features: TransactionFeatures,
): { matched: boolean; reason: string } {
  const results = group.conditions.map((leaf) => evaluateLeafCondition(leaf, features));
  const matched =
    group.logic === 'AND'
      ? results.every((r) => r.matched)
      : results.some((r) => r.matched);
  const relevantDetails = matched
    ? results.filter((r) => r.matched).map((r) => r.detail)
    : results.map((r) => r.detail);
  return {
    matched,
    reason: relevantDetails.join(` ${group.logic} `),
  };
}

export function evaluateRules(
  rules: RiskRuleRecord[],
  features: TransactionFeatures,
): RuleEvaluationResult[] {
  const activeRules = [...rules]
    .filter((r) => r.enabled && !r.archived)
    .sort((a, b) => a.priority - b.priority);

  return activeRules.map((rule) => {
    const result = evaluateConditionGroup(rule.condition_group, features);
    return {
      rule,
      matched: result.matched,
      reason: result.matched
        ? `Matched (${rule.name}): ${result.reason}`
        : `Not matched: ${result.reason}`,
    };
  });
}

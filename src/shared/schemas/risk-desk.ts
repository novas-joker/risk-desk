import { z } from 'zod';

export const USER_ROLES = [
  'ADMIN',
  'RISK_MANAGER',
  'RISK_ANALYST',
  'AUDITOR',
  'VIEWER',
] as const;

export const DECISIONS = ['ALLOW', 'REVIEW', 'BLOCK'] as const;

export const RISK_LEVELS = ['LOW', 'MEDIUM', 'HIGH'] as const;

export const INVESTIGATION_STATUSES = [
  'OPEN',
  'IN_PROGRESS',
  'ESCALATED',
  'RESOLVED',
  'CLOSED',
] as const;

export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;

export const REVIEW_DECISIONS = [
  'APPROVE',
  'REJECT',
  'REQUEST_VERIFICATION',
] as const;

export const CONFIRMED_LABELS = ['FRAUD', 'LEGITIMATE', 'UNKNOWN'] as const;

export const RULE_OPERATORS = [
  'GT',
  'GTE',
  'LT',
  'LTE',
  'EQ',
  'NEQ',
  'IN',
  'CONTAINS',
] as const;

export const RULE_FIELDS = [
  'amount',
  'amount_ratio_to_avg',
  'amount_zscore',
  'device_is_new',
  'device_linked_accounts',
  'location_deviation_detected',
  'impossible_travel_speed_kmh',
  'distance_from_last_km',
  'transaction_count_10m',
  'transaction_count_1h',
  'ip_is_proxy',
  'ip_is_vpn',
  'ip_is_malicious',
  'ip_risk_flag',
  'ip_reputation_score',
  'channel',
  'transaction_type',
  'currency',
  'customer_account_tier',
] as const;

export type UserRole = (typeof USER_ROLES)[number];
export type RiskDecision = (typeof DECISIONS)[number];
export type RiskLevel = (typeof RISK_LEVELS)[number];
export type InvestigationStatus = (typeof INVESTIGATION_STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type ReviewAction = (typeof REVIEW_DECISIONS)[number];
export type ConfirmedLabel = (typeof CONFIRMED_LABELS)[number];
export type RuleOperator = (typeof RULE_OPERATORS)[number];
export type RuleField = (typeof RULE_FIELDS)[number];

export const ruleConditionLeafSchema = z.object({
  field: z.enum(RULE_FIELDS),
  operator: z.enum(RULE_OPERATORS),
  value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]),
});

export const ruleConditionGroupSchema = z.object({
  logic: z.enum(['AND', 'OR']).default('AND'),
  conditions: z.array(ruleConditionLeafSchema).min(1).max(10),
});

export type RuleConditionLeaf = z.infer<typeof ruleConditionLeafSchema>;
export type RuleConditionGroup = z.infer<typeof ruleConditionGroupSchema>;

export const createRuleSchema = z.object({
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().min(5).max(500),
  category: z.enum(['AMOUNT', 'DEVICE', 'LOCATION', 'VELOCITY', 'IP', 'BEHAVIOR']),
  priority: z.number().int().min(1).max(1000).default(100),
  risk_contribution: z.number().int().min(1).max(100),
  enabled: z.boolean().default(true),
  condition_group: ruleConditionGroupSchema,
});

export const updateRuleSchema = createRuleSchema.partial().extend({
  change_reason: z.string().trim().max(300).optional(),
});

export const createInvestigationSchema = z.object({
  title: z.string().trim().min(4).max(160),
  summary: z.string().trim().min(8).max(1500),
  priority: z.enum(PRIORITIES).default('MEDIUM'),
  assigned_to: z.string().trim().min(2).max(128).nullable().optional(),
  transaction_ids: z.array(z.string().trim().min(1)).default([]),
  customer_id: z.string().trim().nullable().optional(),
});

export const updateInvestigationSchema = z.object({
  title: z.string().trim().min(4).max(160).optional(),
  summary: z.string().trim().min(8).max(1500).optional(),
  status: z.enum(INVESTIGATION_STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  assigned_to: z.string().trim().min(2).max(128).nullable().optional(),
  escalation_reason: z.string().trim().max(500).optional(),
  resolution_notes: z.string().trim().max(1000).optional(),
});

export const addInvestigationNoteSchema = z.object({
  author: z.string().trim().min(2).max(128).optional(),
  content: z.string().trim().min(2).max(2000),
});

export const addInvestigationEvidenceSchema = z.object({
  label: z.string().trim().min(2).max(160),
  evidence_type: z.enum(['DOCUMENT', 'SCREENSHOT', 'LOG_EXTRACT', 'EXTERNAL_REPORT', 'REFERENCE']),
  reference_url: z.string().trim().max(500).optional(),
  summary: z.string().trim().min(4).max(1000),
});

export const reviewDecisionSchema = z.object({
  action: z.enum(REVIEW_DECISIONS),
  reason: z.string().trim().min(5, 'Analyst reason must be at least 5 characters').max(1000),
  confirmed_label: z.enum(CONFIRMED_LABELS).default('UNKNOWN'),
  analyst: z.string().trim().min(2).max(128).optional(),
});

export const updateSettingsSchema = z.object({
  low_threshold_max: z.number().int().min(5).max(60),
  medium_threshold_max: z.number().int().min(30).max(95),
  velocity_10m_threshold: z.number().int().min(1).max(100),
  amount_anomaly_multiplier: z.number().min(1.5).max(25),
  single_transaction_limit: z.number().min(1000).max(100_000_000),
  review_sla_hours: z.number().int().min(1).max(168),
  block_requires_policy_approval: z.boolean(),
  notify_on_block: z.boolean(),
  notify_on_escalation: z.boolean(),
  notify_on_sla_breach: z.boolean(),
});

export const createUserSchema = z.object({
  full_name: z.string().trim().min(2).max(128),
  email: z.string().trim().email().max(255),
  role: z.enum(USER_ROLES),
  department: z.string().trim().min(2).max(128).default('Risk Operations'),
  password: z.string().min(8).max(128).optional(),
});

export const updateUserSchema = z.object({
  role: z.enum(USER_ROLES).optional(),
  active: z.boolean().optional(),
  department: z.string().trim().min(2).max(128).optional(),
});

export type CreateRuleInput = z.infer<typeof createRuleSchema>;
export type UpdateRuleInput = z.infer<typeof updateRuleSchema>;
export type CreateInvestigationInput = z.infer<typeof createInvestigationSchema>;
export type UpdateInvestigationInput = z.infer<typeof updateInvestigationSchema>;
export type ReviewDecisionInput = z.infer<typeof reviewDecisionSchema>;
export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;

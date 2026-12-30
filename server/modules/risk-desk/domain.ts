import type {
  AccountTier,
  DeviceType,
  PaymentInstrument,
  TransactionChannel,
  TransactionLocation,
  TransactionType,
} from '../../../src/shared/schemas/transaction.ts';
import type {
  ConfirmedLabel,
  InvestigationStatus,
  Priority,
  ReviewAction,
  RiskDecision,
  RiskLevel,
  RuleConditionGroup,
  UserRole,
} from '../../../src/shared/schemas/risk-desk.ts';

export type RuleCategory = 'AMOUNT' | 'DEVICE' | 'LOCATION' | 'VELOCITY' | 'IP' | 'BEHAVIOR';

export interface UserRecord {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  department: string;
  password_hash: string;
  active: boolean;
  created_at: string;
  last_login_at: string | null;
}

export interface CustomerRecord {
  id: string;
  external_id: string;
  full_name: string;
  email: string;
  account_tier: AccountTier;
  country_code: string;
  created_at: string;
  last_seen_at: string;
}

export interface DeviceRecord {
  id: string;
  fingerprint_hash: string;
  device_type: DeviceType;
  operating_system: string;
  browser: string;
  reputation_score: number;
  is_suspicious: boolean;
  first_seen_at: string;
  last_seen_at: string;
}

export interface IpAddressRecord {
  id: string;
  ip_address: string;
  country_code: string;
  city: string;
  asn: string | null;
  isp: string | null;
  is_proxy: boolean;
  is_vpn: boolean;
  is_malicious: boolean;
  reputation_score: number;
  provider_source: 'INTERNAL_REGISTRY' | 'FALLBACK_GEO';
  first_seen_at: string;
  last_seen_at: string;
}

export interface TransactionFeatures {
  transaction_id: string;
  amount: number;
  customer_tx_count: number;
  customer_avg_amount: number;
  customer_std_amount: number;
  amount_ratio_to_avg: number;
  amount_zscore: number;
  device_is_new: boolean;
  device_linked_accounts: number;
  location_deviation_detected: boolean;
  distance_from_last_km: number;
  hours_since_last_tx: number | null;
  impossible_travel_speed_kmh: number;
  transaction_count_10m: number;
  transaction_count_1h: number;
  transaction_amount_1h: number;
  ip_is_proxy: boolean;
  ip_is_vpn: boolean;
  ip_is_malicious: boolean;
  ip_risk_flag: boolean;
  ip_reputation_score: number;
  channel: TransactionChannel;
  transaction_type: TransactionType;
  currency: string;
  customer_account_tier: AccountTier;
  extracted_at: string;
}

export interface RiskRuleRecord {
  id: string;
  name: string;
  description: string;
  category: RuleCategory;
  priority: number;
  risk_contribution: number;
  enabled: boolean;
  archived: boolean;
  version: number;
  condition_group: RuleConditionGroup;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface RiskRuleVersionRecord {
  id: string;
  rule_id: string;
  version: number;
  name: string;
  risk_contribution: number;
  enabled: boolean;
  condition_group: RuleConditionGroup;
  change_reason: string;
  changed_by: string;
  created_at: string;
}

export interface RuleExecutionRecord {
  id: string;
  transaction_id: string;
  assessment_id: string;
  rule_id: string;
  rule_name: string;
  rule_version: number;
  category: RuleCategory;
  matched: boolean;
  raw_contribution: number;
  applied_contribution: number;
  reason: string;
  executed_at: string;
}

export interface RiskSignalRecord {
  id: string;
  assessment_id: string;
  rule_id: string;
  rule_name: string;
  category: RuleCategory;
  raw_contribution: number;
  applied_contribution: number;
  deduplication_note: string | null;
  explanation: string;
}

export interface RiskAssessmentRecord {
  id: string;
  transaction_id: string;
  score: number;
  raw_sum: number;
  risk_level: RiskLevel;
  decision: RiskDecision;
  strategy: string;
  explanation: string;
  thresholds_snapshot: {
    low_max: number;
    medium_max: number;
  };
  features: TransactionFeatures;
  signals: RiskSignalRecord[];
  evaluated_rules_count: number;
  triggered_rules_count: number;
  assessed_at: string;
}

export type TransactionEventType =
  | 'TRANSACTION_RECEIVED'
  | 'SCHEMA_VALIDATED'
  | 'ENTITY_LINKED'
  | 'FEATURES_EXTRACTED'
  | 'RISK_ASSESSED'
  | 'DECISION_RECORDED'
  | 'REVIEW_QUEUED'
  | 'REVIEW_COMPLETED'
  | 'INVESTIGATION_LINKED'
  | 'IDEMPOTENT_REPLAY';

export interface TransactionEventRecord {
  id: string;
  transaction_id: string;
  event_type: TransactionEventType;
  actor: string;
  description: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface IdempotencyRecord {
  key: string;
  request_hash: string;
  transaction_id: string;
  created_at: string;
}

export interface TransactionRecord {
  id: string;
  external_reference: string | null;
  idempotency_key: string | null;
  customer_id: string;
  device_id: string | null;
  ip_address_id: string | null;
  amount: number;
  currency: string;
  transaction_type: TransactionType;
  channel: TransactionChannel;
  merchant_name: string;
  merchant_category: string;
  payment_instrument: PaymentInstrument;
  location: TransactionLocation;
  metadata: Record<string, unknown>;
  status: 'RECEIVED' | 'VALIDATED' | 'ASSESSED';
  risk_score: number;
  risk_level: RiskLevel;
  decision: RiskDecision;
  latest_assessment_id: string;
  occurred_at: string;
  created_at: string;
  updated_at: string;
}

export interface InvestigationNoteRecord {
  id: string;
  investigation_id: string;
  author: string;
  content: string;
  created_at: string;
}

export interface InvestigationEvidenceRecord {
  id: string;
  investigation_id: string;
  label: string;
  evidence_type: 'DOCUMENT' | 'SCREENSHOT' | 'LOG_EXTRACT' | 'EXTERNAL_REPORT' | 'REFERENCE';
  reference_url: string | null;
  summary: string;
  added_by: string;
  created_at: string;
}

export interface InvestigationTimelineEntry {
  id: string;
  event: string;
  actor: string;
  created_at: string;
}

export interface InvestigationRecord {
  id: string;
  case_number: string;
  title: string;
  summary: string;
  status: InvestigationStatus;
  priority: Priority;
  assigned_to: string | null;
  customer_id: string | null;
  transaction_ids: string[];
  escalation_reason: string | null;
  resolution_notes: string | null;
  notes: InvestigationNoteRecord[];
  evidence: InvestigationEvidenceRecord[];
  timeline: InvestigationTimelineEntry[];
  created_by: string;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
}

export interface ReviewQueueItemRecord {
  id: string;
  transaction_id: string;
  priority: Priority;
  status: 'PENDING' | 'COMPLETED';
  assigned_to: string | null;
  sla_due_at: string;
  created_at: string;
  updated_at: string;
}

export interface ReviewDecisionRecord {
  id: string;
  transaction_id: string;
  action: ReviewAction;
  previous_decision: RiskDecision;
  resulting_decision: RiskDecision;
  confirmed_label: ConfirmedLabel;
  reason: string;
  analyst: string;
  created_at: string;
}

export interface AuditLogRecord {
  id: string;
  actor: string;
  actor_role: UserRole;
  action: string;
  resource_type: string;
  resource_id: string;
  previous_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  created_at: string;
}

export interface SystemSettingsRecord {
  low_threshold_max: number;
  medium_threshold_max: number;
  velocity_10m_threshold: number;
  amount_anomaly_multiplier: number;
  single_transaction_limit: number;
  review_sla_hours: number;
  block_requires_policy_approval: boolean;
  notify_on_block: boolean;
  notify_on_escalation: boolean;
  notify_on_sla_breach: boolean;
  updated_by: string;
  updated_at: string;
}

export interface TransactionSummaryView {
  id: string;
  external_reference: string | null;
  customer_id: string;
  customer_name: string;
  customer_external_id: string;
  amount: number;
  currency: string;
  transaction_type: TransactionType;
  channel: TransactionChannel;
  merchant_name: string;
  merchant_category: string;
  country_code: string;
  city: string;
  instrument_label: string;
  status: TransactionRecord['status'];
  risk_score: number;
  risk_level: RiskLevel;
  decision: RiskDecision;
  triggered_rules_count: number;
  occurred_at: string;
  created_at: string;
}

export interface TransactionDetailView {
  transaction: TransactionRecord;
  customer: CustomerRecord;
  device: DeviceRecord | null;
  ip_address: IpAddressRecord | null;
  risk_assessment: RiskAssessmentRecord;
  assessment_history: RiskAssessmentRecord[];
  rule_executions: RuleExecutionRecord[];
  events: TransactionEventRecord[];
  review_item: ReviewQueueItemRecord | null;
  review_decisions: ReviewDecisionRecord[];
  linked_investigations: Array<{ id: string; case_number: string; title: string; status: InvestigationStatus }>;
}

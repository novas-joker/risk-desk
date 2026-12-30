import type { IngestTransactionInput } from '../shared/schemas/transaction.ts';
import type {
  CreateInvestigationInput,
  CreateRuleInput,
  CreateUserInput,
  InvestigationStatus,
  Priority,
  ReviewDecisionInput,
  RiskDecision,
  RiskLevel,
  RuleConditionGroup,
  UpdateInvestigationInput,
  UpdateRuleInput,
  UpdateSettingsInput,
  UserRole,
} from '../shared/schemas/risk-desk.ts';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';

const ACTOR_STORAGE_KEY = 'risk_desk_active_actor';

export interface ActiveActor {
  name: string;
  role: UserRole;
}

export function getActiveActor(): ActiveActor {
  try {
    const raw = localStorage.getItem(ACTOR_STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as ActiveActor;
    }
  } catch {
    // ignore storage failures
  }
  return { name: 'Marcus Vance', role: 'RISK_MANAGER' };
}

export function setActiveActor(actor: ActiveActor): void {
  try {
    localStorage.setItem(ACTOR_STORAGE_KEY, JSON.stringify(actor));
  } catch {
    // ignore storage failures
  }
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Array<{ path: string; message: string }>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Array<{ path: string; message: string }>,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<{ data: T; headers: Headers; status: number }> {
  const actor = getActiveActor();
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Actor-Name', actor.name);
  headers.set('X-Actor-Role', actor.role);

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const errObj = payload?.error;
    throw new ApiClientError(
      response.status,
      errObj?.code || `HTTP_${response.status}`,
      errObj?.message || `Request failed with status ${response.status}`,
      errObj?.details,
    );
  }

  return { data: payload as T, headers: response.headers, status: response.status };
}

export interface TransactionSummary {
  id: string;
  external_reference: string | null;
  customer_id: string;
  customer_name: string;
  customer_external_id: string;
  amount: number;
  currency: string;
  transaction_type: string;
  channel: string;
  merchant_name: string;
  merchant_category: string;
  country_code: string;
  city: string;
  instrument_label: string;
  status: string;
  risk_score: number;
  risk_level: RiskLevel;
  decision: RiskDecision;
  triggered_rules_count: number;
  occurred_at: string;
  created_at: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface TransactionDetailResponse {
  idempotency_replayed?: boolean;
  transaction: {
    id: string;
    external_reference: string | null;
    idempotency_key: string | null;
    customer_id: string;
    device_id: string | null;
    ip_address_id: string | null;
    amount: number;
    currency: string;
    transaction_type: string;
    channel: string;
    merchant_name: string;
    merchant_category: string;
    payment_instrument: {
      type: string;
      network_or_bank: string;
      last4: string;
      token_reference?: string;
      card_brand?: string;
    };
    location: {
      country_code: string;
      city: string;
      region?: string;
      latitude?: number;
      longitude?: number;
    };
    metadata: Record<string, unknown>;
    status: string;
    risk_score: number;
    risk_level: RiskLevel;
    decision: RiskDecision;
    occurred_at: string;
    created_at: string;
    updated_at: string;
  };
  customer: {
    id: string;
    external_id: string;
    full_name: string;
    email: string;
    account_tier: string;
    country_code: string;
    created_at: string;
    last_seen_at: string;
  };
  device: {
    id: string;
    fingerprint_hash: string;
    device_type: string;
    operating_system: string;
    browser: string;
    reputation_score: number;
    is_suspicious: boolean;
    first_seen_at: string;
    last_seen_at: string;
  } | null;
  ip_address: {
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
    provider_source: string;
  } | null;
  risk_assessment: {
    id: string;
    score: number;
    raw_sum: number;
    risk_level: RiskLevel;
    decision: RiskDecision;
    strategy: string;
    explanation: string;
    thresholds_snapshot: { low_max: number; medium_max: number };
    features: Record<string, unknown>;
    signals: Array<{
      id: string;
      rule_id: string;
      rule_name: string;
      category: string;
      raw_contribution: number;
      applied_contribution: number;
      deduplication_note: string | null;
      explanation: string;
    }>;
    evaluated_rules_count: number;
    triggered_rules_count: number;
    assessed_at: string;
  };
  rule_executions: Array<{
    id: string;
    rule_id: string;
    rule_name: string;
    rule_version: number;
    category: string;
    matched: boolean;
    raw_contribution: number;
    applied_contribution: number;
    reason: string;
    executed_at: string;
  }>;
  events: Array<{
    id: string;
    event_type: string;
    actor: string;
    description: string;
    created_at: string;
  }>;
  review_item: {
    id: string;
    priority: Priority;
    status: 'PENDING' | 'COMPLETED';
    assigned_to: string | null;
    sla_due_at: string;
  } | null;
  review_decisions: Array<{
    id: string;
    action: string;
    previous_decision: RiskDecision;
    resulting_decision: RiskDecision;
    confirmed_label: string;
    reason: string;
    analyst: string;
    created_at: string;
  }>;
  linked_investigations: Array<{
    id: string;
    case_number: string;
    title: string;
    status: InvestigationStatus;
  }>;
}

export interface InvestigationItem {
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
  notes: Array<{ id: string; author: string; content: string; created_at: string }>;
  evidence: Array<{
    id: string;
    label: string;
    evidence_type: string;
    reference_url: string | null;
    summary: string;
    added_by: string;
    created_at: string;
  }>;
  timeline: Array<{ id: string; event: string; actor: string; created_at: string }>;
  created_by: string;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
}

export interface RuleItem {
  id: string;
  name: string;
  description: string;
  category: 'AMOUNT' | 'DEVICE' | 'LOCATION' | 'VELOCITY' | 'IP' | 'BEHAVIOR';
  priority: number;
  risk_contribution: number;
  enabled: boolean;
  archived: boolean;
  version: number;
  condition_group: RuleConditionGroup;
  execution_count: number;
  trigger_count: number;
  hit_rate: number;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface OverviewAnalytics {
  total_transactions: number;
  approved_count: number;
  flagged_count: number;
  blocked_count: number;
  total_volume_usd: number;
  financial_exposure_usd: number;
  flagged_or_blocked_rate: number;
  approval_rate: number;
  open_investigations: number;
  pending_reviews: number;
  daily_series: Array<{ date: string; allow: number; review: number; block: number; volume_usd: number }>;
  risk_distribution: Array<{ bucket: string; count: number; tier: string }>;
  recent_suspicious: TransactionSummary[];
  recent_investigations: InvestigationItem[];
}

export interface HealthResponse {
  status: string;
  service: string;
  timestamp: string;
  components: {
    api: { status: string; runtime: string };
    database: { status: string; mode: string; external_postgres: string };
    redis: { status: string; external_redis: string };
    kafka: { status: string; topics_count: number; dlq_count: number; external_kafka: string };
  };
}

export const api = {
  getHealth: () => request<HealthResponse>('/health').then((r) => r.data),
  getEventsStatus: () =>
    request<{
      topics: Array<{
        topic: string;
        published_count: number;
        delivered_count: number;
        dlq_count: number;
        consumer_lag: number;
        last_event_at: string | null;
      }>;
      recent_events: Array<{
        event_id: string;
        topic: string;
        key: string;
        published_at: string;
        status: string;
      }>;
      dead_letter_queue: unknown[];
    }>('/events/status').then((r) => r.data),

  getOverview: () => request<OverviewAnalytics>('/analytics/overview').then((r) => r.data),
  getFraudAnalytics: () =>
    request<{
      overview: OverviewAnalytics;
      labeled_sample_count: number;
      confusion_matrix: { tp: number; fp: number; tn: number; fn: number };
      precision_pct: number | null;
      recall_pct: number | null;
      f1_score_pct: number | null;
      false_positive_rate_pct: number | null;
      false_negative_rate_pct: number | null;
      confirmed_fraud_exposure_usd: number;
      rule_effectiveness: Array<{
        rule_id: string;
        name: string;
        category: string;
        enabled: boolean;
        execution_count: number;
        trigger_count: number;
        hit_rate: number;
        risk_contribution: number;
      }>;
      analyst_performance: Array<{
        analyst: string;
        total_reviews: number;
        approved: number;
        rejected: number;
        verification_requested: number;
      }>;
    }>('/analytics/fraud-trends').then((r) => r.data),

  listTransactions: (params: Record<string, string | number | undefined>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    }
    return request<PaginatedResponse<TransactionSummary>>(`/transactions?${qs.toString()}`).then(
      (r) => r.data,
    );
  },
  getTransaction: (id: string) =>
    request<TransactionDetailResponse>(`/transactions/${id}`).then((r) => r.data),
  ingestTransaction: (payload: IngestTransactionInput, idempotencyKey?: string) =>
    request<TransactionDetailResponse>('/transactions', {
      method: 'POST',
      body: JSON.stringify(payload),
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    }).then((r) => ({
      data: r.data,
      replayed: r.headers.get('X-Idempotency-Replayed') === 'true' || Boolean(r.data.idempotency_replayed),
    })),
  reassessTransaction: (id: string) =>
    request<TransactionDetailResponse>(`/transactions/${id}/assess-risk`, {
      method: 'POST',
    }).then((r) => r.data),

  listInvestigations: (params?: { status?: string; priority?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.priority) qs.set('priority', params.priority);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ items: InvestigationItem[] }>(`/investigations${suffix}`).then((r) => r.data.items);
  },
  createInvestigation: (input: CreateInvestigationInput) =>
    request<InvestigationItem>('/investigations', {
      method: 'POST',
      body: JSON.stringify(input),
    }).then((r) => r.data),
  updateInvestigation: (id: string, input: UpdateInvestigationInput) =>
    request<InvestigationItem>(`/investigations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }).then((r) => r.data),
  addInvestigationNote: (id: string, content: string, author?: string) =>
    request<InvestigationItem>(`/investigations/${id}/notes`, {
      method: 'POST',
      body: JSON.stringify({ content, author }),
    }).then((r) => r.data),
  addInvestigationEvidence: (
    id: string,
    payload: { label: string; evidence_type: string; reference_url?: string; summary: string },
  ) =>
    request<InvestigationItem>(`/investigations/${id}/evidence`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then((r) => r.data),

  getReviewQueue: () =>
    request<{
      items: Array<{
        id: string;
        transaction_id: string;
        priority: Priority;
        status: 'PENDING' | 'COMPLETED';
        assigned_to: string | null;
        sla_due_at: string;
        is_sla_breached: boolean;
        transaction: TransactionSummary;
      }>;
      decisions: Array<{
        id: string;
        transaction_id: string;
        external_reference: string | null;
        merchant_name: string;
        amount: number;
        currency: string;
        action: string;
        previous_decision: RiskDecision;
        resulting_decision: RiskDecision;
        confirmed_label: string;
        reason: string;
        analyst: string;
        created_at: string;
      }>;
    }>('/review-queue').then((r) => r.data),
  assignReviewItem: (transactionId: string, analyst: string | null) =>
    request(`/review-queue/${transactionId}/assign`, {
      method: 'PATCH',
      body: JSON.stringify({ analyst }),
    }).then((r) => r.data),
  submitReviewDecision: (transactionId: string, input: ReviewDecisionInput) =>
    request(`/review-queue/${transactionId}/decision`, {
      method: 'POST',
      body: JSON.stringify(input),
    }).then((r) => r.data),

  listCustomers: () =>
    request<{
      items: Array<{
        id: string;
        external_id: string;
        full_name: string;
        email: string;
        account_tier: string;
        country_code: string;
        transaction_count: number;
        total_volume_usd: number;
        avg_risk_score: number;
        max_risk_score: number;
        suspicious_count: number;
        risk_classification: RiskLevel;
        linked_device_count: number;
        linked_ip_count: number;
        last_seen_at: string;
      }>;
    }>('/customers').then((r) => r.data.items),
  getCustomerDetail: (id: string) =>
    request<{
      customer: {
        id: string;
        external_id: string;
        full_name: string;
        email: string;
        account_tier: string;
        country_code: string;
        created_at: string;
        last_seen_at: string;
      };
      transactions: TransactionSummary[];
      devices: Array<{
        id: string;
        fingerprint_hash: string;
        device_type: string;
        operating_system: string;
        browser: string;
        reputation_score: number;
        is_suspicious: boolean;
      }>;
      ip_addresses: Array<{
        id: string;
        ip_address: string;
        country_code: string;
        city: string;
        is_proxy: boolean;
        is_vpn: boolean;
        is_malicious: boolean;
        reputation_score: number;
      }>;
    }>(`/customers/${id}`).then((r) => r.data),

  listDevices: () =>
    request<{
      items: Array<{
        id: string;
        fingerprint_hash: string;
        device_type: string;
        operating_system: string;
        browser: string;
        reputation_score: number;
        is_suspicious: boolean;
        linked_accounts_count: number;
        linked_customers: Array<{ id: string; external_id: string; full_name: string }>;
        transaction_count: number;
        avg_risk_score: number;
        first_seen_at: string;
        last_seen_at: string;
      }>;
    }>('/devices').then((r) => r.data.items),

  listIpIntelligence: () =>
    request<{
      items: Array<{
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
        provider_source: string;
        transaction_count: number;
        recent_transactions: TransactionSummary[];
        last_seen_at: string;
      }>;
    }>('/ip-intelligence').then((r) => r.data.items),
  lookupIp: (ipAddress: string) =>
    request<{
      found: boolean;
      message?: string;
      record: {
        ip_address: string;
        country_code: string;
        city: string;
        asn: string | null;
        isp: string | null;
        is_proxy: boolean;
        is_vpn: boolean;
        is_malicious: boolean;
        reputation_score: number;
        provider_source: string;
      } | null;
      transactions: TransactionSummary[];
    }>('/ip-intelligence/lookup', {
      method: 'POST',
      body: JSON.stringify({ ip_address: ipAddress }),
    }).then((r) => r.data),

  listRules: (includeArchived = false) =>
    request<{ items: RuleItem[] }>(`/rules?include_archived=${includeArchived}`).then(
      (r) => r.data.items,
    ),
  getRuleHistory: (id: string) =>
    request<{
      versions: Array<{
        id: string;
        version: number;
        name: string;
        risk_contribution: number;
        enabled: boolean;
        change_reason: string;
        changed_by: string;
        created_at: string;
      }>;
      executions: Array<{
        id: string;
        transaction_id: string;
        rule_version: number;
        matched: boolean;
        applied_contribution: number;
        reason: string;
        executed_at: string;
      }>;
    }>(`/rules/${id}/history`).then((r) => r.data),
  createRule: (input: CreateRuleInput) =>
    request<RuleItem>('/rules', {
      method: 'POST',
      body: JSON.stringify(input),
    }).then((r) => r.data),
  updateRule: (id: string, input: UpdateRuleInput) =>
    request<RuleItem>(`/rules/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }).then((r) => r.data),
  archiveRule: (id: string) =>
    request<RuleItem>(`/rules/${id}`, { method: 'DELETE' }).then((r) => r.data),
  testRule: (id: string, body: { transaction_id?: string; features?: Record<string, unknown> }) =>
    request<{
      rule_id: string;
      rule_name: string;
      matched: boolean;
      risk_contribution: number;
      reason: string;
      tested_features: Record<string, unknown>;
    }>(`/rules/${id}/test`, {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => r.data),

  listAuditLogs: (params?: { action?: string; resource_type?: string; actor?: string }) => {
    const qs = new URLSearchParams();
    if (params?.action) qs.set('action', params.action);
    if (params?.resource_type) qs.set('resource_type', params.resource_type);
    if (params?.actor) qs.set('actor', params.actor);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{
      items: Array<{
        id: string;
        actor: string;
        actor_role: UserRole;
        action: string;
        resource_type: string;
        resource_id: string;
        previous_value: Record<string, unknown> | null;
        new_value: Record<string, unknown> | null;
        created_at: string;
      }>;
    }>(`/audit-logs${suffix}`).then((r) => r.data.items);
  },

  getSettings: () =>
    request<UpdateSettingsInput & { updated_by: string; updated_at: string }>('/settings').then(
      (r) => r.data,
    ),
  updateSettings: (input: UpdateSettingsInput) =>
    request<UpdateSettingsInput & { updated_by: string; updated_at: string }>('/settings', {
      method: 'PATCH',
      body: JSON.stringify(input),
    }).then((r) => r.data),

  listUsers: () =>
    request<{
      items: Array<{
        id: string;
        full_name: string;
        email: string;
        role: UserRole;
        department: string;
        active: boolean;
        created_at: string;
        last_login_at: string | null;
      }>;
    }>('/users').then((r) => r.data.items),
  createUser: (input: CreateUserInput) =>
    request('/users', {
      method: 'POST',
      body: JSON.stringify(input),
    }).then((r) => r.data),
  updateUser: (id: string, input: { role?: UserRole; active?: boolean; department?: string }) =>
    request(`/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }).then((r) => r.data),
};

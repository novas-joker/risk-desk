import crypto from 'node:crypto';
import type {
  IngestTransactionInput,
  ListTransactionsQuery,
} from '../../../src/shared/schemas/transaction.ts';
import type {
  ConfirmedLabel,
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
} from '../../../src/shared/schemas/risk-desk.ts';
import {
  IdempotencyConflictError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors.ts';
import { canonicalJson, hashPassword, sha256Hex } from '../../shared/crypto.ts';
import { DomainEventBus } from '../../infrastructure/event-bus.ts';
import { extractTransactionFeatures } from '../risk/feature-extractor.ts';
import { evaluateConditionGroup } from '../risk/rule-evaluator.ts';
import { RiskEvaluatorFactory } from '../risk/scoring-engine.ts';
import type {
  AuditLogRecord,
  CustomerRecord,
  DeviceRecord,
  InvestigationRecord,
  IpAddressRecord,
  ReviewDecisionRecord,
  ReviewQueueItemRecord,
  RiskAssessmentRecord,
  RiskRuleRecord,
  SystemSettingsRecord,
  TransactionDetailView,
  TransactionFeatures,
  TransactionRecord,
  TransactionSummaryView,
  UserRecord,
} from './domain.ts';
import { RiskDeskStore } from './store.ts';
import {
  SEED_IP_INTELLIGENCE,
  createSeedRules,
  createSeedTransactions,
  createSeedUsers,
} from './seed-data.ts';

export interface ActorContext {
  name: string;
  role: UserRole;
}

const DEFAULT_ACTOR: ActorContext = {
  name: 'Marcus Vance',
  role: 'RISK_MANAGER',
};

const VALID_INVESTIGATION_TRANSITIONS: Record<InvestigationStatus, InvestigationStatus[]> = {
  OPEN: ['IN_PROGRESS', 'ESCALATED', 'RESOLVED', 'CLOSED'],
  IN_PROGRESS: ['ESCALATED', 'RESOLVED', 'CLOSED'],
  ESCALATED: ['IN_PROGRESS', 'RESOLVED', 'CLOSED'],
  RESOLVED: ['IN_PROGRESS', 'CLOSED'],
  CLOSED: ['OPEN'],
};

const FX_APPROX_TO_USD: Record<string, number> = {
  USD: 1,
  EUR: 1.09,
  GBP: 1.27,
  CHF: 1.13,
  JPY: 0.0067,
  SGD: 0.74,
  CAD: 0.73,
  AUD: 0.65,
};

function toApproxUsd(amount: number, currency: string): number {
  return amount * (FX_APPROX_TO_USD[currency] ?? 1);
}

/**
 * Core application service orchestrating all Risk Desk modules:
 * Ingestion -> Feature Extraction -> Rules Engine -> Scoring -> Decision ->
 * Review Queue -> Investigations -> Entity Intelligence -> Analytics -> Audit.
 */
export class RiskDeskService {
  public readonly store: RiskDeskStore;
  public readonly eventBus: DomainEventBus;
  private readonly scoringStrategy = RiskEvaluatorFactory.createDefault();

  constructor(store: RiskDeskStore, eventBus = new DomainEventBus(), seedIfEmpty = true) {
    this.store = store;
    this.eventBus = eventBus;

    if (!this.store.loadSnapshot() && seedIfEmpty) {
      this.seedDevelopmentDataset();
    }
  }

  private recordAudit(
    actor: ActorContext,
    action: string,
    resourceType: string,
    resourceId: string,
    previousValue: Record<string, unknown> | null,
    newValue: Record<string, unknown> | null,
  ): AuditLogRecord {
    const entry: AuditLogRecord = {
      id: crypto.randomUUID(),
      actor: actor.name,
      actor_role: actor.role,
      action,
      resource_type: resourceType,
      resource_id: resourceId,
      previous_value: previousValue,
      new_value: newValue,
      created_at: new Date().toISOString(),
    };
    this.store.auditLogs.unshift(entry);
    this.eventBus.publish('audit.created', resourceId, {
      audit_id: entry.id,
      action,
      resource_type: resourceType,
      actor: actor.name,
    });
    return entry;
  }

  private seedDevelopmentDataset(): void {
    // 1. Seed users
    for (const user of createSeedUsers()) {
      this.store.users.set(user.id, user);
    }

    // 2. Seed rules + initial v1 version records
    for (const rule of createSeedRules()) {
      this.store.rules.set(rule.id, rule);
      this.store.ruleVersions.set(rule.id, [
        {
          id: crypto.randomUUID(),
          rule_id: rule.id,
          version: 1,
          name: rule.name,
          risk_contribution: rule.risk_contribution,
          enabled: rule.enabled,
          condition_group: rule.condition_group,
          change_reason: 'Initial baseline rule policy',
          changed_by: rule.created_by,
          created_at: rule.created_at,
        },
      ]);
    }

    // 3. Seed IP intelligence registry
    const ipNow = '2026-12-20T00:00:00.000Z';
    for (const intel of SEED_IP_INTELLIGENCE) {
      const id = crypto.randomUUID();
      this.store.ipAddresses.set(id, {
        id,
        ip_address: intel.ip_address,
        country_code: intel.country_code,
        city: intel.city,
        asn: intel.asn,
        isp: intel.isp,
        is_proxy: intel.is_proxy,
        is_vpn: intel.is_vpn,
        is_malicious: intel.is_malicious,
        reputation_score: intel.reputation_score,
        provider_source: 'INTERNAL_REGISTRY',
        first_seen_at: ipNow,
        last_seen_at: ipNow,
      });
      this.store.ipAddressesByValue.set(intel.ip_address, id);
    }

    // 4. Ingest all seed transactions through the REAL pipeline
    const seedTxs = createSeedTransactions();
    const ingested: TransactionDetailView[] = [];
    for (let i = 0; i < seedTxs.length; i += 1) {
      const result = this.ingestTransaction(
        seedTxs[i],
        `seed-idem-2026-90${String(i + 1).padStart(2, '0')}`,
        { name: 'system.seed', role: 'ADMIN' },
        false,
      );
      ingested.push(result.detail);
    }

    // 5. Create realistic seeded investigations referencing high-risk transactions
    const blockedOrFlagged = ingested.filter(
      (d) => d.transaction.decision === 'BLOCK' || d.transaction.decision === 'REVIEW',
    );
    if (blockedOrFlagged[0]) {
      const tx = blockedOrFlagged[0];
      const inv = this.createInvestigation(
        {
          title: `Shared-device & VPN check on ${tx.customer.full_name}`,
          summary: `Automated risk scoring flagged ${tx.transaction.external_reference ?? tx.transaction.id} (score ${tx.transaction.risk_score}/100). Verify account ownership and device fingerprint provenance.`,
          priority: tx.transaction.decision === 'BLOCK' ? 'CRITICAL' : 'HIGH',
          assigned_to: 'Priya Nair',
          transaction_ids: [tx.transaction.id],
          customer_id: tx.customer.id,
        },
        { name: 'Marcus Vance', role: 'RISK_MANAGER' },
        false,
      );
      this.updateInvestigation(
        inv.id,
        { status: 'IN_PROGRESS' },
        { name: 'Priya Nair', role: 'RISK_ANALYST' },
        false,
      );
      this.addInvestigationNote(
        inv.id,
        'Contacted cardholder via verified out-of-band phone channel; awaiting confirmation of Amsterdam session.',
        'Priya Nair',
        { name: 'Priya Nair', role: 'RISK_ANALYST' },
        false,
      );
    }

    if (blockedOrFlagged[1]) {
      const tx = blockedOrFlagged[1];
      const inv = this.createInvestigation(
        {
          title: `Cross-border wire escalation — ${tx.transaction.merchant_name}`,
          summary: `High-value wire flagged with score ${tx.transaction.risk_score}/100 and anomalous geolocation/IP signals. Escalated for manual treasury review.`,
          priority: 'CRITICAL',
          assigned_to: 'Henrik Sato',
          transaction_ids: [tx.transaction.id],
          customer_id: tx.customer.id,
        },
        { name: 'Marcus Vance', role: 'RISK_MANAGER' },
        false,
      );
      this.updateInvestigation(
        inv.id,
        { status: 'ESCALATED', escalation_reason: 'High-value exposure with proxy IP indicator.' },
        { name: 'Henrik Sato', role: 'RISK_ANALYST' },
        false,
      );
      this.addInvestigationEvidence(
        inv.id,
        {
          label: 'IP Reputation Snapshot',
          evidence_type: 'LOG_EXTRACT',
          summary: 'Transit proxy indicator matched internal IP intelligence registry.',
        },
        { name: 'Henrik Sato', role: 'RISK_ANALYST' },
        false,
      );
    }

    // 6. Seed 3 completed manual review decisions with confirmed labels so analytics
    // computes real confusion-matrix metrics without fabricating values.
    const reviewCandidates = blockedOrFlagged.slice(0, 2);
    if (reviewCandidates[0]) {
      this.submitReviewDecision(
        reviewCandidates[0].transaction.id,
        {
          action: 'REJECT',
          reason: 'Confirmed unauthorized session via proxy IP and unrecognized device fingerprint.',
          confirmed_label: 'FRAUD',
          analyst: 'Henrik Sato',
        },
        { name: 'Henrik Sato', role: 'RISK_ANALYST' },
        false,
      );
    }
    const allowCandidate = ingested.find((d) => d.transaction.decision === 'ALLOW');
    if (allowCandidate) {
      // Simulate one legitimate analyst verification audit entry
      this.store.reviewDecisions.push({
        id: crypto.randomUUID(),
        transaction_id: allowCandidate.transaction.id,
        action: 'APPROVE',
        previous_decision: 'ALLOW',
        resulting_decision: 'ALLOW',
        confirmed_label: 'LEGITIMATE',
        reason: 'Routine invoice confirmed during quarterly QA sampling.',
        analyst: 'Priya Nair',
        created_at: new Date().toISOString(),
      });
    }

    this.store.commit();
  }

  ingestTransaction(
    payload: IngestTransactionInput,
    headerIdempotencyKey?: string,
    actor: ActorContext = DEFAULT_ACTOR,
    persist = true,
  ): { detail: TransactionDetailView; replayed: boolean } {
    const idempotencyKey = headerIdempotencyKey?.trim() || payload.idempotency_key || null;
    const requestHash = sha256Hex(canonicalJson(payload));

    if (idempotencyKey) {
      const existing = this.store.idempotency.get(idempotencyKey);
      if (existing) {
        if (existing.request_hash !== requestHash) {
          throw new IdempotencyConflictError(
            `Idempotency key "${idempotencyKey}" was already used with a different request payload.`,
          );
        }
        const detail = this.getTransactionDetail(existing.transaction_id);
        this.store.appendEvent({
          id: crypto.randomUUID(),
          transaction_id: existing.transaction_id,
          event_type: 'IDEMPOTENT_REPLAY',
          actor: actor.name,
          description: `Idempotent replay matched key "${idempotencyKey}". Returned persisted decision.`,
          metadata: { idempotency_key: idempotencyKey },
          created_at: new Date().toISOString(),
        });
        if (persist) this.store.commit();
        return { detail, replayed: true };
      }
    }

    const now = new Date().toISOString();
    const occurredAt = payload.occurred_at || now;
    const txId = crypto.randomUUID();

    // Upsert customer
    let customerId = this.store.customersByExternalId.get(payload.customer.external_id);
    let customer: CustomerRecord;
    if (customerId) {
      const current = this.store.customers.get(customerId)!;
      customer = {
        ...current,
        full_name: payload.customer.full_name,
        email: payload.customer.email,
        account_tier: payload.customer.account_tier,
        country_code: payload.customer.country_code,
        last_seen_at: now,
      };
    } else {
      customerId = crypto.randomUUID();
      customer = {
        id: customerId,
        external_id: payload.customer.external_id,
        full_name: payload.customer.full_name,
        email: payload.customer.email,
        account_tier: payload.customer.account_tier,
        country_code: payload.customer.country_code,
        created_at: now,
        last_seen_at: now,
      };
      this.store.customersByExternalId.set(customer.external_id, customerId);
    }
    this.store.customers.set(customerId, customer);

    // Upsert device
    let device: DeviceRecord | null = null;
    let isDeviceNewForCustomer = false;
    if (payload.device) {
      let deviceId = this.store.devicesByFingerprint.get(payload.device.fingerprint_hash);
      if (deviceId) {
        const current = this.store.devices.get(deviceId)!;
        device = {
          ...current,
          device_type: payload.device.device_type,
          operating_system: payload.device.operating_system,
          browser: payload.device.browser,
          last_seen_at: now,
        };
      } else {
        deviceId = crypto.randomUUID();
        device = {
          id: deviceId,
          fingerprint_hash: payload.device.fingerprint_hash,
          device_type: payload.device.device_type,
          operating_system: payload.device.operating_system,
          browser: payload.device.browser,
          reputation_score: 78,
          is_suspicious: false,
          first_seen_at: now,
          last_seen_at: now,
        };
        this.store.devicesByFingerprint.set(device.fingerprint_hash, deviceId);
      }
      this.store.devices.set(deviceId, device);
      isDeviceNewForCustomer = this.store.linkCustomerDevice(customerId, deviceId);

      // Update device reputation when shared across multiple customer accounts
      const linkedCount = this.store.deviceCustomers.get(deviceId)?.size ?? 1;
      if (linkedCount >= 2) {
        device.is_suspicious = true;
        device.reputation_score = Math.max(15, 65 - linkedCount * 20);
        this.store.devices.set(deviceId, device);
      }
    }

    // Upsert IP address
    let ipRecord: IpAddressRecord | null = null;
    if (payload.ip) {
      let ipId = this.store.ipAddressesByValue.get(payload.ip.ip_address);
      if (ipId) {
        const current = this.store.ipAddresses.get(ipId)!;
        ipRecord = {
          ...current,
          last_seen_at: now,
          asn: payload.ip.asn ?? current.asn,
          isp: payload.ip.isp ?? current.isp,
        };
      } else {
        ipId = crypto.randomUUID();
        ipRecord = {
          id: ipId,
          ip_address: payload.ip.ip_address,
          country_code: payload.location.country_code,
          city: payload.location.city,
          asn: payload.ip.asn ?? null,
          isp: payload.ip.isp ?? null,
          is_proxy: false,
          is_vpn: false,
          is_malicious: false,
          reputation_score: 82,
          provider_source: 'FALLBACK_GEO',
          first_seen_at: now,
          last_seen_at: now,
        };
        this.store.ipAddressesByValue.set(ipRecord.ip_address, ipId);
      }
      this.store.ipAddresses.set(ipId, ipRecord);
      this.store.linkCustomerIp(customerId, ipId);
    }

    // Gather history BEFORE persisting current transaction
    const customerHistory = Array.from(this.store.transactions.values()).filter(
      (tx) => tx.customer_id === customerId,
    );
    const deviceAccountIds = device
      ? this.store.deviceCustomers.get(device.id) ?? new Set([customerId])
      : new Set<string>();

    const baseTx: Omit<
      TransactionRecord,
      'risk_score' | 'risk_level' | 'decision' | 'latest_assessment_id' | 'status'
    > = {
      id: txId,
      external_reference: payload.external_reference ?? null,
      idempotency_key: idempotencyKey,
      customer_id: customerId,
      device_id: device?.id ?? null,
      ip_address_id: ipRecord?.id ?? null,
      amount: payload.amount,
      currency: payload.currency,
      transaction_type: payload.transaction_type,
      channel: payload.channel,
      merchant_name: payload.merchant_name,
      merchant_category: payload.merchant_category,
      payment_instrument: payload.payment_instrument,
      location: payload.location,
      metadata: payload.metadata ?? {},
      occurred_at: occurredAt,
      created_at: now,
      updated_at: now,
    };

    // Phase 2: Feature extraction
    const features = extractTransactionFeatures({
      transaction: baseTx,
      customer,
      device,
      ipAddress: ipRecord,
      customerHistory,
      deviceAccountIds,
      isDeviceNewForCustomer,
    });

    // Phase 3, 4 & 5: Rule Evaluation, Deterministic Scoring, Decision
    const { assessment, executions } = this.scoringStrategy.score(
      features,
      Array.from(this.store.rules.values()),
      this.store.settings,
    );

    const record: TransactionRecord = {
      ...baseTx,
      status: 'ASSESSED',
      risk_score: assessment.score,
      risk_level: assessment.risk_level,
      decision: assessment.decision,
      latest_assessment_id: assessment.id,
    };

    this.store.transactions.set(record.id, record);
    this.store.appendAssessment(assessment);
    this.store.ruleExecutions.push(...executions);

    if (idempotencyKey) {
      this.store.idempotency.set(idempotencyKey, {
        key: idempotencyKey,
        request_hash: requestHash,
        transaction_id: record.id,
        created_at: now,
      });
    }

    // Lifecycle event timeline
    this.store.appendEvent({
      id: crypto.randomUUID(),
      transaction_id: record.id,
      event_type: 'TRANSACTION_RECEIVED',
      actor: actor.name,
      description: `Received ${record.transaction_type} of ${record.currency} ${record.amount.toFixed(2)} at ${record.merchant_name}.`,
      metadata: { channel: record.channel, external_reference: record.external_reference },
      created_at: now,
    });
    this.store.appendEvent({
      id: crypto.randomUUID(),
      transaction_id: record.id,
      event_type: 'ENTITY_LINKED',
      actor: 'ingestion.engine',
      description: `Linked customer ${customer.external_id}${device ? `, device ${device.fingerprint_hash}` : ''}${ipRecord ? `, IP ${ipRecord.ip_address}` : ''}.`,
      metadata: { customer_id: customer.id, device_id: device?.id ?? null, ip_id: ipRecord?.id ?? null },
      created_at: now,
    });
    this.store.appendEvent({
      id: crypto.randomUUID(),
      transaction_id: record.id,
      event_type: 'FEATURES_EXTRACTED',
      actor: 'feature.engine',
      description: `Extracted behavioral, velocity (10m=${features.transaction_count_10m}), and geolocation features.`,
      metadata: { amount_ratio: features.amount_ratio_to_avg, device_is_new: features.device_is_new },
      created_at: now,
    });
    this.store.appendEvent({
      id: crypto.randomUUID(),
      transaction_id: record.id,
      event_type: 'RISK_ASSESSED',
      actor: assessment.strategy,
      description: assessment.explanation,
      metadata: { score: assessment.score, decision: assessment.decision, assessment_id: assessment.id },
      created_at: now,
    });

    // Publish Kafka-compatible events
    this.eventBus.publish('transaction.received', record.id, {
      transaction_id: record.id,
      customer_id: customer.id,
      amount: record.amount,
      currency: record.currency,
    });
    this.eventBus.publish('transaction.assessed', record.id, {
      transaction_id: record.id,
      score: assessment.score,
      decision: assessment.decision,
    });

    if (record.decision === 'ALLOW') {
      this.eventBus.publish('transaction.approved', record.id, { transaction_id: record.id });
    } else if (record.decision === 'REVIEW') {
      this.eventBus.publish('transaction.flagged', record.id, { transaction_id: record.id, score: record.risk_score });
      this.enqueueForReview(record, 'HIGH', now);
    } else {
      this.eventBus.publish('transaction.blocked', record.id, { transaction_id: record.id, score: record.risk_score });
      this.enqueueForReview(record, 'CRITICAL', now);
    }

    this.recordAudit(actor, 'TRANSACTION_INGESTED', 'transaction', record.id, null, {
      amount: record.amount,
      currency: record.currency,
      risk_score: record.risk_score,
      decision: record.decision,
    });

    if (persist) this.store.commit();
    return { detail: this.getTransactionDetail(record.id), replayed: false };
  }

  private enqueueForReview(tx: TransactionRecord, priority: Priority, nowIso: string): void {
    const slaDue = new Date(
      Date.parse(nowIso) + this.store.settings.review_sla_hours * 3_600_000,
    ).toISOString();
    const item: ReviewQueueItemRecord = {
      id: crypto.randomUUID(),
      transaction_id: tx.id,
      priority,
      status: 'PENDING',
      assigned_to: priority === 'CRITICAL' ? 'Henrik Sato' : null,
      sla_due_at: slaDue,
      created_at: nowIso,
      updated_at: nowIso,
    };
    this.store.reviewQueue.set(tx.id, item);
    this.store.appendEvent({
      id: crypto.randomUUID(),
      transaction_id: tx.id,
      event_type: 'REVIEW_QUEUED',
      actor: 'decision.engine',
      description: `Queued for manual review with ${priority} priority (SLA due ${slaDue}).`,
      metadata: { priority, sla_due_at: slaDue },
      created_at: nowIso,
    });
  }

  reassessTransaction(transactionId: string, actor: ActorContext = DEFAULT_ACTOR): TransactionDetailView {
    const tx = this.store.transactions.get(transactionId);
    if (!tx) throw new NotFoundError(`Transaction "${transactionId}" not found.`);

    const customer = this.store.customers.get(tx.customer_id)!;
    const device = tx.device_id ? this.store.devices.get(tx.device_id) ?? null : null;
    const ipAddress = tx.ip_address_id ? this.store.ipAddresses.get(tx.ip_address_id) ?? null : null;
    const customerHistory = Array.from(this.store.transactions.values()).filter(
      (item) => item.customer_id === tx.customer_id,
    );
    const deviceAccountIds = device
      ? this.store.deviceCustomers.get(device.id) ?? new Set([customer.id])
      : new Set<string>();
    const previousAssessment = this.getLatestAssessment(tx.id);

    const features = extractTransactionFeatures({
      transaction: tx,
      customer,
      device,
      ipAddress,
      customerHistory,
      deviceAccountIds,
      isDeviceNewForCustomer: previousAssessment.features.device_is_new,
    });

    const { assessment, executions } = this.scoringStrategy.score(
      features,
      Array.from(this.store.rules.values()),
      this.store.settings,
    );

    const prevSnapshot = { risk_score: tx.risk_score, decision: tx.decision };
    const updated: TransactionRecord = {
      ...tx,
      risk_score: assessment.score,
      risk_level: assessment.risk_level,
      decision: assessment.decision,
      latest_assessment_id: assessment.id,
      updated_at: assessment.assessed_at,
    };

    this.store.transactions.set(tx.id, updated);
    this.store.appendAssessment(assessment);
    this.store.ruleExecutions.push(...executions);
    this.store.appendEvent({
      id: crypto.randomUUID(),
      transaction_id: tx.id,
      event_type: 'RISK_ASSESSED',
      actor: actor.name,
      description: `Manual re-assessment completed: ${assessment.explanation}`,
      metadata: { score: assessment.score, decision: assessment.decision },
      created_at: assessment.assessed_at,
    });

    this.recordAudit(actor, 'RISK_REASSESSED', 'transaction', tx.id, prevSnapshot, {
      risk_score: updated.risk_score,
      decision: updated.decision,
    });
    this.store.commit();
    return this.getTransactionDetail(tx.id);
  }

  private getLatestAssessment(transactionId: string): RiskAssessmentRecord {
    const history = this.store.assessments.get(transactionId) ?? [];
    if (history.length === 0) {
      throw new NotFoundError(`Risk assessment for transaction "${transactionId}" not found.`);
    }
    return history[history.length - 1];
  }

  getRiskAssessment(transactionId: string): RiskAssessmentRecord {
    if (!this.store.transactions.has(transactionId)) {
      throw new NotFoundError(`Transaction "${transactionId}" not found.`);
    }
    return this.getLatestAssessment(transactionId);
  }

  private toSummaryView(tx: TransactionRecord): TransactionSummaryView {
    const customer = this.store.customers.get(tx.customer_id);
    const assessment = (this.store.assessments.get(tx.id) ?? []).at(-1);
    return {
      id: tx.id,
      external_reference: tx.external_reference,
      customer_id: tx.customer_id,
      customer_name: customer?.full_name ?? 'Unknown',
      customer_external_id: customer?.external_id ?? 'N/A',
      amount: tx.amount,
      currency: tx.currency,
      transaction_type: tx.transaction_type,
      channel: tx.channel,
      merchant_name: tx.merchant_name,
      merchant_category: tx.merchant_category,
      country_code: tx.location.country_code,
      city: tx.location.city,
      instrument_label: `${tx.payment_instrument.network_or_bank} ••${tx.payment_instrument.last4}`,
      status: tx.status,
      risk_score: tx.risk_score,
      risk_level: tx.risk_level,
      decision: tx.decision,
      triggered_rules_count: assessment?.triggered_rules_count ?? 0,
      occurred_at: tx.occurred_at,
      created_at: tx.created_at,
    };
  }

  listTransactions(
    query: ListTransactionsQuery & { risk_level?: RiskLevel; decision?: RiskDecision },
  ) {
    let rows = Array.from(this.store.transactions.values()).map((tx) => this.toSummaryView(tx));

    if (query.search) {
      const term = query.search.toLowerCase();
      rows = rows.filter(
        (r) =>
          r.id.toLowerCase().includes(term) ||
          (r.external_reference ?? '').toLowerCase().includes(term) ||
          r.merchant_name.toLowerCase().includes(term) ||
          r.customer_name.toLowerCase().includes(term) ||
          r.customer_external_id.toLowerCase().includes(term),
      );
    }
    if (query.customer_id) {
      rows = rows.filter(
        (r) => r.customer_id === query.customer_id || r.customer_external_id === query.customer_id,
      );
    }
    if (query.min_amount !== undefined) {
      rows = rows.filter((r) => r.amount >= query.min_amount!);
    }
    if (query.max_amount !== undefined) {
      rows = rows.filter((r) => r.amount <= query.max_amount!);
    }
    if (query.currency) {
      rows = rows.filter((r) => r.currency === query.currency);
    }
    if (query.channel) {
      rows = rows.filter((r) => r.channel === query.channel);
    }
    if (query.transaction_type) {
      rows = rows.filter((r) => r.transaction_type === query.transaction_type);
    }
    if (query.risk_level) {
      rows = rows.filter((r) => r.risk_level === query.risk_level);
    }
    if (query.decision) {
      rows = rows.filter((r) => r.decision === query.decision);
    }
    if (query.start_date) {
      const start = Date.parse(query.start_date);
      if (!Number.isNaN(start)) rows = rows.filter((r) => Date.parse(r.occurred_at) >= start);
    }
    if (query.end_date) {
      const end = Date.parse(query.end_date);
      if (!Number.isNaN(end)) rows = rows.filter((r) => Date.parse(r.occurred_at) <= end);
    }

    const dir = query.sort_dir === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      switch (query.sort_by) {
        case 'amount':
          return (a.amount - b.amount) * dir;
        case 'currency':
          return a.currency.localeCompare(b.currency) * dir;
        case 'merchant_name':
          return a.merchant_name.localeCompare(b.merchant_name) * dir;
        case 'status':
          return (a.risk_score - b.risk_score) * dir;
        case 'created_at':
          return (Date.parse(a.created_at) - Date.parse(b.created_at)) * dir;
        case 'occurred_at':
        default:
          return (Date.parse(a.occurred_at) - Date.parse(b.occurred_at)) * dir;
      }
    });

    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / query.page_size));
    const page = Math.min(query.page, totalPages);
    const startIdx = (page - 1) * query.page_size;

    return {
      items: rows.slice(startIdx, startIdx + query.page_size),
      total,
      page,
      page_size: query.page_size,
      total_pages: totalPages,
    };
  }

  getTransactionDetail(transactionId: string): TransactionDetailView {
    const transaction = this.store.transactions.get(transactionId);
    if (!transaction) {
      throw new NotFoundError(`Transaction "${transactionId}" not found.`);
    }
    const customer = this.store.customers.get(transaction.customer_id)!;
    const device = transaction.device_id ? this.store.devices.get(transaction.device_id) ?? null : null;
    const ip_address = transaction.ip_address_id
      ? this.store.ipAddresses.get(transaction.ip_address_id) ?? null
      : null;
    const assessmentHistory = [...(this.store.assessments.get(transactionId) ?? [])].reverse();
    const risk_assessment = assessmentHistory[0];
    const rule_executions = this.store.ruleExecutions.filter(
      (e) => e.assessment_id === risk_assessment.id,
    );
    const events = this.store.events.get(transactionId) ?? [];
    const review_item = this.store.reviewQueue.get(transactionId) ?? null;
    const review_decisions = this.store.reviewDecisions.filter(
      (d) => d.transaction_id === transactionId,
    );
    const linked_investigations = Array.from(this.store.investigations.values())
      .filter((inv) => inv.transaction_ids.includes(transactionId))
      .map((inv) => ({
        id: inv.id,
        case_number: inv.case_number,
        title: inv.title,
        status: inv.status,
      }));

    return {
      transaction,
      customer,
      device,
      ip_address,
      risk_assessment,
      assessment_history: assessmentHistory,
      rule_executions,
      events,
      review_item,
      review_decisions,
      linked_investigations,
    };
  }

  // --- Phase 3: Rules Engine ---
  listRules(includeArchived = false) {
    return Array.from(this.store.rules.values())
      .filter((r) => includeArchived || !r.archived)
      .sort((a, b) => a.priority - b.priority)
      .map((rule) => {
        const execs = this.store.ruleExecutions.filter((e) => e.rule_id === rule.id);
        const triggers = execs.filter((e) => e.matched).length;
        return {
          ...rule,
          execution_count: execs.length,
          trigger_count: triggers,
          hit_rate: execs.length > 0 ? Math.round((triggers / execs.length) * 1000) / 10 : 0,
        };
      });
  }

  getRuleHistory(ruleId: string) {
    if (!this.store.rules.has(ruleId)) throw new NotFoundError(`Rule "${ruleId}" not found.`);
    return {
      versions: [...(this.store.ruleVersions.get(ruleId) ?? [])].reverse(),
      executions: this.store.ruleExecutions
        .filter((e) => e.rule_id === ruleId)
        .slice(-50)
        .reverse(),
    };
  }

  createRule(input: CreateRuleInput, actor: ActorContext = DEFAULT_ACTOR): RiskRuleRecord {
    const now = new Date().toISOString();
    const rule: RiskRuleRecord = {
      id: crypto.randomUUID(),
      name: input.name,
      description: input.description,
      category: input.category,
      priority: input.priority,
      risk_contribution: input.risk_contribution,
      enabled: input.enabled,
      archived: false,
      version: 1,
      condition_group: input.condition_group,
      created_by: actor.name,
      created_at: now,
      updated_at: now,
    };
    this.store.rules.set(rule.id, rule);
    this.store.ruleVersions.set(rule.id, [
      {
        id: crypto.randomUUID(),
        rule_id: rule.id,
        version: 1,
        name: rule.name,
        risk_contribution: rule.risk_contribution,
        enabled: rule.enabled,
        condition_group: rule.condition_group,
        change_reason: 'Rule created',
        changed_by: actor.name,
        created_at: now,
      },
    ]);
    this.recordAudit(actor, 'RULE_CREATED', 'rule', rule.id, null, {
      name: rule.name,
      risk_contribution: rule.risk_contribution,
      enabled: rule.enabled,
    });
    this.store.commit();
    return rule;
  }

  updateRule(
    ruleId: string,
    input: UpdateRuleInput,
    actor: ActorContext = DEFAULT_ACTOR,
  ): RiskRuleRecord {
    const existing = this.store.rules.get(ruleId);
    if (!existing) throw new NotFoundError(`Rule "${ruleId}" not found.`);

    const now = new Date().toISOString();
    const updated: RiskRuleRecord = {
      ...existing,
      name: input.name ?? existing.name,
      description: input.description ?? existing.description,
      category: input.category ?? existing.category,
      priority: input.priority ?? existing.priority,
      risk_contribution: input.risk_contribution ?? existing.risk_contribution,
      enabled: input.enabled ?? existing.enabled,
      condition_group: input.condition_group ?? existing.condition_group,
      version: existing.version + 1,
      updated_at: now,
    };
    this.store.rules.set(ruleId, updated);
    const versions = this.store.ruleVersions.get(ruleId) ?? [];
    versions.push({
      id: crypto.randomUUID(),
      rule_id: ruleId,
      version: updated.version,
      name: updated.name,
      risk_contribution: updated.risk_contribution,
      enabled: updated.enabled,
      condition_group: updated.condition_group,
      change_reason: input.change_reason || 'Rule configuration updated',
      changed_by: actor.name,
      created_at: now,
    });
    this.store.ruleVersions.set(ruleId, versions);

    this.recordAudit(
      actor,
      'RULE_UPDATED',
      'rule',
      ruleId,
      { name: existing.name, enabled: existing.enabled, risk_contribution: existing.risk_contribution, version: existing.version },
      { name: updated.name, enabled: updated.enabled, risk_contribution: updated.risk_contribution, version: updated.version },
    );
    this.store.commit();
    return updated;
  }

  archiveRule(ruleId: string, actor: ActorContext = DEFAULT_ACTOR): RiskRuleRecord {
    const existing = this.store.rules.get(ruleId);
    if (!existing) throw new NotFoundError(`Rule "${ruleId}" not found.`);
    const updated: RiskRuleRecord = {
      ...existing,
      archived: true,
      enabled: false,
      updated_at: new Date().toISOString(),
    };
    this.store.rules.set(ruleId, updated);
    this.recordAudit(actor, 'RULE_ARCHIVED', 'rule', ruleId, { archived: false }, { archived: true });
    this.store.commit();
    return updated;
  }

  testRule(ruleId: string, transactionId?: string, overrideFeatures?: Partial<TransactionFeatures>) {
    const rule = this.store.rules.get(ruleId);
    if (!rule) throw new NotFoundError(`Rule "${ruleId}" not found.`);

    let features: TransactionFeatures;
    if (transactionId) {
      features = { ...this.getLatestAssessment(transactionId).features, ...(overrideFeatures ?? {}) };
    } else {
      const sampleTx = Array.from(this.store.transactions.values())[0];
      const baseFeatures = sampleTx
        ? this.getLatestAssessment(sampleTx.id).features
        : ({
            transaction_id: 'custom-test',
            amount: 500,
            customer_tx_count: 5,
            customer_avg_amount: 100,
            customer_std_amount: 40,
            amount_ratio_to_avg: 5,
            amount_zscore: 2.5,
            device_is_new: false,
            device_linked_accounts: 1,
            location_deviation_detected: false,
            distance_from_last_km: 0,
            hours_since_last_tx: 24,
            impossible_travel_speed_kmh: 0,
            transaction_count_10m: 1,
            transaction_count_1h: 1,
            transaction_amount_1h: 500,
            ip_is_proxy: false,
            ip_is_vpn: false,
            ip_is_malicious: false,
            ip_risk_flag: false,
            ip_reputation_score: 85,
            channel: 'WEB',
            transaction_type: 'CARD_PAYMENT',
            currency: 'USD',
            customer_account_tier: 'STANDARD',
            extracted_at: new Date().toISOString(),
          } satisfies TransactionFeatures);
      features = { ...baseFeatures, ...(overrideFeatures ?? {}) };
    }

    const result = evaluateConditionGroup(rule.condition_group as RuleConditionGroup, features);
    return {
      rule_id: rule.id,
      rule_name: rule.name,
      matched: result.matched,
      risk_contribution: result.matched ? rule.risk_contribution : 0,
      reason: result.reason,
      tested_features: features,
    };
  }

  // --- Phase 6: Investigations ---
  listInvestigations(status?: InvestigationStatus, priority?: Priority) {
    return Array.from(this.store.investigations.values())
      .filter((i) => (!status || i.status === status) && (!priority || i.priority === priority))
      .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  }

  getInvestigation(id: string): InvestigationRecord {
    const inv = this.store.investigations.get(id);
    if (!inv) throw new NotFoundError(`Investigation "${id}" not found.`);
    return inv;
  }

  createInvestigation(
    input: CreateInvestigationInput,
    actor: ActorContext = DEFAULT_ACTOR,
    persist = true,
  ): InvestigationRecord {
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const caseNumber = this.store.nextCaseNumber();

    const record: InvestigationRecord = {
      id,
      case_number: caseNumber,
      title: input.title,
      summary: input.summary,
      status: 'OPEN',
      priority: input.priority,
      assigned_to: input.assigned_to ?? null,
      customer_id: input.customer_id ?? null,
      transaction_ids: [...new Set(input.transaction_ids)],
      escalation_reason: null,
      resolution_notes: null,
      notes: [],
      evidence: [],
      timeline: [
        {
          id: crypto.randomUUID(),
          event: `Investigation ${caseNumber} opened (${input.priority} priority).`,
          actor: actor.name,
          created_at: now,
        },
      ],
      created_by: actor.name,
      created_at: now,
      updated_at: now,
      closed_at: null,
    };

    this.store.investigations.set(id, record);
    for (const txId of record.transaction_ids) {
      if (this.store.transactions.has(txId)) {
        this.store.appendEvent({
          id: crypto.randomUUID(),
          transaction_id: txId,
          event_type: 'INVESTIGATION_LINKED',
          actor: actor.name,
          description: `Linked to investigation ${caseNumber}: ${record.title}`,
          metadata: { investigation_id: id, case_number: caseNumber },
          created_at: now,
        });
      }
    }

    this.eventBus.publish('investigation.created', id, {
      investigation_id: id,
      case_number: caseNumber,
      priority: record.priority,
    });
    this.recordAudit(actor, 'INVESTIGATION_CREATED', 'investigation', id, null, {
      case_number: caseNumber,
      title: record.title,
      priority: record.priority,
    });
    if (persist) this.store.commit();
    return record;
  }

  updateInvestigation(
    id: string,
    input: UpdateInvestigationInput,
    actor: ActorContext = DEFAULT_ACTOR,
    persist = true,
  ): InvestigationRecord {
    const existing = this.getInvestigation(id);
    if (input.status && input.status !== existing.status) {
      const allowed = VALID_INVESTIGATION_TRANSITIONS[existing.status];
      if (!allowed.includes(input.status)) {
        throw new ValidationError(
          `Invalid state transition from ${existing.status} to ${input.status}. Allowed: ${allowed.join(', ')}.`,
        );
      }
    }

    const now = new Date().toISOString();
    const updated: InvestigationRecord = {
      ...existing,
      title: input.title ?? existing.title,
      summary: input.summary ?? existing.summary,
      status: input.status ?? existing.status,
      priority: input.priority ?? existing.priority,
      assigned_to: input.assigned_to !== undefined ? input.assigned_to : existing.assigned_to,
      escalation_reason: input.escalation_reason ?? existing.escalation_reason,
      resolution_notes: input.resolution_notes ?? existing.resolution_notes,
      updated_at: now,
      closed_at:
        input.status === 'CLOSED'
          ? now
          : input.status === 'OPEN'
            ? null
            : existing.closed_at,
    };

    const changes: string[] = [];
    if (input.status && input.status !== existing.status) {
      changes.push(`Status changed ${existing.status} → ${input.status}`);
    }
    if (input.priority && input.priority !== existing.priority) {
      changes.push(`Priority changed ${existing.priority} → ${input.priority}`);
    }
    if (input.assigned_to !== undefined && input.assigned_to !== existing.assigned_to) {
      changes.push(`Assigned to ${input.assigned_to ?? 'Unassigned'}`);
    }
    if (changes.length > 0) {
      updated.timeline.push({
        id: crypto.randomUUID(),
        event: changes.join(' · '),
        actor: actor.name,
        created_at: now,
      });
    }

    this.store.investigations.set(id, updated);
    this.eventBus.publish('investigation.updated', id, {
      investigation_id: id,
      status: updated.status,
    });
    this.recordAudit(
      actor,
      'INVESTIGATION_UPDATED',
      'investigation',
      id,
      { status: existing.status, priority: existing.priority, assigned_to: existing.assigned_to },
      { status: updated.status, priority: updated.priority, assigned_to: updated.assigned_to },
    );
    if (persist) this.store.commit();
    return updated;
  }

  addInvestigationNote(
    id: string,
    content: string,
    author?: string,
    actor: ActorContext = DEFAULT_ACTOR,
    persist = true,
  ): InvestigationRecord {
    const existing = this.getInvestigation(id);
    const now = new Date().toISOString();
    const noteAuthor = author || actor.name;
    existing.notes.push({
      id: crypto.randomUUID(),
      investigation_id: id,
      author: noteAuthor,
      content,
      created_at: now,
    });
    existing.timeline.push({
      id: crypto.randomUUID(),
      event: `Note added by ${noteAuthor}.`,
      actor: noteAuthor,
      created_at: now,
    });
    existing.updated_at = now;
    this.recordAudit(actor, 'INVESTIGATION_NOTE_ADDED', 'investigation', id, null, { author: noteAuthor });
    if (persist) this.store.commit();
    return existing;
  }

  addInvestigationEvidence(
    id: string,
    input: {
      label: string;
      evidence_type: 'DOCUMENT' | 'SCREENSHOT' | 'LOG_EXTRACT' | 'EXTERNAL_REPORT' | 'REFERENCE';
      reference_url?: string;
      summary: string;
    },
    actor: ActorContext = DEFAULT_ACTOR,
    persist = true,
  ): InvestigationRecord {
    const existing = this.getInvestigation(id);
    const now = new Date().toISOString();
    existing.evidence.push({
      id: crypto.randomUUID(),
      investigation_id: id,
      label: input.label,
      evidence_type: input.evidence_type,
      reference_url: input.reference_url ?? null,
      summary: input.summary,
      added_by: actor.name,
      created_at: now,
    });
    existing.timeline.push({
      id: crypto.randomUUID(),
      event: `Evidence attached: ${input.label} (${input.evidence_type}).`,
      actor: actor.name,
      created_at: now,
    });
    existing.updated_at = now;
    this.recordAudit(actor, 'INVESTIGATION_EVIDENCE_ADDED', 'investigation', id, null, {
      label: input.label,
      evidence_type: input.evidence_type,
    });
    if (persist) this.store.commit();
    return existing;
  }

  // --- Phase 7: Review Queue ---
  getReviewQueue() {
    const pending = Array.from(this.store.reviewQueue.values())
      .map((item) => {
        const tx = this.store.transactions.get(item.transaction_id);
        if (!tx) return null;
        return {
          ...item,
          transaction: this.toSummaryView(tx),
          is_sla_breached: item.status === 'PENDING' && Date.parse(item.sla_due_at) < Date.now(),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'PENDING' ? -1 : 1;
        return b.transaction.risk_score - a.transaction.risk_score;
      });

    const decisions = [...this.store.reviewDecisions]
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .map((dec) => {
        const tx = this.store.transactions.get(dec.transaction_id);
        return {
          ...dec,
          external_reference: tx?.external_reference ?? null,
          merchant_name: tx?.merchant_name ?? 'Unknown',
          amount: tx?.amount ?? 0,
          currency: tx?.currency ?? 'USD',
        };
      });

    return { items: pending, decisions };
  }

  assignReviewItem(
    transactionId: string,
    analyst: string | null,
    actor: ActorContext = DEFAULT_ACTOR,
  ) {
    const item = this.store.reviewQueue.get(transactionId);
    if (!item) throw new NotFoundError(`Review queue item for "${transactionId}" not found.`);
    const prev = item.assigned_to;
    item.assigned_to = analyst;
    item.updated_at = new Date().toISOString();
    this.recordAudit(actor, 'REVIEW_ASSIGNED', 'review_queue', transactionId, { assigned_to: prev }, { assigned_to: analyst });
    this.store.commit();
    return item;
  }

  submitReviewDecision(
    transactionId: string,
    input: ReviewDecisionInput,
    actor: ActorContext = DEFAULT_ACTOR,
    persist = true,
  ): ReviewDecisionRecord {
    const tx = this.store.transactions.get(transactionId);
    if (!tx) throw new NotFoundError(`Transaction "${transactionId}" not found.`);

    const now = new Date().toISOString();
    const analystName = input.analyst || actor.name;
    const prevDecision = tx.decision;
    const resultingDecision: RiskDecision =
      input.action === 'APPROVE'
        ? 'ALLOW'
        : input.action === 'REJECT'
          ? 'BLOCK'
          : 'REVIEW';

    const decisionRecord: ReviewDecisionRecord = {
      id: crypto.randomUUID(),
      transaction_id: transactionId,
      action: input.action,
      previous_decision: prevDecision,
      resulting_decision: resultingDecision,
      confirmed_label: input.confirmed_label as ConfirmedLabel,
      reason: input.reason,
      analyst: analystName,
      created_at: now,
    };

    tx.decision = resultingDecision;
    tx.updated_at = now;
    this.store.transactions.set(tx.id, tx);
    this.store.reviewDecisions.push(decisionRecord);

    const queueItem = this.store.reviewQueue.get(transactionId);
    if (queueItem) {
      queueItem.status = input.action === 'REQUEST_VERIFICATION' ? 'PENDING' : 'COMPLETED';
      queueItem.assigned_to = analystName;
      queueItem.updated_at = now;
    }

    this.store.appendEvent({
      id: crypto.randomUUID(),
      transaction_id: transactionId,
      event_type: 'REVIEW_COMPLETED',
      actor: analystName,
      description: `Manual review ${input.action}: ${prevDecision} → ${resultingDecision}. Reason: ${input.reason}`,
      metadata: {
        action: input.action,
        confirmed_label: input.confirmed_label,
      },
      created_at: now,
    });

    this.eventBus.publish('review.completed', transactionId, {
      transaction_id: transactionId,
      action: input.action,
      resulting_decision: resultingDecision,
      analyst: analystName,
    });

    this.recordAudit(
      { name: analystName, role: actor.role },
      'REVIEW_DECISION_SUBMITTED',
      'transaction',
      transactionId,
      { decision: prevDecision },
      { decision: resultingDecision, action: input.action, confirmed_label: input.confirmed_label },
    );

    if (persist) this.store.commit();
    return decisionRecord;
  }

  // --- Phase 8: Entity Intelligence ---
  listCustomers() {
    return Array.from(this.store.customers.values())
      .map((customer) => {
        const txs = Array.from(this.store.transactions.values()).filter(
          (tx) => tx.customer_id === customer.id,
        );
        const avgScore =
          txs.length > 0 ? Math.round(txs.reduce((s, t) => s + t.risk_score, 0) / txs.length) : 0;
        const maxScore = txs.length > 0 ? Math.max(...txs.map((t) => t.risk_score)) : 0;
        const suspiciousCount = txs.filter((t) => t.decision !== 'ALLOW').length;
        const classification: RiskLevel =
          maxScore >= 70 ? 'HIGH' : maxScore >= 30 ? 'MEDIUM' : 'LOW';

        return {
          ...customer,
          transaction_count: txs.length,
          total_volume_usd: Math.round(txs.reduce((s, t) => s + toApproxUsd(t.amount, t.currency), 0)),
          avg_risk_score: avgScore,
          max_risk_score: maxScore,
          suspicious_count: suspiciousCount,
          risk_classification: classification,
          linked_device_count: this.store.customerDevices.get(customer.id)?.size ?? 0,
          linked_ip_count: this.store.customerIps.get(customer.id)?.size ?? 0,
        };
      })
      .sort((a, b) => b.max_risk_score - a.max_risk_score);
  }

  getCustomerDetail(customerId: string) {
    const customer = this.store.customers.get(customerId);
    if (!customer) throw new NotFoundError(`Customer "${customerId}" not found.`);
    const transactions = Array.from(this.store.transactions.values())
      .filter((tx) => tx.customer_id === customerId)
      .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at))
      .map((tx) => this.toSummaryView(tx));
    const devices = Array.from(this.store.customerDevices.get(customerId) ?? [])
      .map((id) => this.store.devices.get(id))
      .filter((d): d is DeviceRecord => Boolean(d));
    const ipAddresses = Array.from(this.store.customerIps.get(customerId) ?? [])
      .map((id) => this.store.ipAddresses.get(id))
      .filter((i): i is IpAddressRecord => Boolean(i));
    return { customer, transactions, devices, ip_addresses: ipAddresses };
  }

  listDevices() {
    return Array.from(this.store.devices.values())
      .map((device) => {
        const linkedCustomerIds = Array.from(this.store.deviceCustomers.get(device.id) ?? []);
        const txs = Array.from(this.store.transactions.values()).filter(
          (tx) => tx.device_id === device.id,
        );
        return {
          ...device,
          linked_accounts_count: linkedCustomerIds.length,
          linked_customers: linkedCustomerIds
            .map((id) => this.store.customers.get(id))
            .filter((c): c is CustomerRecord => Boolean(c))
            .map((c) => ({ id: c.id, external_id: c.external_id, full_name: c.full_name })),
          transaction_count: txs.length,
          avg_risk_score:
            txs.length > 0 ? Math.round(txs.reduce((s, t) => s + t.risk_score, 0) / txs.length) : 0,
        };
      })
      .sort((a, b) => a.reputation_score - b.reputation_score);
  }

  listIpIntelligence() {
    return Array.from(this.store.ipAddresses.values())
      .map((ip) => {
        const txs = Array.from(this.store.transactions.values()).filter(
          (tx) => tx.ip_address_id === ip.id,
        );
        return {
          ...ip,
          transaction_count: txs.length,
          recent_transactions: txs
            .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at))
            .slice(0, 5)
            .map((tx) => this.toSummaryView(tx)),
        };
      })
      .sort((a, b) => a.reputation_score - b.reputation_score);
  }

  lookupIp(ipAddress: string) {
    const existingId = this.store.ipAddressesByValue.get(ipAddress.trim());
    if (existingId) {
      const ip = this.store.ipAddresses.get(existingId)!;
      const txs = Array.from(this.store.transactions.values())
        .filter((tx) => tx.ip_address_id === ip.id)
        .map((tx) => this.toSummaryView(tx));
      return { found: true, record: ip, transactions: txs };
    }
    return {
      found: false,
      record: null,
      transactions: [],
      message: `IP "${ipAddress}" not present in local intelligence registry. External IPinfo provider is not configured (graceful fallback).`,
    };
  }

  // --- Phase 10: Analytics & Audit ---
  getOverviewAnalytics() {
    const allTxs = Array.from(this.store.transactions.values());
    const approved = allTxs.filter((t) => t.decision === 'ALLOW');
    const flagged = allTxs.filter((t) => t.decision === 'REVIEW');
    const blocked = allTxs.filter((t) => t.decision === 'BLOCK');

    const totalUsdExposure = Math.round(
      allTxs
        .filter((t) => t.decision !== 'ALLOW')
        .reduce((sum, t) => sum + toApproxUsd(t.amount, t.currency), 0),
    );
    const totalUsdVolume = Math.round(
      allTxs.reduce((sum, t) => sum + toApproxUsd(t.amount, t.currency), 0),
    );

    // Daily volume series
    const byDay = new Map<string, { date: string; allow: number; review: number; block: number; volume_usd: number }>();
    for (const tx of allTxs) {
      const day = tx.occurred_at.slice(0, 10);
      const bucket = byDay.get(day) ?? { date: day, allow: 0, review: 0, block: 0, volume_usd: 0 };
      if (tx.decision === 'ALLOW') bucket.allow += 1;
      if (tx.decision === 'REVIEW') bucket.review += 1;
      if (tx.decision === 'BLOCK') bucket.block += 1;
      bucket.volume_usd = Math.round(bucket.volume_usd + toApproxUsd(tx.amount, tx.currency));
      byDay.set(day, bucket);
    }

    // Risk score histogram buckets
    const distribution = [
      { bucket: '0–19', count: 0, tier: 'ALLOW' },
      { bucket: '20–29', count: 0, tier: 'ALLOW' },
      { bucket: '30–49', count: 0, tier: 'REVIEW' },
      { bucket: '50–69', count: 0, tier: 'REVIEW' },
      { bucket: '70–84', count: 0, tier: 'BLOCK' },
      { bucket: '85–100', count: 0, tier: 'BLOCK' },
    ];
    for (const tx of allTxs) {
      const s = tx.risk_score;
      if (s < 20) distribution[0].count += 1;
      else if (s < 30) distribution[1].count += 1;
      else if (s < 50) distribution[2].count += 1;
      else if (s < 70) distribution[3].count += 1;
      else if (s < 85) distribution[4].count += 1;
      else distribution[5].count += 1;
    }

    const recentSuspicious = allTxs
      .filter((t) => t.decision !== 'ALLOW')
      .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at))
      .slice(0, 6)
      .map((t) => this.toSummaryView(t));

    const recentInvestigations = this.listInvestigations().slice(0, 5);

    return {
      total_transactions: allTxs.length,
      approved_count: approved.length,
      flagged_count: flagged.length,
      blocked_count: blocked.length,
      total_volume_usd: totalUsdVolume,
      financial_exposure_usd: totalUsdExposure,
      flagged_or_blocked_rate:
        allTxs.length > 0
          ? Math.round(((flagged.length + blocked.length) / allTxs.length) * 1000) / 10
          : 0,
      approval_rate:
        allTxs.length > 0 ? Math.round((approved.length / allTxs.length) * 1000) / 10 : 0,
      open_investigations: this.listInvestigations().filter(
        (i) => i.status !== 'CLOSED' && i.status !== 'RESOLVED',
      ).length,
      pending_reviews: Array.from(this.store.reviewQueue.values()).filter(
        (q) => q.status === 'PENDING',
      ).length,
      daily_series: Array.from(byDay.values()).sort((a, b) => a.date.localeCompare(b.date)),
      risk_distribution: distribution,
      recent_suspicious: recentSuspicious,
      recent_investigations: recentInvestigations,
    };
  }

  getFraudAnalytics() {
    const labeledDecisions = this.store.reviewDecisions.filter(
      (d) => d.confirmed_label === 'FRAUD' || d.confirmed_label === 'LEGITIMATE',
    );

    let tp = 0;
    let fp = 0;
    let tn = 0;
    let fn = 0;
    let confirmedFraudLossUsd = 0;

    for (const dec of labeledDecisions) {
      const predictedPositive = dec.previous_decision !== 'ALLOW';
      const actualPositive = dec.confirmed_label === 'FRAUD';
      const tx = this.store.transactions.get(dec.transaction_id);

      if (predictedPositive && actualPositive) tp += 1;
      else if (predictedPositive && !actualPositive) fp += 1;
      else if (!predictedPositive && actualPositive) fn += 1;
      else tn += 1;

      if (actualPositive && tx) {
        confirmedFraudLossUsd += toApproxUsd(tx.amount, tx.currency);
      }
    }

    const precision = tp + fp > 0 ? Math.round((tp / (tp + fp)) * 1000) / 10 : null;
    const recall = tp + fn > 0 ? Math.round((tp / (tp + fn)) * 1000) / 10 : null;
    const f1 =
      precision !== null && recall !== null && precision + recall > 0
        ? Math.round(((2 * precision * recall) / (precision + recall)) * 10) / 10
        : null;
    const fpr = fp + tn > 0 ? Math.round((fp / (fp + tn)) * 1000) / 10 : null;
    const fnr = fn + tp > 0 ? Math.round((fn / (fn + tp)) * 1000) / 10 : null;

    // Rule effectiveness
    const ruleStats = this.listRules(true).map((rule) => ({
      rule_id: rule.id,
      name: rule.name,
      category: rule.category,
      enabled: rule.enabled,
      execution_count: rule.execution_count,
      trigger_count: rule.trigger_count,
      hit_rate: rule.hit_rate,
      risk_contribution: rule.risk_contribution,
    }));

    // Analyst performance
    const byAnalyst = new Map<string, { analyst: string; total_reviews: number; approved: number; rejected: number; verification_requested: number }>();
    for (const dec of this.store.reviewDecisions) {
      const rec = byAnalyst.get(dec.analyst) ?? {
        analyst: dec.analyst,
        total_reviews: 0,
        approved: 0,
        rejected: 0,
        verification_requested: 0,
      };
      rec.total_reviews += 1;
      if (dec.action === 'APPROVE') rec.approved += 1;
      if (dec.action === 'REJECT') rec.rejected += 1;
      if (dec.action === 'REQUEST_VERIFICATION') rec.verification_requested += 1;
      byAnalyst.set(dec.analyst, rec);
    }

    return {
      overview: this.getOverviewAnalytics(),
      labeled_sample_count: labeledDecisions.length,
      confusion_matrix: { tp, fp, tn, fn },
      precision_pct: precision,
      recall_pct: recall,
      f1_score_pct: f1,
      false_positive_rate_pct: fpr,
      false_negative_rate_pct: fnr,
      confirmed_fraud_exposure_usd: Math.round(confirmedFraudLossUsd),
      rule_effectiveness: ruleStats,
      analyst_performance: Array.from(byAnalyst.values()),
    };
  }

  listAuditLogs(filters: { action?: string; resource_type?: string; actor?: string; limit?: number }) {
    const limit = Math.min(200, Math.max(1, filters.limit ?? 100));
    return this.store.auditLogs
      .filter((entry) => {
        if (filters.action && !entry.action.toLowerCase().includes(filters.action.toLowerCase())) {
          return false;
        }
        if (filters.resource_type && entry.resource_type !== filters.resource_type) {
          return false;
        }
        if (filters.actor && !entry.actor.toLowerCase().includes(filters.actor.toLowerCase())) {
          return false;
        }
        return true;
      })
      .slice(0, limit);
  }

  // --- Settings & RBAC Users ---
  getSettings(): SystemSettingsRecord {
    return this.store.settings;
  }

  updateSettings(input: UpdateSettingsInput, actor: ActorContext = DEFAULT_ACTOR): SystemSettingsRecord {
    if (input.low_threshold_max >= input.medium_threshold_max) {
      throw new ValidationError('low_threshold_max must be strictly less than medium_threshold_max.');
    }
    const prev = { ...this.store.settings };
    const updated: SystemSettingsRecord = {
      ...input,
      updated_by: actor.name,
      updated_at: new Date().toISOString(),
    };
    this.store.settings = updated;
    this.recordAudit(actor, 'SETTINGS_UPDATED', 'settings', 'global', prev, { ...updated });
    this.store.commit();
    return updated;
  }

  listUsers() {
    return Array.from(this.store.users.values()).map(({ password_hash: _pw, ...safe }) => safe);
  }

  createUser(input: CreateUserInput, actor: ActorContext = DEFAULT_ACTOR) {
    const exists = Array.from(this.store.users.values()).some(
      (u) => u.email.toLowerCase() === input.email.toLowerCase(),
    );
    if (exists) {
      throw new ValidationError(`A user with email "${input.email}" already exists.`);
    }
    const user: UserRecord = {
      id: crypto.randomUUID(),
      full_name: input.full_name,
      email: input.email,
      role: input.role,
      department: input.department,
      password_hash: hashPassword(input.password || crypto.randomBytes(12).toString('hex')),
      active: true,
      created_at: new Date().toISOString(),
      last_login_at: null,
    };
    this.store.users.set(user.id, user);
    this.recordAudit(actor, 'USER_CREATED', 'user', user.id, null, {
      email: user.email,
      role: user.role,
    });
    this.store.commit();
    const { password_hash: _pw, ...safe } = user;
    return safe;
  }

  updateUser(
    id: string,
    input: { role?: UserRole; active?: boolean; department?: string },
    actor: ActorContext = DEFAULT_ACTOR,
  ) {
    const existing = this.store.users.get(id);
    if (!existing) throw new NotFoundError(`User "${id}" not found.`);
    const prev = { role: existing.role, active: existing.active, department: existing.department };
    const updated: UserRecord = {
      ...existing,
      role: input.role ?? existing.role,
      active: input.active ?? existing.active,
      department: input.department ?? existing.department,
    };
    this.store.users.set(id, updated);
    this.recordAudit(actor, 'USER_UPDATED', 'user', id, prev, {
      role: updated.role,
      active: updated.active,
      department: updated.department,
    });
    this.store.commit();
    const { password_hash: _pw, ...safe } = updated;
    return safe;
  }

  getHealth() {
    return {
      status: 'OK',
      service: 'risk-desk-api',
      timestamp: new Date().toISOString(),
      components: {
        api: { status: 'HEALTHY', runtime: 'node-express' },
        database: {
          status: 'IN_MEMORY_STORE',
          mode: this.store.storageKind,
          external_postgres: 'NOT_CONFIGURED',
        },
        redis: {
          status: 'FALLBACK_LOCAL',
          external_redis: 'NOT_CONFIGURED',
        },
        kafka: {
          status: 'IN_PROCESS_BROKER',
          topics_count: this.eventBus.getTopicStats().length,
          dlq_count: this.eventBus.getDeadLetterQueue().length,
          external_kafka: 'NOT_CONFIGURED',
        },
      },
    };
  }
}

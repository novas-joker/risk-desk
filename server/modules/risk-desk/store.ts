import fs from 'node:fs';
import path from 'node:path';
import type {
  AuditLogRecord,
  CustomerRecord,
  DeviceRecord,
  IdempotencyRecord,
  InvestigationRecord,
  IpAddressRecord,
  ReviewDecisionRecord,
  ReviewQueueItemRecord,
  RiskAssessmentRecord,
  RiskRuleRecord,
  RiskRuleVersionRecord,
  RuleExecutionRecord,
  SystemSettingsRecord,
  TransactionEventRecord,
  TransactionRecord,
  UserRecord,
} from './domain.ts';
import { DEFAULT_SETTINGS } from './seed-data.ts';

interface PersistedSnapshot {
  users: UserRecord[];
  customers: CustomerRecord[];
  devices: DeviceRecord[];
  ipAddresses: IpAddressRecord[];
  customerDevices: Array<[string, string[]]>;
  customerIps: Array<[string, string[]]>;
  deviceCustomers: Array<[string, string[]]>;
  transactions: TransactionRecord[];
  events: TransactionEventRecord[];
  idempotency: IdempotencyRecord[];
  rules: RiskRuleRecord[];
  ruleVersions: RiskRuleVersionRecord[];
  ruleExecutions: RuleExecutionRecord[];
  assessments: RiskAssessmentRecord[];
  investigations: InvestigationRecord[];
  reviewQueue: ReviewQueueItemRecord[];
  reviewDecisions: ReviewDecisionRecord[];
  auditLogs: AuditLogRecord[];
  settings: SystemSettingsRecord;
  caseSeq: number;
}

/**
 * Repository store holding all Risk Desk aggregates in memory with optional
 * atomic JSON snapshot persistence (used when no external PostgreSQL instance
 * is configured).
 */
export class RiskDeskStore {
  public readonly users = new Map<string, UserRecord>();
  public readonly customers = new Map<string, CustomerRecord>();
  public readonly customersByExternalId = new Map<string, string>();
  public readonly devices = new Map<string, DeviceRecord>();
  public readonly devicesByFingerprint = new Map<string, string>();
  public readonly ipAddresses = new Map<string, IpAddressRecord>();
  public readonly ipAddressesByValue = new Map<string, string>();
  public readonly customerDevices = new Map<string, Set<string>>();
  public readonly customerIps = new Map<string, Set<string>>();
  public readonly deviceCustomers = new Map<string, Set<string>>();
  public readonly transactions = new Map<string, TransactionRecord>();
  public readonly events = new Map<string, TransactionEventRecord[]>();
  public readonly idempotency = new Map<string, IdempotencyRecord>();
  public readonly rules = new Map<string, RiskRuleRecord>();
  public readonly ruleVersions = new Map<string, RiskRuleVersionRecord[]>();
  public readonly ruleExecutions: RuleExecutionRecord[] = [];
  public readonly assessments = new Map<string, RiskAssessmentRecord[]>();
  public readonly investigations = new Map<string, InvestigationRecord>();
  public readonly reviewQueue = new Map<string, ReviewQueueItemRecord>();
  public readonly reviewDecisions: ReviewDecisionRecord[] = [];
  public readonly auditLogs: AuditLogRecord[] = [];
  public settings: SystemSettingsRecord = { ...DEFAULT_SETTINGS };
  public caseSeq = 1001;

  public readonly storageKind: 'in-memory' | 'snapshot-file';
  private readonly snapshotPath: string | null;

  constructor(snapshotPath: string | null) {
    this.snapshotPath = snapshotPath;
    this.storageKind = snapshotPath ? 'snapshot-file' : 'in-memory';
  }

  hasPersistedData(): boolean {
    return this.snapshotPath !== null && fs.existsSync(this.snapshotPath);
  }

  loadSnapshot(): boolean {
    if (!this.snapshotPath || !fs.existsSync(this.snapshotPath)) {
      return false;
    }
    try {
      const raw = fs.readFileSync(this.snapshotPath, 'utf8');
      const data = JSON.parse(raw) as PersistedSnapshot;

      for (const u of data.users) this.users.set(u.id, u);
      for (const c of data.customers) {
        this.customers.set(c.id, c);
        this.customersByExternalId.set(c.external_id, c.id);
      }
      for (const d of data.devices) {
        this.devices.set(d.id, d);
        this.devicesByFingerprint.set(d.fingerprint_hash, d.id);
      }
      for (const ip of data.ipAddresses) {
        this.ipAddresses.set(ip.id, ip);
        this.ipAddressesByValue.set(ip.ip_address, ip.id);
      }
      for (const [k, vals] of data.customerDevices) this.customerDevices.set(k, new Set(vals));
      for (const [k, vals] of data.customerIps) this.customerIps.set(k, new Set(vals));
      for (const [k, vals] of data.deviceCustomers) this.deviceCustomers.set(k, new Set(vals));
      for (const tx of data.transactions) this.transactions.set(tx.id, tx);
      for (const ev of data.events) {
        const list = this.events.get(ev.transaction_id) ?? [];
        list.push(ev);
        this.events.set(ev.transaction_id, list);
      }
      for (const rec of data.idempotency) this.idempotency.set(rec.key, rec);
      for (const rule of data.rules) this.rules.set(rule.id, rule);
      for (const ver of data.ruleVersions) {
        const list = this.ruleVersions.get(ver.rule_id) ?? [];
        list.push(ver);
        this.ruleVersions.set(ver.rule_id, list);
      }
      this.ruleExecutions.push(...data.ruleExecutions);
      for (const a of data.assessments) {
        const list = this.assessments.get(a.transaction_id) ?? [];
        list.push(a);
        this.assessments.set(a.transaction_id, list);
      }
      for (const inv of data.investigations) this.investigations.set(inv.id, inv);
      for (const rq of data.reviewQueue) this.reviewQueue.set(rq.transaction_id, rq);
      this.reviewDecisions.push(...data.reviewDecisions);
      this.auditLogs.push(...data.auditLogs);
      if (data.settings) this.settings = data.settings;
      if (typeof data.caseSeq === 'number') this.caseSeq = data.caseSeq;
      return true;
    } catch {
      return false;
    }
  }

  commit(): void {
    if (!this.snapshotPath) return;
    try {
      const dir = path.dirname(this.snapshotPath);
      fs.mkdirSync(dir, { recursive: true });
      const snapshot: PersistedSnapshot = {
        users: Array.from(this.users.values()),
        customers: Array.from(this.customers.values()),
        devices: Array.from(this.devices.values()),
        ipAddresses: Array.from(this.ipAddresses.values()),
        customerDevices: Array.from(this.customerDevices.entries()).map(([k, v]) => [k, Array.from(v)]),
        customerIps: Array.from(this.customerIps.entries()).map(([k, v]) => [k, Array.from(v)]),
        deviceCustomers: Array.from(this.deviceCustomers.entries()).map(([k, v]) => [k, Array.from(v)]),
        transactions: Array.from(this.transactions.values()),
        events: Array.from(this.events.values()).flat(),
        idempotency: Array.from(this.idempotency.values()),
        rules: Array.from(this.rules.values()),
        ruleVersions: Array.from(this.ruleVersions.values()).flat(),
        ruleExecutions: this.ruleExecutions.slice(-2000),
        assessments: Array.from(this.assessments.values()).flat(),
        investigations: Array.from(this.investigations.values()),
        reviewQueue: Array.from(this.reviewQueue.values()),
        reviewDecisions: this.reviewDecisions,
        auditLogs: this.auditLogs.slice(0, 2000),
        settings: this.settings,
        caseSeq: this.caseSeq,
      };
      const tmp = `${this.snapshotPath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(snapshot), 'utf8');
      fs.renameSync(tmp, this.snapshotPath);
    } catch {
      // Non-fatal persistence failure in ephemeral container
    }
  }

  linkCustomerDevice(customerId: string, deviceId: string): boolean {
    const custSet = this.customerDevices.get(customerId) ?? new Set<string>();
    const isNewForCustomer = !custSet.has(deviceId);
    custSet.add(deviceId);
    this.customerDevices.set(customerId, custSet);

    const devSet = this.deviceCustomers.get(deviceId) ?? new Set<string>();
    devSet.add(customerId);
    this.deviceCustomers.set(deviceId, devSet);
    return isNewForCustomer;
  }

  linkCustomerIp(customerId: string, ipId: string): void {
    const ipSet = this.customerIps.get(customerId) ?? new Set<string>();
    ipSet.add(ipId);
    this.customerIps.set(customerId, ipSet);
  }

  appendEvent(event: TransactionEventRecord): void {
    const list = this.events.get(event.transaction_id) ?? [];
    list.push(event);
    this.events.set(event.transaction_id, list);
  }

  appendAssessment(assessment: RiskAssessmentRecord): void {
    const list = this.assessments.get(assessment.transaction_id) ?? [];
    list.push(assessment);
    this.assessments.set(assessment.transaction_id, list);
  }

  nextCaseNumber(): string {
    const num = this.caseSeq;
    this.caseSeq += 1;
    return `CASE-${num}`;
  }
}

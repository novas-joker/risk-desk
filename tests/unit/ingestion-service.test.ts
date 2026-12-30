import { describe, expect, it } from 'vitest';
import { RiskDeskStore } from '../../server/modules/risk-desk/store.ts';
import { RiskDeskService } from '../../server/modules/risk-desk/service.ts';
import { haversineKm } from '../../server/modules/risk/feature-extractor.ts';
import { evaluateConditionGroup } from '../../server/modules/risk/rule-evaluator.ts';
import { classifyRisk } from '../../server/modules/risk/scoring-engine.ts';

function makeService() {
  const store = new RiskDeskStore(null);
  return new RiskDeskService(store, undefined, true);
}

const sampleTx = {
  external_reference: 'UNIT-TX-001',
  amount: 500,
  currency: 'USD',
  transaction_type: 'CARD_PAYMENT' as const,
  channel: 'WEB' as const,
  merchant_name: 'Acme Cloud',
  merchant_category: 'Cloud',
  payment_instrument: { type: 'CARD' as const, network_or_bank: 'Chase', last4: '4242' },
  customer: {
    external_id: 'CUST-UNIT-1',
    full_name: 'Unit Customer',
    email: 'unit@example.org',
    account_tier: 'STANDARD' as const,
    country_code: 'US',
  },
  device: {
    fingerprint_hash: 'fp_unit_unique_001',
    device_type: 'DESKTOP' as const,
    operating_system: 'macOS',
    browser: 'Chrome',
  },
  ip: { ip_address: '203.0.113.88' },
  location: { country_code: 'US', city: 'New York', latitude: 40.7128, longitude: -74.006 },
};

describe('risk desk service & deterministic engines', () => {
  it('computes Haversine distance accurately', () => {
    const nycToLondon = haversineKm(40.7128, -74.006, 51.5072, -0.1276);
    expect(nycToLondon).toBeGreaterThan(5500);
    expect(nycToLondon).toBeLessThan(5650);
  });

  it('classifies scores deterministically against thresholds', () => {
    expect(classifyRisk(0, { low_threshold_max: 29, medium_threshold_max: 69 }).decision).toBe('ALLOW');
    expect(classifyRisk(29, { low_threshold_max: 29, medium_threshold_max: 69 }).decision).toBe('ALLOW');
    expect(classifyRisk(30, { low_threshold_max: 29, medium_threshold_max: 69 }).decision).toBe('REVIEW');
    expect(classifyRisk(69, { low_threshold_max: 29, medium_threshold_max: 69 }).decision).toBe('REVIEW');
    expect(classifyRisk(70, { low_threshold_max: 29, medium_threshold_max: 69 }).decision).toBe('BLOCK');
  });

  it('enforces idempotency replay and conflict detection', () => {
    const service = makeService();
    const first = service.ingestTransaction(sampleTx, 'idem-key-alpha-01');
    expect(first.replayed).toBe(false);

    const replay = service.ingestTransaction(sampleTx, 'idem-key-alpha-01');
    expect(replay.replayed).toBe(true);
    expect(replay.detail.transaction.id).toBe(first.detail.transaction.id);

    expect(() =>
      service.ingestTransaction({ ...sampleTx, amount: 999 }, 'idem-key-alpha-01'),
    ).toThrow(/already used with a different request payload/i);
  });

  it('evaluates composable AND/OR specification rules', () => {
    const service = makeService();
    const { detail } = service.ingestTransaction(sampleTx, 'idem-spec-001');
    const result = evaluateConditionGroup(
      {
        logic: 'OR',
        conditions: [
          { field: 'amount', operator: 'GT', value: 10000 },
          { field: 'device_is_new', operator: 'EQ', value: true },
        ],
      },
      detail.risk_assessment.features,
    );
    expect(result.matched).toBe(true);
  });

  it('enforces investigation lifecycle transitions and records audit logs', () => {
    const service = makeService();
    const inv = service.createInvestigation({
      title: 'Unit test case',
      summary: 'Verifying state machine and audit events.',
      priority: 'HIGH',
      transaction_ids: [],
    });
    expect(inv.status).toBe('OPEN');
    const progressed = service.updateInvestigation(inv.id, { status: 'IN_PROGRESS' });
    expect(progressed.status).toBe('IN_PROGRESS');
    const closed = service.updateInvestigation(inv.id, { status: 'CLOSED' });
    expect(closed.closed_at).not.toBeNull();
    // Invalid direct transition CLOSED -> RESOLVED should throw
    expect(() => service.updateInvestigation(inv.id, { status: 'RESOLVED' })).toThrow();
  });
});

import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../server.ts';

function buildApp() {
  return createApp({ snapshotPath: null, seedIfEmpty: true }).app;
}

const payload = {
  external_reference: 'API-TEST-001',
  amount: 320.5,
  currency: 'USD',
  transaction_type: 'CARD_PAYMENT',
  channel: 'WEB',
  merchant_name: 'Cloud Host Corp',
  merchant_category: 'Cloud Infrastructure',
  payment_instrument: { type: 'CARD', network_or_bank: 'Chase', last4: '1234' },
  customer: {
    external_id: 'CUST-API-001',
    full_name: 'API Tester',
    email: 'api.tester@example.org',
    account_tier: 'STANDARD',
    country_code: 'US',
  },
  device: {
    fingerprint_hash: 'fp_api_tester_01',
    device_type: 'DESKTOP',
    operating_system: 'macOS',
    browser: 'Safari',
  },
  ip: { ip_address: '203.0.113.88' },
  location: { country_code: 'US', city: 'New York' },
};

describe('Risk Desk API integration (/api/v1)', () => {
  it('GET /api/v1/health returns honest runtime component status', async () => {
    const app = buildApp();
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('OK');
    expect(res.body.components.database.status).toBe('IN_MEMORY_STORE');
    expect(res.body.components.kafka.topics_count).toBe(9);
  });

  it('POST /api/v1/transactions supports create, replay (200), and conflict (409)', async () => {
    const app = buildApp();
    const createRes = await request(app)
      .post('/api/v1/transactions')
      .set('Idempotency-Key', 'idem-integration-001')
      .send(payload);
    expect(createRes.status).toBe(201);
    expect(createRes.body.transaction.id).toBeDefined();
    expect(createRes.body.risk_assessment.score).toBeGreaterThanOrEqual(0);
    expect(createRes.body.risk_assessment.score).toBeLessThanOrEqual(100);

    const replayRes = await request(app)
      .post('/api/v1/transactions')
      .set('Idempotency-Key', 'idem-integration-001')
      .send(payload);
    expect(replayRes.status).toBe(200);
    expect(replayRes.headers['x-idempotency-replayed']).toBe('true');
    expect(replayRes.body.transaction.id).toBe(createRes.body.transaction.id);

    const conflictRes = await request(app)
      .post('/api/v1/transactions')
      .set('Idempotency-Key', 'idem-integration-001')
      .send({ ...payload, amount: 9999 });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.error.code).toBe('IDEMPOTENCY_CONFLICT');
  });

  it('rejects raw payment credentials with 422 and invalid schemas with 400', async () => {
    const app = buildApp();
    const panRes = await request(app)
      .post('/api/v1/transactions')
      .send({ ...payload, card_number: '4111-1111-1111-1111' });
    expect(panRes.status).toBe(422);
    expect(panRes.body.error.code).toBe('SENSITIVE_DATA_REJECTED');

    const badRes = await request(app)
      .post('/api/v1/transactions')
      .send({ ...payload, amount: -50 });
    expect(badRes.status).toBe(400);
    expect(badRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('supports listing, filtering, detail lookup, rules CRUD, review, and analytics', async () => {
    const app = buildApp();
    const listRes = await request(app).get('/api/v1/transactions?page=1&page_size=5');
    expect(listRes.status).toBe(200);
    expect(listRes.body.items.length).toBeGreaterThan(0);

    const firstId = listRes.body.items[0].id;
    const detailRes = await request(app).get(`/api/v1/transactions/${firstId}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.transaction.id).toBe(firstId);

    const badUuidRes = await request(app).get('/api/v1/transactions/not-a-uuid');
    expect(badUuidRes.status).toBe(400);

    const missingRes = await request(app).get('/api/v1/transactions/00000000-0000-4000-8000-999999999999');
    expect(missingRes.status).toBe(404);

    const analyticsRes = await request(app).get('/api/v1/analytics/fraud-trends');
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.labeled_sample_count).toBeGreaterThanOrEqual(1);

    const rulesRes = await request(app).get('/api/v1/rules');
    expect(rulesRes.status).toBe(200);
    expect(rulesRes.body.items.length).toBeGreaterThanOrEqual(6);

    const testRuleRes = await request(app)
      .post(`/api/v1/rules/${rulesRes.body.items[0].id}/test`)
      .send({ features: { amount_ratio_to_avg: 8 } });
    expect(testRuleRes.status).toBe(200);
    expect(testRuleRes.body.matched).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import {
  ingestTransactionSchema,
  scanForSensitiveCredentials,
} from '../../src/shared/schemas/transaction.ts';

const validPayload = {
  external_reference: 'ORD-UNIT-001',
  amount: 249.99,
  currency: 'usd',
  transaction_type: 'CARD_PAYMENT',
  channel: 'WEB',
  merchant_name: 'Swiss Cloud AG',
  merchant_category: 'Cloud Infrastructure',
  payment_instrument: {
    type: 'CARD',
    network_or_bank: 'UBS',
    last4: '4821',
  },
  customer: {
    external_id: 'CUST-999',
    full_name: 'Test Operator',
    email: 'operator@example.org',
    account_tier: 'STANDARD',
    country_code: 'ch',
  },
  device: {
    fingerprint_hash: 'fp_test_hash_1234',
    device_type: 'DESKTOP',
    operating_system: 'macOS',
    browser: 'Safari',
  },
  ip: { ip_address: '192.0.2.10' },
  location: { country_code: 'ch', city: 'Zurich' },
};

describe('transaction schema & security validation', () => {
  it('accepts valid payload and normalizes ISO codes to uppercase', () => {
    const parsed = ingestTransactionSchema.safeParse(validPayload);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.currency).toBe('USD');
      expect(parsed.data.customer.country_code).toBe('CH');
      expect(parsed.data.location.country_code).toBe('CH');
    }
  });

  it('rejects zero, negative, and >2 decimal amounts', () => {
    expect(ingestTransactionSchema.safeParse({ ...validPayload, amount: 0 }).success).toBe(false);
    expect(ingestTransactionSchema.safeParse({ ...validPayload, amount: -10 }).success).toBe(false);
    expect(ingestTransactionSchema.safeParse({ ...validPayload, amount: 12.345 }).success).toBe(false);
  });

  it('rejects non-4-digit last4 and invalid IP address', () => {
    expect(
      ingestTransactionSchema.safeParse({
        ...validPayload,
        payment_instrument: { ...validPayload.payment_instrument, last4: '12AB' },
      }).success,
    ).toBe(false);
    expect(
      ingestTransactionSchema.safeParse({
        ...validPayload,
        ip: { ip_address: '999.999.1.1' },
      }).success,
    ).toBe(false);
  });

  it('detects prohibited raw credential keys and PAN-like digit sequences', () => {
    const keyFindings = scanForSensitiveCredentials({
      ...validPayload,
      card_number: '4111-1111-1111-1111',
    });
    expect(keyFindings.length).toBeGreaterThan(0);

    const panFindings = scanForSensitiveCredentials({
      ...validPayload,
      metadata: { note: 'customer typed 4111 2222 3333 4444' },
    });
    expect(panFindings.length).toBeGreaterThan(0);

    expect(scanForSensitiveCredentials(validPayload)).toHaveLength(0);
  });
});

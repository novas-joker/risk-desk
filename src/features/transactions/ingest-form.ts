import { z } from 'zod';
import type { IngestTransactionInput } from '../../shared/schemas/transaction.ts';

export const CHANNEL_OPTIONS = ['WEB', 'MOBILE', 'POS', 'API', 'ATM'] as const;
export const TYPE_OPTIONS = [
  'CARD_PAYMENT',
  'WIRE_TRANSFER',
  'ACH',
  'WALLET_TRANSFER',
  'ATM_WITHDRAWAL',
] as const;

export const ingestFormSchema = z.object({
  idempotency_key: z.string().trim().optional(),
  external_reference: z.string().trim().optional(),
  amount: z.number().finite().positive('Amount must be greater than 0'),
  currency: z.string().trim().length(3, 'Use 3-letter ISO code'),
  transaction_type: z.enum(TYPE_OPTIONS),
  channel: z.enum(CHANNEL_OPTIONS),
  merchant_name: z.string().trim().min(2, 'Merchant name required'),
  merchant_category: z.string().trim().min(2, 'Category required'),
  instrument_type: z.enum(['CARD', 'BANK_ACCOUNT', 'DIGITAL_WALLET']),
  network_or_bank: z.string().trim().min(2, 'Issuer required'),
  last4: z.string().trim().regex(/^\d{4}$/, 'Exactly 4 digits required'),
  customer_external_id: z.string().trim().min(2),
  customer_name: z.string().trim().min(2),
  customer_email: z.string().trim().email(),
  customer_tier: z.enum(['STANDARD', 'PREMIUM', 'ENTERPRISE']),
  customer_country: z.string().trim().length(2),
  device_fingerprint: z.string().trim().optional(),
  ip_address: z.string().trim().optional(),
  location_country: z.string().trim().length(2),
  location_city: z.string().trim().min(1),
});

export type IngestFormValues = z.infer<typeof ingestFormSchema>;

export function defaultIngestForm(): IngestFormValues {
  return {
    idempotency_key: `idem-${crypto.randomUUID().slice(0, 12)}`,
    external_reference: `ORD-2026-${Math.floor(1000 + Math.random() * 8999)}`,
    amount: 450,
    currency: 'USD',
    transaction_type: 'CARD_PAYMENT',
    channel: 'WEB',
    merchant_name: 'Cloudflare Enterprise',
    merchant_category: 'Cloud Infrastructure',
    instrument_type: 'CARD',
    network_or_bank: 'Chase Bank',
    last4: '5510',
    customer_external_id: 'CUST-10114',
    customer_name: 'Nadia Al-Mansoor',
    customer_email: 'nadia.almansoor@example.org',
    customer_tier: 'STANDARD',
    customer_country: 'US',
    device_fingerprint: 'fp_us_win_77d103ac',
    ip_address: '203.0.113.88',
    location_country: 'US',
    location_city: 'New York',
  };
}

export function buildPayload(values: IngestFormValues): IngestTransactionInput {
  return {
    external_reference: values.external_reference || undefined,
    amount: values.amount,
    currency: values.currency.toUpperCase(),
    transaction_type: values.transaction_type,
    channel: values.channel,
    merchant_name: values.merchant_name,
    merchant_category: values.merchant_category,
    payment_instrument: {
      type: values.instrument_type,
      network_or_bank: values.network_or_bank,
      last4: values.last4,
    },
    customer: {
      external_id: values.customer_external_id,
      full_name: values.customer_name,
      email: values.customer_email,
      account_tier: values.customer_tier,
      country_code: values.customer_country.toUpperCase(),
    },
    device: values.device_fingerprint
      ? {
          fingerprint_hash: values.device_fingerprint,
          device_type: 'DESKTOP',
          operating_system: 'macOS / Linux',
          browser: 'Chrome',
        }
      : undefined,
    ip: values.ip_address ? { ip_address: values.ip_address } : undefined,
    location: {
      country_code: values.location_country.toUpperCase(),
      city: values.location_city,
    },
  };
}

import { z } from 'zod';

export const TRANSACTION_TYPES = [
  'CARD_PAYMENT',
  'WIRE_TRANSFER',
  'ACH',
  'WALLET_TRANSFER',
  'ATM_WITHDRAWAL',
] as const;

export const TRANSACTION_CHANNELS = ['WEB', 'MOBILE', 'POS', 'API', 'ATM'] as const;

export const TRANSACTION_STATUSES = ['RECEIVED', 'VALIDATED'] as const;

export const INSTRUMENT_TYPES = ['CARD', 'BANK_ACCOUNT', 'DIGITAL_WALLET'] as const;

export const ACCOUNT_TIERS = ['STANDARD', 'PREMIUM', 'ENTERPRISE'] as const;

export const DEVICE_TYPES = ['DESKTOP', 'MOBILE', 'TABLET', 'TERMINAL', 'UNKNOWN'] as const;

export const SORT_FIELDS = [
  'created_at',
  'occurred_at',
  'amount',
  'currency',
  'merchant_name',
  'status',
] as const;

export const SORT_DIRECTIONS = ['asc', 'desc'] as const;

export type TransactionType = (typeof TRANSACTION_TYPES)[number];
export type TransactionChannel = (typeof TRANSACTION_CHANNELS)[number];
export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number];
export type InstrumentType = (typeof INSTRUMENT_TYPES)[number];
export type AccountTier = (typeof ACCOUNT_TIERS)[number];
export type DeviceType = (typeof DEVICE_TYPES)[number];
export type SortField = (typeof SORT_FIELDS)[number];
export type SortDirection = (typeof SORT_DIRECTIONS)[number];

export const PROHIBITED_CREDENTIAL_KEYS = new Set([
  'card_number',
  'cardnumber',
  'pan',
  'primary_account_number',
  'cvv',
  'cvc',
  'cvv2',
  'cid',
  'security_code',
  'securitycode',
  'pin',
  'track1',
  'track2',
  'track_data',
  'magstripe',
]);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IPV4_REGEX =
  /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const IPV6_REGEX = /^([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}$|^::1$|^([0-9a-fA-F]{1,4}:)*::([0-9a-fA-F]{1,4}:)*[0-9a-fA-F]{1,4}$/;
const RAW_PAN_SEQUENCE_REGEX = /(?:^|[^\d])(?:\d[ -]?){13,19}(?:$|[^\d])/;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

export function isValidIpAddress(value: string): boolean {
  return IPV4_REGEX.test(value) || IPV6_REGEX.test(value);
}

export interface SensitiveDataFinding {
  path: string;
  reason: string;
}

/**
 * Recursively inspects an untrusted payload for prohibited raw payment
 * credential keys or PAN-like 13-19 digit sequences prior to persistence.
 */
export function scanForSensitiveCredentials(
  value: unknown,
  path = 'body',
  findings: SensitiveDataFinding[] = [],
): SensitiveDataFinding[] {
  if (value === null || value === undefined) {
    return findings;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length >= 13 && RAW_PAN_SEQUENCE_REGEX.test(trimmed)) {
      // Allow ISO timestamps or UUIDs which contain dashes and digits
      const looksLikeTimestamp = /^\d{4}-\d{2}-\d{2}T/.test(trimmed);
      const looksLikeUuid = UUID_REGEX.test(trimmed);
      if (!looksLikeTimestamp && !looksLikeUuid) {
        findings.push({
          path,
          reason: 'Contains a 13–19 digit sequence resembling a raw payment card number (PAN).',
        });
      }
    }
    return findings;
  }

  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      scanForSensitiveCredentials(item, `${path}[${index}]`, findings);
    });
    return findings;
  }

  if (typeof value === 'object') {
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      const normalizedKey = key.toLowerCase();
      const childPath = `${path}.${key}`;
      if (PROHIBITED_CREDENTIAL_KEYS.has(normalizedKey)) {
        findings.push({
          path: childPath,
          reason: `Prohibited sensitive credential field "${key}" is not allowed.`,
        });
      } else {
        scanForSensitiveCredentials(nested, childPath, findings);
      }
    }
  }

  return findings;
}

export const paymentInstrumentSchema = z.object({
  type: z.enum(INSTRUMENT_TYPES),
  network_or_bank: z.string().trim().min(2).max(64),
  last4: z
    .string()
    .trim()
    .regex(/^\d{4}$/, 'last4 must be exactly 4 digits'),
  token_reference: z.string().trim().min(4).max(128).optional(),
  card_brand: z.string().trim().min(2).max(32).optional(),
});

export const transactionLocationSchema = z.object({
  country_code: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => /^[A-Z]{2}$/.test(v), 'country_code must be a 2-letter ISO code'),
  city: z.string().trim().min(1).max(128),
  region: z.string().trim().max(128).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});

export const customerInputSchema = z.object({
  external_id: z.string().trim().min(2).max(128),
  full_name: z.string().trim().min(2).max(255),
  email: z.string().trim().email('Valid email address is required').max(255),
  account_tier: z.enum(ACCOUNT_TIERS).default('STANDARD'),
  country_code: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => /^[A-Z]{2}$/.test(v), 'country_code must be a 2-letter ISO code'),
});

export const deviceInputSchema = z.object({
  fingerprint_hash: z.string().trim().min(6).max(128),
  device_type: z.enum(DEVICE_TYPES).default('UNKNOWN'),
  operating_system: z.string().trim().min(1).max(64),
  browser: z.string().trim().min(1).max(64),
});

export const ipInputSchema = z.object({
  ip_address: z
    .string()
    .trim()
    .refine(isValidIpAddress, 'ip_address must be a valid IPv4 or IPv6 address'),
  asn: z.string().trim().max(64).optional(),
  isp: z.string().trim().max(128).optional(),
});

export const ingestTransactionSchema = z.object({
  external_reference: z.string().trim().min(2).max(128).optional(),
  idempotency_key: z.string().trim().min(8).max(128).optional(),
  amount: z
    .number()
    .finite('Amount must be a finite number')
    .positive('Amount must be greater than 0')
    .max(100_000_000, 'Amount exceeds maximum single ingestion threshold')
    .refine(
      (v) => Math.round(v * 100) === Number((v * 100).toFixed(6)),
      'Amount supports at most 2 decimal places',
    ),
  currency: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => /^[A-Z]{3}$/.test(v), 'currency must be a 3-letter ISO 4217 code'),
  transaction_type: z.enum(TRANSACTION_TYPES),
  channel: z.enum(TRANSACTION_CHANNELS),
  merchant_name: z.string().trim().min(2).max(255),
  merchant_category: z.string().trim().min(2).max(128),
  occurred_at: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), 'occurred_at must be a valid ISO-8601 timestamp')
    .transform((v) => new Date(v).toISOString())
    .optional(),
  payment_instrument: paymentInstrumentSchema,
  customer: customerInputSchema,
  device: deviceInputSchema.optional(),
  ip: ipInputSchema.optional(),
  location: transactionLocationSchema,
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export type IngestTransactionInput = z.infer<typeof ingestTransactionSchema>;
export type PaymentInstrument = z.infer<typeof paymentInstrumentSchema>;
export type TransactionLocation = z.infer<typeof transactionLocationSchema>;

export const listTransactionsQuerySchema = z.object({
  search: z.string().trim().max(128).optional(),
  customer_id: z.string().trim().optional(),
  min_amount: z.coerce.number().finite().nonnegative().optional(),
  max_amount: z.coerce.number().finite().nonnegative().optional(),
  currency: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .optional(),
  status: z.enum(TRANSACTION_STATUSES).optional(),
  channel: z.enum(TRANSACTION_CHANNELS).optional(),
  transaction_type: z.enum(TRANSACTION_TYPES).optional(),
  start_date: z
    .string()
    .trim()
    .refine((v) => v === '' || !Number.isNaN(Date.parse(v)), 'Invalid start_date')
    .optional(),
  end_date: z
    .string()
    .trim()
    .refine((v) => v === '' || !Number.isNaN(Date.parse(v)), 'Invalid end_date')
    .optional(),
  sort_by: z.enum(SORT_FIELDS).default('occurred_at'),
  sort_dir: z.enum(SORT_DIRECTIONS).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(15),
});

export type ListTransactionsQuery = z.infer<typeof listTransactionsQuerySchema>;

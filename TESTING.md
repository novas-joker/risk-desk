# Risk Desk — Testing Strategy (Phase 1)

## Automated Test Suites

Run all tests with:

```bash
npm test
```

### 1. Schema & Security Unit Tests (`tests/unit/transaction-schema.test.ts`)
- Accepts valid card payment, wire transfer, ACH, wallet, and ATM payloads.
- Rejects negative, zero, non-finite, or >2-decimal amounts.
- Rejects invalid ISO currency codes and malformed IP addresses.
- Rejects prohibited credential field names (`card_number`, `pan`, `cvv`, `cvc`, `pin`).
- Rejects raw 13–19 digit sequences embedded in metadata/reference/notes strings.
- Validates `last4` strictly as 4 ASCII digits.

### 2. Service Unit Tests (`tests/unit/ingestion-service.test.ts`)
- Persists new transaction with generated UUID, UTC timestamps, and `status = VALIDATED`.
- Links customer, device, and IP records and updates `last_seen_at`.
- Records ordered ingestion events (`TRANSACTION_RECEIVED`, `SCHEMA_VALIDATED`, `ENTITY_LINKED`, `READY_FOR_RISK_ASSESSMENT`).
- Replays identical `Idempotency-Key` + payload without creating duplicates and appends `IDEMPOTENT_REPLAY` event.
- Throws `IdempotencyConflictError` when `Idempotency-Key` is reused with a different payload.
- Supports search, customer filter, amount range, date range, channel/currency/status filters, sorting, and pagination accurately.

### 3. API Integration Tests (`tests/integration/transactions-api.test.ts`)
- `POST /api/v1/transactions` returns `201 Created` with full detail envelope.
- `POST /api/v1/transactions` with matching `Idempotency-Key` returns `200 OK` and `X-Idempotency-Replayed: true`.
- `POST /api/v1/transactions` with conflicting payload on same `Idempotency-Key` returns `409 Conflict`.
- `POST /api/v1/transactions` with raw PAN returns `422 Unprocessable Entity`.
- `POST /api/v1/transactions` with invalid schema returns `400 Bad Request`.
- `GET /api/v1/transactions` returns paginated, filtered, sorted results.
- `GET /api/v1/transactions/:id` returns `200` for valid record, `400` for malformed UUID, `404` for missing UUID.
- `GET /api/v1/health` returns honest status without fabricated Redis/Kafka connectivity.

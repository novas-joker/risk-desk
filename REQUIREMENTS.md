# Risk Desk — Phase 1 Requirements (Transaction Ingestion)

## Objective

Establish a reliable, validated, idempotent transaction ingestion pipeline with clean domain boundaries, full relational schema specification, immutable ingestion event timelines, and a Swiss-grid operator interface for inspecting and ingesting transactions.

## Functional Requirements

### FR-1.1 Transaction Ingestion
- Accept transaction payloads via `POST /api/v1/transactions`.
- Validate required fields: `external_reference` (optional), `customer_id` (UUID or resolvable reference), `amount` (positive finite decimal, up to 2 fractional digits), `currency` (ISO 4217 3-letter uppercase code), `transaction_type`, `channel`, `merchant_name`, `merchant_category`, payment instrument metadata (type, masked `last4`, provider/network token reference), device metadata (fingerprint hash, OS, browser, device type), IP address (IPv4/IPv6), and geolocation (`country_code`, `city`, optional `latitude`/`longitude`).
- Assign UUID v4 identifiers for `transaction_id` and UTC ISO-8601 timestamps for `occurred_at` and `created_at`.

### FR-1.2 Idempotency Enforcement
- Accept an idempotency key via the `Idempotency-Key` HTTP header (preferred) or `idempotency_key` payload field.
- Compute a canonical SHA-256 hash of the validated request body.
- Same idempotency key + same request hash → return HTTP `200 OK` with the previously stored transaction and `X-Idempotency-Replayed: true`.
- Same idempotency key + different request hash → return HTTP `409 Conflict` with error code `IDEMPOTENCY_CONFLICT`.

### FR-1.3 Sensitive Payment Credential Protection
- Never store raw PANs (card numbers), CVV/CVC values, PINs, or magnetic stripe data.
- Reject payloads containing suspected raw PAN sequences (13–19 contiguous digits, with or without spaces/hyphens) or prohibited keys (`card_number`, `pan`, `cvv`, `cvc`, `pin`, `security_code`) with HTTP `422 Unprocessable Entity`.

### FR-1.4 Entity Reference Linking
- Link every ingested transaction to a `Customer`, `Device` (if fingerprint supplied), and `IpAddress` record.
- Update `last_seen_at` UTC timestamps on linked entities without losing historical association records.

### FR-1.5 Immutable Ingestion Event Timeline
- Record timestamped lifecycle events per transaction: `TRANSACTION_RECEIVED`, `SCHEMA_VALIDATED`, `ENTITY_LINKED`, and `QUEUED_FOR_PHASE2_ASSESSMENT`.
- Record idempotent replay attempts in the event timeline without mutating the transaction record.

### FR-1.6 Transaction Listing, Filtering, Sorting, and Detail Lookup
- Support `GET /api/v1/transactions` with:
  - Search by `transaction_id`, `external_reference`, `merchant_name`, or `customer_id`.
  - Filtering by `customer_id`, `min_amount`, `max_amount`, `currency`, `status`, `channel`, `transaction_type`, `start_date`, `end_date`.
  - Sorting by `created_at`, `occurred_at`, `amount`, `currency`, `merchant_name`, `status` (`asc`/`desc`).
  - Pagination (`page`, `page_size` capped at 100).
- Support `GET /api/v1/transactions/{transaction_id}` returning full transaction, customer, device, IP, location, and ingestion event timeline records.

### FR-1.7 Frontend Ingestion Workspace
- Provide a Swiss International Typographic Style interface with `/transactions` ledger, multi-field filters, sortable columns, server-side pagination, transaction ingestion form drawer with client-side Zod validation, `/transactions/:transactionId` detail view, and `/overview` live Phase 1 ingestion summary.

## Non-Functional Requirements

- **Timestamps**: All persisted and API timestamps use UTC ISO-8601 format.
- **Error Contract**: Consistent JSON envelope `{ error: { code, message, details?, request_id, timestamp } }`.
- **Architecture**: Repository Pattern + Dependency Inversion so storage backends can be swapped cleanly without changing service or HTTP layers.
- **UI Accessibility & Integrity**: WCAG AA contrast, tabular numerals for all numeric/ID/timestamp columns, zero external icon libraries, loading/empty/error states on every view.

## Out of Scope for Phase 1

The following belong to subsequent phases and are intentionally **not** implemented or fabricated in Phase 1:
- Feature extraction (Phase 2)
- Rules engine & Specification evaluator (Phase 3)
- Deterministic risk scoring (Phase 4)
- Automated ALLOW / REVIEW / BLOCK decisioning (Phase 5)
- Investigation lifecycle (Phase 6)
- Review queue manual decisioning (Phase 7)
- Kafka producers/consumers (Phase 9)
- Fraud analytics & audit pipeline (Phase 10)

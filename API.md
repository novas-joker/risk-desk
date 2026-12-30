# Risk Desk — API Contract (Phase 1: `/api/v1`)

Base URL: `/api/v1`

All timestamps are ISO-8601 UTC strings. All errors follow the uniform envelope:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Transaction payload failed validation",
    "details": [{ "path": "amount", "message": "Amount must be greater than 0" }],
    "request_id": "uuid",
    "timestamp": "2026-12-29T12:00:00.000Z"
  }
}
```

## Endpoints

### `POST /api/v1/transactions`
Ingest and validate a financial transaction.

- Optional Header: `Idempotency-Key: <string 8..128 chars>`
- Status Codes:
  - `201 Created`: New transaction persisted and linked.
  - `200 OK`: Idempotent replay (`X-Idempotency-Replayed: true`).
  - `400 Bad Request`: Schema validation failure.
  - `409 Conflict`: `Idempotency-Key` reused with a different request payload hash.
  - `422 Unprocessable Entity`: Prohibited raw sensitive payment credential detected (`card_number`, `pan`, `cvv`, `cvc`, `pin`, or 13–19 digit card sequence).

### `GET /api/v1/transactions`
List transactions with filtering, sorting, and pagination.

Query Parameters:
- `search`: Matches `id`, `external_reference`, `merchant_name`, or customer `external_id` / `full_name`
- `customer_id`: Filter by customer UUID
- `min_amount`, `max_amount`: Numeric amount bounds
- `currency`: ISO 4217 code (e.g., `USD`, `EUR`, `GBP`, `CHF`)
- `status`: `RECEIVED`, `VALIDATED`
- `channel`: `WEB`, `MOBILE`, `POS`, `API`, `ATM`
- `transaction_type`: `CARD_PAYMENT`, `WIRE_TRANSFER`, `ACH`, `WALLET_TRANSFER`, `ATM_WITHDRAWAL`
- `start_date`, `end_date`: ISO-8601 UTC bounds on `occurred_at`
- `sort_by`: `created_at` | `occurred_at` | `amount` | `currency` | `merchant_name` | `status`
- `sort_dir`: `asc` | `desc`
- `page`: 1-indexed page number (default `1`)
- `page_size`: 1..100 (default `15`)

### `GET /api/v1/transactions/:transactionId`
Return full transaction detail including customer profile, device record, IP record, location metadata, ingestion event timeline, and `risk_assessment: null` (pending Phase 4).

- `400 Bad Request` if `transactionId` is not a valid UUID.
- `404 Not Found` if transaction does not exist.

### `GET /api/v1/customers`
List customer records linked to ingested transactions (for filtering and inspection).

### `GET /api/v1/analytics/ingestion-summary`
Return **only real Phase 1 ingestion metrics** computed live from persisted transactions: total count, total USD-normalized nominal counts by currency, distinct customers, distinct devices, distinct IPs, volume by day, and recent ingested transactions.

### `GET /api/v1/health`
Return honest runtime component status (`api`, `storage`, `redis`, `kafka`).

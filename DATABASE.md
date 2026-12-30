# Risk Desk — Database Schema (Phase 1: Transaction Ingestion)

## Design Principles

- **UUID primary keys** for all entities (`gen_random_uuid()`).
- **Timezone-aware UTC timestamps** (`TIMESTAMPTZ NOT NULL DEFAULT NOW()`).
- **Foreign key constraints** enforcing referential integrity between transactions, customers, devices, IP addresses, and events.
- **Indexes** on `customer_id`, `created_at`, `occurred_at`, `status`, and `idempotency_key`.
- **JSONB columns** for flexible payment instrument summaries, geolocation metadata, and event context payloads.
- **Zero raw sensitive credentials**: No PAN, CVV, PIN, or track data columns exist anywhere in the schema.

## Entity Relationship Overview

```mermaid
erDiagram
    customers ||--o{ transactions : places
    devices ||--o{ transactions : originates
    ip_addresses ||--o{ transactions : originates
    customers ||--o{ customer_devices : links
    devices ||--o{ customer_devices : links
    customers ||--o{ customer_ip_history : uses
    ip_addresses ||--o{ customer_ip_history : logs
    transactions ||--o{ transaction_events : records
    transactions ||--o| idempotency_keys : deduplicates
```

## Tables Defined in `migrations/001_transaction_ingestion.sql`

| Table | Purpose | Key Constraints & Indexes |
| --- | --- | --- |
| `customers` | Customer profile reference | PK `id`, UNIQUE `external_id`, index `email` |
| `devices` | Device fingerprint registry | PK `id`, UNIQUE `fingerprint_hash` |
| `ip_addresses` | IP address observation registry | PK `id`, UNIQUE `ip_address` |
| `customer_devices` | Customer-to-device history | Composite PK `(customer_id, device_id)` |
| `customer_ip_history` | Customer-to-IP history | PK `id`, index `(customer_id, last_seen_at)` |
| `transactions` | Core immutable ingested transactions | PK `id`, FK `customer_id`/`device_id`/`ip_address_id`, indexes `customer_id`, `created_at`, `occurred_at`, `status` |
| `transaction_events` | Append-only ingestion timeline | PK `id`, FK `transaction_id`, index `(transaction_id, created_at)` |
| `idempotency_keys` | Request deduplication registry | PK `idempotency_key`, FK `transaction_id`, stores SHA-256 `request_hash` |

## Runtime Note

Because Cloud SQL was declined during setup, the running application uses `InMemoryTransactionStore` implementing the exact relational entity shape and unique/foreign-key semantics above. Run `migrations/001_transaction_ingestion.sql` against a PostgreSQL 15+ instance when connecting a production database.

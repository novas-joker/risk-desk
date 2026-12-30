# Risk Desk — Architecture

## Runtime & Environment Adaptation

The target production specification envisions a modular FastAPI (Python) + PostgreSQL + Redis + Apache Kafka stack. Within the AI Studio Node.js 22 runtime environment, Phase 1 is delivered as a **clean modular monolith on Node.js + Express + TypeScript** serving both the REST API (`/api/v1`) and the React/Vite SPA on port `3000`.

Because the user skipped Cloud SQL provisioning for this session, runtime persistence uses `InMemoryTransactionStore` (implementing the `ITransactionStore` repository contract with optional local JSON snapshot persistence in `data/risk_desk_dev.json`). The complete PostgreSQL target schema and migration SQL are included in `DATABASE.md` and `migrations/001_transaction_ingestion.sql` so a PostgreSQL adapter can be swapped in behind `ITransactionStore` with zero changes to domain or HTTP layers.

## Repository Structure (Phase 1)

```text
/
├── server.ts                         # Express entry point + Vite dev middleware / static dist
├── server/
│   ├── config.ts                     # Typed environment configuration
│   ├── shared/
│   │   ├── errors.ts                 # Domain errors + uniform error formatter
│   │   └── logger.ts                 # Structured UTC logger
│   └── modules/
│       └── transactions/
│           ├── domain.ts             # Domain types and interfaces
│           ├── repository.ts         # Repository interfaces (DIP)
│           ├── in-memory-repository.ts # Map + JSON snapshot repository
│           ├── seed.ts               # Development seed dataset (UTC, masked instruments)
│           ├── service.ts            # TransactionIngestionService (validation, idempotency, queries)
│           └── routes.ts             # Express router mounted at /api/v1
├── src/
│   ├── shared/
│   │   └── schemas/transaction.ts    # Shared Zod schemas & sensitive-credential guards
│   ├── lib/
│   │   ├── api-client.ts             # Typed fetch wrapper for /api/v1
│   │   └── format.ts                 # Tabular currency, UTC timestamp, and ID formatting
│   ├── styles/
│   │   └── global.css                # Tailwind v4 + Swiss design tokens
│   ├── components/
│   │   ├── layout/AppShell.tsx       # Fixed 240px dark sidebar + 72px header + responsive drawer
│   │   └── ui/States.tsx             # Loading skeletons, EmptyState, ErrorBanner, PhaseNotice
│   ├── features/
│   │   ├── overview/OverviewPage.tsx # Live Phase 1 ingestion summary + Recharts volume chart
│   │   └── transactions/
│   │       ├── TransactionsPage.tsx  # Ledger, multi-facet filters, sorting, pagination, CSV export
│   │       ├── IngestDrawer.tsx      # React Hook Form + Zod ingestion drawer with Idempotency-Key
│   │       └── TransactionDetailPage.tsx # Full metadata, entities, timeline, raw JSON inspector
│   ├── App.tsx                       # React Router route configuration
│   └── main.tsx                      # Entry point with TanStack QueryClientProvider
├── migrations/
│   └── 001_transaction_ingestion.sql # Target PostgreSQL DDL migration (Phase 1)
└── tests/
    ├── unit/transaction-schema.test.ts
    ├── unit/ingestion-service.test.ts
    └── integration/transactions-api.test.ts
```

## Shared Validation Without Duplicated Rules

`src/shared/schemas/transaction.ts` defines the canonical Zod schemas and sensitive-data detectors (prohibited keys and Luhn/digit-sequence checks) imported by both the Express backend and React Hook Form on the frontend. Business rules such as idempotency hashing, UUID assignment, entity linking, and event timeline generation live exclusively on the backend.

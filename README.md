# Risk Desk — Fraud Detection & Risk Intelligence Platform

Enterprise-grade transaction monitoring, deterministic risk scoring, rule management, investigation workflow, review queue, entity intelligence, and audit platform built with the Swiss International Typographic Style.

## Quick Start

```bash
npm install
npm run dev
```

App and REST API (`/api/v1`) run together on `http://0.0.0.0:3000`.

## Implemented Phases (1–12)

1. **Transaction Ingestion** — Zod v4 validation, sensitive credential rejection (`422` on raw PAN/CVV/PIN), SHA-256 `Idempotency-Key` deduplication (`200` replay / `409` conflict), UTC timestamps, and immutable event timelines.
2. **Feature Extraction** — Rolling mean/std z-score amount anomaly, sliding-window velocity counters (`10m` / `1h`), Haversine impossible-travel heuristics, device sharing counts, and IP intelligence enrichment.
3. **Rules Engine** — Composable Specification-pattern evaluator (`AND` / `OR`, `GT`/`GTE`/`LT`/`LTE`/`EQ`/`NEQ`/`IN`/`CONTAINS`), version history, enable/disable toggle, archive, execution logs, and live rule testing.
4. **Risk Scoring Engine** — Deterministic weighted correlation-aware strategy (`WEIGHTED_CORRELATION_AWARE_V1`) with category caps and score clamping (`0–100`).
5. **Decision Engine** — Configurable `ALLOW` / `REVIEW` / `BLOCK` thresholds persisted with full explainability snapshots and auto-enqueuing to manual review.
6. **Investigation Management** — Explicit state machine (`OPEN`, `IN_PROGRESS`, `ESCALATED`, `RESOLVED`, `CLOSED`), analyst assignment, priority, notes, evidence attachments, transaction associations, and timelines.
7. **Review Queue** — SLA-tracked pending queue, analyst assignment, manual decisioning (`APPROVE`, `REJECT`, `REQUEST_VERIFICATION`), confirmed outcome labels, and audit history.
8. **Entity Intelligence** — Customer risk profiles, linked devices (cross-account sharing detection), and IP reputation lookup registry with graceful fallback.
9. **Event Architecture** — Kafka-compatible in-process event bus (`DomainEventBus`) covering all 9 topics with event IDs, idempotent delivery tracking, retries, and dead-letter queue visibility.
10. **Analytics & Audit Logs** — Real live KPIs, daily volume & risk distribution charts, confusion matrix (precision, recall, F1, FPR/FNR) computed strictly from analyst-confirmed labels, rule hit rates, analyst performance, and immutable audit ledger.
11. **Frontend Interface** — All 11 routes (`/overview`, `/transactions`, `/transactions/:id`, `/investigations`, `/review-queue`, `/customers`, `/devices`, `/ip-intelligence`, `/rules`, `/analytics`, `/audit-logs`, `/settings`) in strict Swiss International Typographic Style with zero external icon libraries, zero gradients, and tabular numerals.
12. **Deployment Artifacts** — `Dockerfile`, `docker-compose.yml`, `nginx.conf`, `.github/workflows/ci.yml`, `.env.example`, and target PostgreSQL migration SQL (`migrations/001_transaction_ingestion.sql`).

## Runtime Persistence Note

Cloud SQL was declined during setup, so runtime storage uses `RiskDeskStore` (in-memory with atomic JSON snapshot persistence to `data/risk_desk_dev.json`). Target PostgreSQL DDL is provided in `migrations/001_transaction_ingestion.sql` and `DATABASE.md`.

## Scripts

- `npm run dev` — Start Express + Vite dev server on port 3000
- `npm run lint` — TypeScript typecheck (`tsc --noEmit`)
- `npm test` — Run unit and API integration tests (Vitest + Supertest)
- `npm run build` — Build frontend production bundle (`dist/`)
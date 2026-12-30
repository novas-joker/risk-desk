# Risk Desk — Low-Level Design (Phase 1: Transaction Ingestion)

## Module Boundaries & SOLID Mapping

- **Single Responsibility**: Validation schemas (`src/shared/schemas/transaction.ts`), domain models (`server/modules/transactions/domain.ts`), repository contracts (`server/modules/transactions/repository.ts`), business orchestration (`server/modules/transactions/service.ts`), and HTTP transport (`server/modules/transactions/routes.ts`) each serve one clear role.
- **Open/Closed**: New storage implementations (e.g., PostgreSQL) or ingestion checks can be added without modifying route handlers or existing tests.
- **Liskov Substitution**: `InMemoryTransactionRepository` satisfies the full `ITransactionStore` interface contract expected by any future PostgreSQL repository.
- **Interface Segregation**: Repository contracts are split by aggregate (`ITransactionRepository`, `ICustomerRepository`, `IDeviceRepository`, `IIpAddressRepository`, `IIdempotencyRepository`, `IEventRepository`).
- **Dependency Inversion**: `TransactionIngestionService` depends exclusively on repository interfaces, injected via its constructor.

## UML Class Diagram

```mermaid
classDiagram
    class TransactionIngestionRouter {
        +POST /api/v1/transactions
        +GET /api/v1/transactions
        +GET /api/v1/transactions/:id
        +GET /api/v1/customers
        +GET /api/v1/health
    }

    class TransactionIngestionService {
        -store: ITransactionStore
        +ingest(payload, headerKey) IngestResult
        +list(query) PaginatedTransactions
        +getDetail(transactionId) TransactionDetail
        +listCustomers() CustomerRecord[]
        +getOverviewMetrics() IngestionOverviewMetrics
    }

    class ITransactionStore {
        <<interface>>
        +transactions: ITransactionRepository
        +customers: ICustomerRepository
        +devices: IDeviceRepository
        +ipAddresses: IIpAddressRepository
        +idempotency: IIdempotencyRepository
        +events: IEventRepository
    }

    class InMemoryTransactionStore {
        -filePath: string|null
        +persistSnapshot() void
        +loadSnapshot() void
    }

    class TransactionRecord {
        +id: UUID
        +external_reference: string|null
        +idempotency_key: string|null
        +customer_id: UUID
        +device_id: UUID|null
        +ip_address_id: UUID|null
        +amount: number
        +currency: string
        +transaction_type: TransactionType
        +channel: TransactionChannel
        +merchant_name: string
        +merchant_category: string
        +payment_instrument: PaymentInstrument
        +location: TransactionLocation
        +status: TransactionStatus
        +risk_assessment_status: NOT_ASSESSED
        +occurred_at: ISO8601 UTC
        +created_at: ISO8601 UTC
    }

    class TransactionEvent {
        +id: UUID
        +transaction_id: UUID
        +event_type: string
        +actor: string
        +description: string
        +metadata: Record
        +created_at: ISO8601 UTC
    }

    class IdempotencyRecord {
        +key: string
        +request_hash: string
        +transaction_id: UUID
        +created_at: ISO8601 UTC
    }

    TransactionIngestionRouter --> TransactionIngestionService : delegates
    TransactionIngestionService --> ITransactionStore : depends on
    InMemoryTransactionStore ..|> ITransactionStore : implements
    TransactionRecord "1" o-- "*" TransactionEvent : records
    IdempotencyRecord --> TransactionRecord : references
```

## Idempotent Ingestion Sequence Diagram

```mermaid
sequenceDiagram
    participant Client
    participant Router as Express Router
    participant Validator as Zod & Security Validator
    participant Service as TransactionIngestionService
    participant Store as ITransactionStore

    Client->>Router: POST /api/v1/transactions (Idempotency-Key)
    Router->>Validator: Check prohibited credential keys & validate schema
    alt Raw PAN/CVV detected
        Validator-->>Client: 422 SENSITIVE_DATA_REJECTED
    else Schema invalid
        Validator-->>Client: 400 VALIDATION_ERROR
    end
    Validator->>Service: ingest(validPayload, idempotencyKey)
    Service->>Service: hash = SHA-256(canonicalPayload)
    alt Idempotency-Key provided
        Service->>Store: idempotency.findByKey(key)
        alt Existing key & same hash
            Service->>Store: events.append(IDEMPOTENT_REPLAY)
            Service-->>Client: 200 OK (X-Idempotency-Replayed: true)
        else Existing key & different hash
            Service-->>Client: 409 IDEMPOTENCY_CONFLICT
        end
    end
    Service->>Store: Upsert Customer, Device, IP Address
    Service->>Store: Insert TransactionRecord (status = RECEIVED)
    Service->>Store: Append lifecycle events
    Service->>Store: Save IdempotencyRecord
    Service-->>Client: 201 Created (TransactionDetail)
```

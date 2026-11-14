# AI Business Assistant SaaS — Architecture Specification

## 1. System Overview

**AI Business Assistant** is an enterprise-grade, multi-tenant SaaS application tailored specifically for **Fast-Moving Consumer Goods (FMCG) Wholesale Distributors**. FMCG distributors manage complex operational workflows involving thousands of retail store accounts (Kirana / mom-and-pop stores, mini-marts, supermarkets), high SKU churn, dynamic pricing tiers, credit-limit enforcement, field sales representatives (beat routing), and asynchronous order intake channels (WhatsApp and Web Portals).

The platform delivers an autonomous AI operational layer to assist distribution managers and sales teams in order reconciliation, stock depletion forecasting, credit risk mitigation, and automated catalog dissemination.

---

## 2. Monorepo Architecture

The system is structured as an integrated `pnpm` monorepo:

```
ai-business-assistant/
├── apps/
│   ├── web/                     # Next.js 14 (App Router) Frontend
│   │   ├── src/app/             # Modern React Server Components & UI pages
│   │   ├── tailwind.config.ts   # Design tokens & responsive styling
│   │   └── .env.example         # Browser-safe public environment config
│   │
│   └── api/                     # Node.js + Express + TypeScript Backend
│       ├── src/
│       │   ├── config/          # Zod-validated environment config
│       │   ├── middleware/      # Tenant context & centralized error handling
│       │   ├── routes/          # Health check & modular REST endpoints
│       │   └── server.ts        # Express application factory
│       ├── prisma/              # Multi-tenant Prisma schema for Supabase PG
│       └── .env.example         # Server-side secrets & database credentials
│
├── packages/
│   └── shared/                  # Shared TypeScript Package
│       └── src/
│           ├── constants/       # User roles, order statuses, channel types
│           ├── types/           # Core domain entity types & API envelopes
│           └── schemas/         # Zod runtime validation schemas
│
├── infrastructure/              # Local Docker Compose manifests (Postgres/Redis)
├── docs/                        # System architecture & domain specifications
├── pnpm-workspace.yaml          # Monorepo package workspace configuration
└── package.json                 # Monorepo root scripts & dev dependencies
```

---

## 3. Multi-Tenancy & Tenant Isolation

Tenant isolation is an **uncompromising design constraint**:

1. **Shared Database, Shared Schema with Row-Level Isolation (RLS)**:
   - Every business entity (`User`, `Product`, `Retailer`, `Order`, `OrderItem`, `AIAssistantSession`) possesses a non-nullable `tenantId` foreign key referencing the `tenants` table.
   - Database queries in Prisma and Supabase are scoped by `tenantId`.
   - In Supabase PostgreSQL, Row-Level Security (RLS) policies ensure that even if application logic were compromised, tenant A cannot read or mutate tenant B records.

2. **API Tenant Context Propagation**:
   - The Express middleware (`tenantContextMiddleware`) inspects incoming requests for tenant identity (verified via authenticated Supabase JWT claims or the `x-tenant-id` header).
   - The verified `TenantContext` (`tenantId`, `userId`, `role`) is bound to `req.tenantContext`.
   - The `requireTenant` guard blocks unauthenticated access to multi-tenant endpoints.

3. **Data Boundary Guarantees**:
   - Compound unique constraints (e.g., `@@unique([tenantId, sku])` and `@@unique([tenantId, code])`) ensure that SKUs and retailer customer codes are isolated within each tenant's namespace.

---

## 4. Role-Based Access Control (RBAC)

The application enforces granular roles mapped to FMCG distribution operational duties:

| Role                 | Scope                | Description                                                                                                                 |
| :------------------- | :------------------- | :-------------------------------------------------------------------------------------------------------------------------- |
| `SUPER_ADMIN`        | Global / Platform    | System administrators managing platform health, tenant provisioning, and billing.                                           |
| `ORG_ADMIN`          | Single Tenant        | Business owners or general managers of the FMCG distributorship with full access to settings, staff, and financial reports. |
| `OPERATIONS_MANAGER` | Single Tenant        | Warehouse and fulfillment leads managing stock replenishment, deliveries, and catalog SKUs.                                 |
| `SALES_REP`          | Single Tenant        | Field agents visiting retailers on assigned routes/beats; creates and verifies orders.                                      |
| `FINANCE`            | Single Tenant        | Accounts receivable teams handling invoices, credit limit reviews, and ledger reconciliations.                              |
| `RETAILER`           | Single Tenant (Self) | Retail store owners accessing self-service B2B ordering and balance statements.                                             |

---

## 5. Security Invariants

The following security rules are strictly enforced:

1. **Frontend Isolation**:
   - Frontend (`apps/web`) code only accesses environment variables prefixed with `NEXT_PUBLIC_`.
   - **Under no circumstances** is the Supabase `SERVICE_ROLE_KEY` or direct database connection string included in or imported by `apps/web`.
2. **Environment Variable Validation**:
   - Backend configurations are parsed and validated via Zod schemas at startup (`apps/api/src/config/env.ts`). The API process fails immediately on invalid or missing configurations rather than operating in a degraded or insecure state.
3. **Zero Secrets in Version Control**:
   - All `.env*` files are ignored by git except `.env.example` templates containing sanitized placeholders.
4. **Defense in Depth**:
   - Security HTTP headers enabled via `helmet`.
   - Strict CORS origin whitelisting.
   - Body parsers with size constraints to prevent memory exhaustion DoS attacks.

---

## 6. FMCG Distributor Domain Model

The data layer models standard wholesale FMCG operations:

- **Product Catalog**: Handles bulk packaging hierarchies (cases, cartons, units, pallets), cost price, wholesale price, MRP, and safety stock thresholds.
- **Retailer Accounts**: Maintains customer profiles, geo-locations, contact details, payment credit limits (e.g. 14 or 30 days terms), and live outstanding balances.
- **Orders & Line Items**: Captures multi-item orders with automated tax calculation, status workflow (`DRAFT` → `PENDING_APPROVAL` → `CONFIRMED` → `OUT_FOR_DELIVERY` → `DELIVERED`), and intake channel attribution (`WHATSAPP`, `WEB_PORTAL`, `VOICE`).
- **AI Operational Assistant**: Tracks conversational sessions and intents to automate order transcription from conversational messages into formal draft orders.

---

## 7. Phase Roadmap

- **Phase 0 (Current)**: Project Initialization, Monorepo Setup, Express API, Next.js Web, Shared Types/Schemas, Prisma schema, Environment Validation, Independent Build Verification.
- **Phase 1**: Supabase Auth Integration, Multi-Tenant Session Management, User Provisioning.
- **Phase 2**: FMCG Product Catalog, Retailer Registry, and Inventory Management CRUD with Tenant Isolation.
- **Phase 3**: Order Management Workflow, Credit Limit Enforcement Engine, and Beat Routing.
- **Phase 4**: AI Assistant Integration (WhatsApp Mocking/Webhook Handler, LLM Order Parser).
- **Phase 5**: Production Readiness, Automated E2E Testing, CI/CD Pipeline.

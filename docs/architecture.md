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
│   │   │   ├── login/           # Authentication flow & quick demo profile picker
│   │   │   ├── layout.tsx       # Root layout wrapped in AuthProvider
│   │   │   └── page.tsx         # FMCG Cockpit & Interactive Security Sandbox
│   │   ├── src/context/         # AuthContext & Session management
│   │   ├── src/lib/             # Browser-safe Supabase client (anon key only)
│   │   ├── tailwind.config.ts   # Design tokens & responsive styling
│   │   └── .env.example         # Browser-safe public environment config
│   │
│   └── api/                     # Node.js + Express + TypeScript Backend
│       ├── src/
│       │   ├── config/          # Zod-validated environment config
│       │   ├── lib/             # Prisma client & server-side Supabase client
│       │   ├── middleware/      # Auth, verified tenant context, error handling
│       │   ├── routes/          # Health, auth, tenant provisioning, FMCG domain
│       │   ├── services/        # AuthService, TenantService, DataStore
│       │   ├── test/            # Automated security & tenant isolation test suite
│       │   └── server.ts        # Express application factory
│       ├── prisma/
│       │   ├── schema.prisma    # Multi-tenant Prisma schema for Supabase PG
│       │   └── migrations/      # PostgreSQL RLS migration SQL
│       └── .env.example         # Server-side secrets & database credentials
│
├── packages/
│   └── shared/                  # Shared TypeScript Package
│       └── src/
│           ├── constants/       # Platform & Tenant roles, permissions, statuses
│           ├── types/           # Core domain entity types & API envelopes
│           └── schemas/         # Zod runtime validation schemas
│
├── infrastructure/              # Docker Compose & PostgreSQL RLS manifests
├── docs/                        # System architecture & domain specifications
├── pnpm-workspace.yaml          # Monorepo package workspace configuration
└── package.json                 # Monorepo root scripts & dev dependencies
```

---

## 3. Multi-Tenancy & Tenant Isolation Architecture

Tenant isolation is an **uncompromising design constraint**:

1. **Never Trust Client-Supplied Tenant Headers**:
   - The server **NEVER** trusts an arbitrary `x-tenant-id` header.
   - User identity (`userId` / `sub`) is derived exclusively from a verified, unforgeable JWT token.
   - If a client supplies an `x-tenant-id` header (e.g. when a user has memberships across multiple distributorships), the backend cross-references the requested tenant ID against the database `TenantMembership` records for that authenticated user.
   - If the user does not possess an `ACTIVE` membership in the requested tenant, the request is immediately rejected with `403 Forbidden` (`FORBIDDEN_CROSS_TENANT_ACCESS`), and the unauthorized attempt is recorded in the immutable `AuditLog`.

2. **Server-Derived Tenant Context**:
   - The Express middleware (`requireTenant`) constructs a cryptographically validated `TenantContext` containing:
     - `tenantId`: Verified tenant identifier
     - `userId`: Verified user ID
     - `role`: Verified tenant role (`BUSINESS_OWNER` or `BUSINESS_STAFF`)
     - `platformRole`: Optional platform privilege (`SUPER_ADMIN` or `DEMO_OPERATOR`)
     - `permissions`: Role-based capability list
   - All subsequent business controllers and domain queries are strictly bound to `req.tenantContext.tenantId`.

3. **Data Boundary Guarantees**:
   - Every business table (`products`, `retailers`, `orders`, `order_items`) has a mandatory `tenantId` foreign key referencing the `tenants` table.
   - Compound unique constraints (e.g., `@@unique([tenantId, sku])` and `@@unique([tenantId, code])`) ensure that SKUs and retailer customer codes are isolated within each tenant's namespace.
   - Foreign key cascading is scoped: deleting Tenant A only deletes Tenant A records and never impacts or deletes Tenant B data.

---

## 4. Role-Based Access Control (RBAC)

The system strictly decouples **Platform-Level Roles** from **Tenant-Level Roles**:

### Platform Roles (SaaS Administration)

| Role            | Scope             | Description                                                                                                                                               |
| :-------------- | :---------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SUPER_ADMIN`   | Global / Platform | Full platform authority: provisions production and demo tenants, manages platform configuration, inspects global audit logs.                              |
| `DEMO_OPERATOR` | Global / Platform | Restricted platform operator: can provision demo tenants (`isDemo: true`) for evaluation, but cannot provision production tenants or escalate privileges. |

### Tenant Roles (Operational Distributorship)

| Role             | Scope         | Description                                                                                                                                                     |
| :--------------- | :------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BUSINESS_OWNER` | Single Tenant | Full administrative control of a specific FMCG distributorship: manages tenant settings, invites staff, modifies wholesale pricing, views audit logs.           |
| `BUSINESS_STAFF` | Single Tenant | Operational warehouse and sales staff: can browse catalog, create orders, manage retailers, but cannot invite staff, modify billing, or change tenant settings. |

### Customer Identity

| Identity       | Scope    | Description                                                                                                              |
| :------------- | :------- | :----------------------------------------------------------------------------------------------------------------------- |
| `END_CUSTOMER` | External | Retail store owner (Kirana store) accessing self-service ordering portals. Distinct from administrative dashboard roles. |

---

## 5. PostgreSQL Row-Level Security (RLS) Specification

Row-Level Security policies are defined in `apps/api/prisma/migrations/20241115000000_multi_tenant_rls/migration.sql`:

1. **Security Definer Helper Functions**:
   - `auth_has_tenant_access(target_tenant_id TEXT)`: Verifies if `auth.uid()` has an `ACTIVE` membership in `tenant_memberships` for `target_tenant_id`, or has platform `SUPER_ADMIN` privileges.
   - `auth_is_tenant_owner(target_tenant_id TEXT)`: Verifies if `auth.uid()` has `BUSINESS_OWNER` role and `ACTIVE` status in `tenant_memberships` for `target_tenant_id`, or has platform `SUPER_ADMIN` privileges.
2. **Table Policies**:
   - `tenants`: SELECT restricted to tenant members; UPDATE restricted to tenant owners; INSERT/DELETE restricted to `SUPER_ADMIN`.
   - `tenant_memberships`: SELECT restricted to tenant members; INSERT/UPDATE/DELETE restricted to tenant owners.
   - `invitations`: SELECT restricted to tenant members or invited user; INSERT/UPDATE/DELETE restricted to tenant owners.
   - `audit_logs`: Append-only. SELECT restricted to tenant owners; UPDATE and DELETE completely denied.
   - `products`, `retailers`, `orders`: SELECT, INSERT, UPDATE restricted to tenant members; DELETE restricted to tenant owners.
   - `order_items`: SELECT, INSERT, UPDATE restricted to order's tenant members; DELETE restricted to tenant owners.
3. **Service Role Access**:
   - Server-side background jobs and migrations utilize Supabase `service_role` credentials (which bypass RLS by design in PostgreSQL), keeping privileged database tasks strictly server-side.

---

## 6. Security Invariants & Testing

The system is validated by an automated 10-point security test suite (`pnpm test:security`):

| Test # | Security Test Scenario                                    |     Expected Status      | Verified Code                   |   Result   |
| :----: | :-------------------------------------------------------- | :----------------------: | :------------------------------ | :--------: |
|   1    | Unauthenticated API request                               |    `401 Unauthorized`    | `UNAUTHORIZED`                  | **PASSED** |
|   2    | Invalid / Malformed JWT                                   |    `401 Unauthorized`    | `INVALID_TOKEN`                 | **PASSED** |
|   3    | Expired JWT                                               |    `401 Unauthorized`    | `TOKEN_EXPIRED`                 | **PASSED** |
|   4    | Authenticated user without tenant membership              |     `403 Forbidden`      | `NO_TENANT_MEMBERSHIP`          | **PASSED** |
|   5    | Cross-tenant read attack (Tenant A accessing Tenant B)    |     `403 Forbidden`      | `FORBIDDEN_CROSS_TENANT_ACCESS` | **PASSED** |
|   6    | Cross-tenant write attack (Tenant A modifying Tenant B)   |     `403 Forbidden`      | `FORBIDDEN_CROSS_TENANT_ACCESS` | **PASSED** |
|   7    | Staff attempting owner-only operation (RBAC violation)    |     `403 Forbidden`      | `INSUFFICIENT_ROLE`             | **PASSED** |
|   8    | Demo operator attempting production tenant provisioning   |     `403 Forbidden`      | `FORBIDDEN_PRODUCTION_TENANT`   | **PASSED** |
|   9    | Standard business user attempting tenant provisioning     |     `403 Forbidden`      | `INSUFFICIENT_PLATFORM_ROLE`    | **PASSED** |
|   10   | Valid authorized tenant access with strict data isolation | `200 OK` / `201 Created` | Authorized Payload              | **PASSED** |

---

## 7. Phase Roadmap

- **Phase 0 (Completed)**: Project Initialization, Monorepo Setup, Express API, Next.js Web, Shared Types/Schemas, Environment Validation.
- **Phase 1 (Completed)**: Secure Multi-Tenant Architecture & Authentication, Supabase Auth Integration, Server-Derived Tenant Context, Tenant & Platform RBAC, RLS Migration Design, 10/10 Automated Security Tests.
- **Phase 2 (Next)**: FMCG Product Catalog, Retailer Registry, and Inventory Management CRUD with Tenant Isolation.
- **Phase 3**: Order Management Workflow, Credit Limit Enforcement Engine, and Beat Routing.
- **Phase 4**: AI Assistant Integration (WhatsApp Mocking/Webhook Handler, LLM Order Parser).
- **Phase 5**: Production Readiness, Automated E2E Testing, CI/CD Pipeline.

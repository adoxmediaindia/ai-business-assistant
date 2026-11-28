# AI Business Assistant — Private Pilot Deployment & Production Readiness Checklist

This document provides complete, platform-agnostic instructions for deploying the **AI Business Assistant** as a private pilot for a first FMCG wholesale distributor client, while maintaining the architecture required to scale into a multi-tenant SaaS.

---

## 1. Deployment Architecture Overview

The system supports two operational modes:

| Mode | Database | Auth | WhatsApp / Voice / Payments | Use Case |
| :--- | :--- | :--- | :--- | :--- |
| **Local Demo / Pilot Sandbox** | SQLite with WAL mode (`apps/api/data/fmcg_store.db`) | Local Demo Personas (`DEMO_MODE=true`) | Built-in Simulator (Zero API cost, zero external dependencies) | Sales demonstrations, internal QA, offline testing |
| **Staging / Production Pilot** | PostgreSQL 15+ (Supabase / RDS / Cloud SQL) | Supabase Auth (or JWT) | Live Meta Cloud API, Exotel / Sarvam Voice, Razorpay UPI | Live distributor pilot with Kirana retailers |

---

## 2. What the Client Must Provide (Prerequisites Checklist)

To move from the local simulator demo to a live distributor pilot, the client or infrastructure team must provide the following genuine credentials. **Do not invent mock keys or hard-code values.**

### A. Infrastructure & Domain
- [ ] **Hosting Environment**: Any standard Node.js (v20+) runtime or container platform (e.g. AWS ECS/EC2, GCP Cloud Run/GKE, Azure App Service, DigitalOcean, Railway, or VPS).
- [ ] **HTTPS Domain Names**:
  - Web UI: e.g. `https://app.distributor-pilot.com`
  - API Backend: e.g. `https://api.distributor-pilot.com`
- [ ] **SSL/TLS Certificates**: Required for webhook delivery from Meta, Exotel, and Razorpay (all providers enforce HTTPS).

### B. Database (PostgreSQL 15+)
- [ ] `DATABASE_URL`: Connection string for PostgreSQL (port 5432 or PgBouncer pooler port 6543 with SSL enabled).
- [ ] `DIRECT_URL`: Direct PostgreSQL connection string for Prisma DDL migrations.

### C. Authentication (Supabase Auth / Custom JWT)
- [ ] `SUPABASE_URL`: Supabase project URL (`https://[project-ref].supabase.co`).
- [ ] `SUPABASE_ANON_KEY`: Supabase client-side public anon key.
- [ ] `SUPABASE_SERVICE_ROLE_KEY`: Supabase server-side service role key (stored only in API backend secrets, never exposed to web frontend).
- [ ] `JWT_SECRET`: Random 32+ character secret for local token signing (`openssl rand -hex 32`).

### D. Meta WhatsApp Cloud API (for Live WhatsApp Chat & Orders)
- [ ] Meta Developer Account & Business Manager verification.
- [ ] Registered WhatsApp Business Phone Number (not used on a personal WhatsApp phone app).
- [ ] `META_WA_PHONE_NUMBER_ID`: Phone number ID from Meta WhatsApp Developer Dashboard.
- [ ] `META_WA_ACCESS_TOKEN`: Permanent System User access token with `whatsapp_business_messaging` and `whatsapp_business_management` permissions.
- [ ] `META_WA_WEBHOOK_VERIFY_TOKEN`: Random string chosen by you for subscription handshake.
- [ ] `META_WA_WEBHOOK_SECRET`: App secret from Meta App Dashboard for `x-hub-signature-256` HMAC validation.
- [ ] Approved Message Templates: Pre-approved templates for proactive reminders and missed call auto-greets (e.g. `kirana_order_reminder`, `kirana_missed_call_welcome`).

### E. Telephony & AI Voice (Exotel & Sarvam AI)
- [ ] Exotel Account SID & API credentials.
- [ ] `EXOTEL_API_KEY`: Exotel API Key.
- [ ] `EXOTEL_API_TOKEN`: Exotel API Token.
- [ ] `SARVAM_API_KEY`: Sarvam AI API Key (for Indian regional language speech-to-text and TTS voice).
- [ ] `TELEPHONY_WEBHOOK_SECRET`: Secret token for verifying telephony call-complete callbacks.
- [ ] Caller ID: Exotel virtual landline/mobile number configured for outbound automated voice reminders.

### F. Payment Gateway (Razorpay UPI)
- [ ] Razorpay Merchant Account (KYC-verified for INR collections).
- [ ] `RAZORPAY_KEY_ID`: Key ID from Razorpay Dashboard.
- [ ] `RAZORPAY_KEY_SECRET`: Key Secret from Razorpay Dashboard.
- [ ] `RAZORPAY_WEBHOOK_SECRET`: Webhook Secret configured in Razorpay Webhooks dashboard.
- [ ] Distributor UPI ID: Virtual payment address (e.g. `clientdistributor@hdfcbank`) for QR generation.

---

## 3. Staging / Production Readiness Verification Steps

Follow these steps when transitioning from local SQLite demo to a live PostgreSQL pilot:

### Step 1: Environment Configuration
1. In `apps/api/.env`:
   ```env
   NODE_ENV=production
   PORT=4000
   CORS_ORIGIN=https://app.distributor-pilot.com
   FMCG_STORAGE_MODE=postgres
   DEMO_MODE=false
   
   # PostgreSQL
   DATABASE_URL="postgresql://user:pass@host:5432/dbname?sslmode=require"
   DIRECT_URL="postgresql://user:pass@host:5432/dbname?sslmode=require"
   
   # Auth
   SUPABASE_URL="https://[project-ref].supabase.co"
   SUPABASE_ANON_KEY="eyJ..."
   SUPABASE_SERVICE_ROLE_KEY="eyJ..."
   JWT_SECRET="[secure-random-32-chars]"
   
   # External Providers
   WHATSAPP_LIVE_ENABLED=true
   META_WA_PHONE_NUMBER_ID="..."
   META_WA_ACCESS_TOKEN="..."
   META_WA_WEBHOOK_VERIFY_TOKEN="..."
   META_WA_WEBHOOK_SECRET="..."
   
   TELEPHONY_LIVE_ENABLED=true
   EXOTEL_API_KEY="..."
   EXOTEL_API_TOKEN="..."
   SARVAM_API_KEY="..."
   TELEPHONY_WEBHOOK_SECRET="..."
   
   RAZORPAY_LIVE_ENABLED=true
   RAZORPAY_KEY_ID="..."
   RAZORPAY_KEY_SECRET="..."
   RAZORPAY_WEBHOOK_SECRET="..."
   ```

2. In `apps/web/.env.production` (or container environment):
   ```env
   NEXT_PUBLIC_API_URL=https://api.distributor-pilot.com
   NEXT_PUBLIC_SUPABASE_URL=https://[project-ref].supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
   ```

### Step 2: Database Schema Migration
Deploy the PostgreSQL domain tables and RLS security policies:
```bash
# Generate the Prisma Client
pnpm --filter @ai-assistant/api prisma:generate

# Execute migration DDL against the target PostgreSQL instance
pnpm --filter @ai-assistant/api prisma migrate deploy
```
*(Migration script: `apps/api/prisma/migrations/20261124000000_fmcg_domain_postgres/migration.sql`)*

### Step 3: Non-Destructive Data Migration (SQLite to PostgreSQL)
To import pre-seeded products, retailer contacts, and settings from local development to the live PostgreSQL database:
```bash
# Runs read-only export from apps/api/data/fmcg_store.db into PostgreSQL
pnpm --filter @ai-assistant/api tsx src/scripts/export-sqlite-to-postgres.ts
```
*Safety Guarantee: Opens the local SQLite database in strict read-only mode; does not alter or delete any existing SQLite files.*

### Step 4: Webhook Endpoint Registration
Register these HTTPS URLs in provider dashboards:

| Provider | Webhook Event | Registered URL |
| :--- | :--- | :--- |
| **Meta WhatsApp** | Inbound Messages, Delivery Status | `https://api.distributor-pilot.com/api/v1/fmcg/webhooks/whatsapp` |
| **Exotel / Telephony** | Inbound Missed Call | `https://api.distributor-pilot.com/api/v1/fmcg/webhooks/missed-call` |
| **Sarvam / Exotel** | Outbound Call Complete Transcript | `https://api.distributor-pilot.com/api/v1/fmcg/webhooks/call-complete` |
| **Razorpay** | `payment.captured`, `payment_link.paid` | `https://api.distributor-pilot.com/api/v1/fmcg/webhooks/payment` |

---

## 4. Production Build & Execution

```bash
# 1. Install dependencies
pnpm install --frozen-lockfile

# 2. Build all workspaces (@ai-assistant/shared, @ai-assistant/api, @ai-assistant/web)
pnpm build

# 3. Start API Service (Runs Express and Background Job Worker)
pnpm --filter @ai-assistant/api start

# 4. Start Next.js Web App
pnpm --filter @ai-assistant/web start
```

---

## 5. Security & Verification Invariants

1. **Tenant Isolation**: Every API endpoint scopes queries strictly by `tenantId`. Cross-tenant data leakage is rejected with HTTP 403.
2. **Deterministic Bot Engine**: Inquiries regarding wholesale rates or stock do not hallucinate prices or create accidental orders.
3. **Mandatory Owner Approval**: AI creates drafts only with status `pending_owner_approval`. Inventory stock is decremented and customer Udhaar is posted only when the distributor owner explicitly approves the order.
4. **Idempotency**: Retrying order approvals or payment notifications executes exactly once via database-backed idempotency keys.
5. **Kill Switch**: If the client distributor enables the kill switch in Settings, all automated messaging and reminder calls stop immediately.

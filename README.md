# AI Business Assistant — FMCG Distributor Demo SaaS

> **Sales-demo-ready, multi-tenant AI operational platform built for Indian FMCG wholesale distributors.**<br/>
> Built with Next.js 14 App Router, TypeScript (Strict Mode), Express, Tailwind CSS, Lucide Icons, and deterministic Hinglish/Hindi/English conversational intelligence.

---

## 📌 Executive Summary

**AI Business Assistant** is designed for sales operators and distributorship owners in the Fast-Moving Consumer Goods (FMCG) sector. It automates high-frequency Kirana store interactions over WhatsApp, answers live stock and wholesale rate queries, drafts multi-item orders requiring owner approval, tracks outstanding receivables (Udhaar), and schedules intelligent payment follow-ups using durable background jobs.

### Key Highlights
- **14 Dedicated SaaS Screens**: Complete, responsive admin panel with dark sidebar and live data updates.
- **Instant Demo Workspace Generator**: Provisions a prospect-specific tenant in one click, seeded with 25 FMCG products, 20 distributor FAQs, Kirana test customers, and relative-dated receivables.
- **Deterministic Hinglish/Hindi/English Bot**: Accurately queries live database rates and stock without external AI key dependencies or numeric hallucination.
- **Idempotent Order Approval Workflow**: AI drafts orders with `pending_owner_approval` status; owner approval atomically updates stock and creates credit receivables exactly once.
- **Demo Speed Acceleration**: Accelerates scheduled follow-ups (e.g., "1 ghante baad" runs as 1 real minute) with clear, visible disclosures.
- **One-Click Demo Reset**: Restores the selected tenant to factory defaults without affecting other tenants.
- **Honest Simulator Boundaries**: Clearly distinguishes simulated WhatsApp messages, missed calls, and AI voice calls from real production telephony/messaging.

---

## 🚀 Quick Start Guide

### Prerequisites
- **Node.js**: `v20.0.0` or higher (`v22.x` recommended)
- **pnpm**: `v9.0.0` or higher

### 1. Installation & Setup
```bash
# Clone the repository and install all dependencies
pnpm install

# Copy environment configuration files
cp .env.example .env
cp apps/web/.env.example apps/web/.env.local
cp apps/api/.env.example apps/api/.env
```

### 2. Build All Packages
```bash
pnpm build
```
*(Sequentially builds `@ai-assistant/shared`, `@ai-assistant/api`, and `@ai-assistant/web` Next.js production app).*

### 3. Run the Development Environment
```bash
# Starts both the Express API (Port 4000) and Next.js Web Frontend (Port 3000)
pnpm dev
```

### 4. Access the Application
- **Web Admin Panel**: [http://localhost:3000](http://localhost:3000)
- **API Health Endpoint**: [http://localhost:4000/health](http://localhost:4000/health)

---

## 🎬 5-Minute Client Presentation Script & Walkthrough

Follow these exact steps during your client demonstration:

### Step 1: Open Presentation Workspace
1. Open [http://localhost:3000](http://localhost:3000). On the login screen, click **Launch Demo** on **⭐ Client Presentation Demo (Shree Krishna Provisions)**.
2. In the sidebar, verify the active workspace is **⭐ Shree Krishna Provisions (Jaipur #6838)**.
3. Observe the header: **Shree Krishna Provisions #6838 • Jaipur**, Owner: `+919829012345`.
4. Point out to the client: *Each distributor gets their own isolated workspace with their own catalog, pricing, customers, and credit rules.*

### Step 2: Live Inventory & Rate Inspection
1. Navigate to the **Inventory & Rates** tab.
2. Point out **Parle-G Biscuit 250g (Case of 48)**:
   - Wholesale Rate: **₹1,000**
   - Stock: **155 cartons**
3. Note: *Live bot queries this exact database row deterministically without hallucination.*

### Step 3: WhatsApp Simulator — Rate Inquiry (0 Orders Proof)
1. Navigate to the **Live Chat** tab (WhatsApp Simulator).
2. Type or send:
   > *"Parle-G Biscuit 250g (Case of 48) ka wholesale rate kya hai?"*
3. Bot answers with live database values:
   > *Parle-G Biscuit 250g (Case of 48): Wholesale Rate: ₹1,000 per carton (excl. GST 18%), MRP: ₹1,440, Current Stock: 155 carton available hai.*
4. **Key Selling Point**: Point out that **zero draft orders** are created. A price/stock enquiry never creates an accidental order. The "250g" pack weight is sanitized and never mistaken for a 250-carton order.

### Step 4: WhatsApp Simulator — Order Booking with Stock Validation
1. In the same chat, send:
   > *"10 carton Parle-G order karna hai"*
2. Bot acknowledges and creates a draft:
   > *Dhanyawaad! Order draft create ho gaya hai: 10 carton Parle-G @ ₹1,000 = ₹10,000. Distributorship owner ki approval ke baad confirm ho jayega.*
3. **Key Selling Point**: Check the Inventory tab — stock is **STILL 155 cartons**. No stock or credit is deducted before owner approval!

### Step 5: Owner Approval, Stock Decrement & GST Invoice
1. Navigate to the **Orders & Approvals** tab.
2. Locate the pending draft order.
3. Click **"Haan, Approve Order"**.
4. Status changes to **confirmed**.
5. Check **Inventory**: Parle-G stock is now **145 cartons** (exactly 10 deducted).
6. Check **Udhaar Ledger**: New credit receivable created for the exact invoice amount.
7. Click **"View / Print Invoice"**: Displays the GST Tax Invoice modal with distributor details, GSTIN, customer details, item breakdown, and total.

### Step 6: Payment Promise & Udhaar Recovery
1. In Live Chat, retailer promises:
   > *"1 ghante baad payment dunga"*
2. Bot schedules an automated reminder job for **1 minute later** (Demo Speed: 1 virtual hour = 1 real minute).
3. In **Udhaar (Receivables) Ledger**, locate the open bill and click **"Mark Paid"** -> **"Confirm Payment"**.
4. Show the client: When the bill is paid, the scheduled follow-up reminder is **automatically cancelled** (Stop reason: `Payment settled in full`).

### Step 7: Missed Call Lead Capture Simulator
1. Navigate to the **Missed Calls** tab.
2. Click **"Simulate Missed Call Now"**.
3. System logs the lead and dispatches an instant automated WhatsApp catalog greeting.
4. Calling again within 5 minutes triggers the **5-minute deduplication guard**, preventing spamming the customer.

---

## 🔑 Demo Access & Pre-Seeded Accounts

When `DEMO_MODE=true` is enabled in the environment, sales operators can log into the local demo environment instantly:

| Role | Email / Identifier | Password | Tenant / Workspace |
| :--- | :--- | :--- | :--- |
| **Sales Operator** | `sales@fmcgdemo.local` | `demo123` | Dynamic / Any Tenant |
| **Owner (Metro Traders)** | `owner@metrotraders.in` | `demo123` | `tenant-metro-001` (Delhi) |
| **Owner (Apex Distributors)**| `owner@apexdistributors.in` | `demo123` | `tenant-apex-002` (Mumbai) |

*Note: For production deployments, live authentication is enforced via Supabase Auth with secure HTTP-only cookies.*

---

## 🖥️ The 14 FMCG SaaS Screens

### 1. Dashboard
- **Top Narrative Banner**: Real-time summary (e.g., *"Today the system handled 14 enquiries, created ₹23,305 in orders, and recovered ₹12,500 in Udhaar"*).
- **Data-Backed Metric Cards**: Enquiries today, missed calls, confirmed order value, outstanding receivables, recovery this month, and pending follow-ups.
- **Live Activity Feed**: Real-time notifications of incoming WhatsApp messages, owner approvals, and background worker completions.

### 2. Demo Setup & Workspace Generator
- Create prospect-specific demo workspaces in seconds (Business Name, Niche, City, Prospect Name, WhatsApp Number).
- Automatically seeds **25+ FMCG products** (Parle-G, Surf Excel, Tata Salt, Maggi, Dettol, etc.), **20 distributor FAQs**, Kirana test customers, and prior receivables.
- **One-Click Demo Reset**: Restores the currently selected tenant to its initial seed state without modifying or deleting other tenants.

### 3. Live Chat Simulator (WhatsApp UI)
- Interactive WhatsApp conversation interface with retailer conversation threads.
- **Deterministic Hinglish NLP**: Handles greetings, rate/stock queries, multi-item order drafts (*"Parle-G 10 carton aur Surf Excel 5 carton chahiye"*), payment promises (*"1 ghante baad payment dunga"*), and opt-outs (*"STOP"*).
- **Human Takeover Mode**: Sales operator can toggle control to pause bot replies and communicate manually.

### 4. Orders & Owner Approval
- Strict state machine: `draft -> pending_owner_approval -> confirmed | rejected -> dispatched -> delivered`.
- AI and customers **cannot finalize orders**; owner must approve or reject from the inbox.
- Credit limit warnings and real-time stock validation prior to approval.
- **GST Tax Invoice**: Modal view with working printable/downloadable PDF format.

### 5. Inventory & Rates
- Live catalog management: Search, filter, and inline edit wholesale rates, MRP, GST%, and stock levels.
- **Instant Reflection**: Any price or stock edit is immediately reflected in the bot's next response without caching delays.

### 6. Customers (Kirana Store CRM)
- Retailer profiles with contact info, credit limits, outstanding balance, consent status, and opt-out controls.
- Search and filter Kirana stores; add new test customers safely.

### 7. Udhaar (Receivables Ledger)
- Comprehensive receivables tracking with customer aging indicators.
- Record partial and full settlement payments.
- **Automatic Job Cancellation**: Settling an overdue balance in full automatically cancels any pending reminder jobs.
- **Demo Payment Preview**: Displays simulated UPI QR code and instant payment link.

### 8. Follow-ups & Background Jobs
- Inspect durable scheduled jobs (payment reminders, order confirmations, missed call follow-ups).
- **Demo Speed Acceleration**: Displays virtual time alongside real execution time (`1 virtual hour = 1 real minute`).
- Manual triggers (*"Run Now"*) and cancellation controls.

### 9. Missed Calls Simulator
- Simulator trigger to demonstrate inbound missed call handling.
- **5-Minute Deduplication**: Prevents spamming repetitive callbacks to the same number.
- Automatic outbound welcome SMS/WhatsApp dispatch logged to the activity stream.

### 10. Call Logs & Simulated AI Calling
- Detailed logs of automated follow-up calls with duration, recording stub, and conversation transcripts.
- Outcome categorization (Payment promised, Wrong number, Owner unavailable, Callback requested).
- Prominent **SIMULATED CALL** badges to ensure demo safety.

### 11. Knowledge Base (FAQs)
- 20 pre-seeded distributor FAQs covering credit terms, delivery routes, minimum order quantities, return policies, and GST compliance.
- Searchable and editable in real time; unknown customer questions trigger automated human handoff.

### 12. Automation Rules
- Configurable rules: payment reminder cadence, missed call auto-messaging, out-of-stock owner alerts, and quiet hours.
- Toggle rules on/off per tenant with customizable delay thresholds.

### 13. Settings & Guardrails
- Configure business profile, working hours (e.g., 09:00 - 20:00), and quiet hours (21:00 - 08:00).
- **Tenant Kill Switch**: Instantly pauses all automated outbound messaging and scheduled jobs.
- Demo time scale configuration (Standard vs Demo Speed).

### 14. Audit Log
- Chronological, immutable tenant activity feed capturing every price change, order approval, payment receipt, and worker execution with ISO timestamps.

---

## 🛡️ Architecture & Core Invariants

```
ai-business-assistant/
├── apps/
│   ├── web/               # Next.js 14 App Router, React 18, Tailwind CSS
│   └── api/               # Express 4.21, TypeScript, Helmet, CORS, Background Worker
├── packages/
│   └── shared/            # Shared FMCG domain types, Zod schemas, 25 seeds & 20 FAQs
├── infrastructure/        # Docker Compose manifests (PostgreSQL/Redis) & SQL RLS
└── docs/                  # Architectural specs and FMCG niche documentation
```

### Core Business Invariants
1. **Zero Hallucination Guarantee**: Bot rates and stock numbers are pulled strictly from the database via server-side services.
2. **Order Approval Gate**: AI creates order drafts only; stock is decremented and credit receivables are posted **only upon owner approval**.
3. **Approval Idempotency**: Approving an order multiple times executes stock decrements and ledger postings exactly once.
4. **Timezone Accuracy**: All date and payment promise calculations (`Asia/Kolkata`) run through deterministic date math.
5. **Strict Multi-Tenancy**: Every request is scoped to `tenantId`. Cross-tenant reads or writes are rejected with 403 Forbidden.
6. **Safety Stop Conditions**: Jobs are immediately aborted if the customer opts out (`STOP`), pays their balance, or if quiet hours/kill switches are active.

---

## 🧪 Verification & Automated Test Suites

The application includes comprehensive test suites validating security, database safety, and FMCG business domain logic:

### 1. FMCG Domain Invariant Test Suite (28 Tests)
Verifies workspace generation, live rate edit reflection in bot, multi-item order drafting, unmutated stock prior to approval, idempotent owner approval, Asia/Kolkata promise scaling, deduplicated worker execution, payment cancellation of jobs, opt-out, human takeover, tenant isolation, and single-tenant reset:
```bash
pnpm --filter @ai-assistant/api test:domain
```
*Result: **28 Passed, 0 Failed***

### 2. Security & Tenant Isolation Suite (28 Tests)
Verifies JWT authentication, token tampering, cross-tenant isolation, RBAC role checks, CSRF origin verification, and session cookie protections:
```bash
pnpm --filter @ai-assistant/api test:security
```
*Result: **28 Passed, 0 Failed***

### 3. Database Safety Guard Suite (16 Tests)
Validates pre-connection safety guards against unapproved database modification:
```bash
pnpm --filter @ai-assistant/api test:db-guard
```
*Result: **16 Passed, 0 Failed***

### 4. Webhook & External Provider Integration Suite (12 Tests)
Validates Meta WhatsApp verification, signature security, missed-call deduplication, AI call transcript parsing, and Razorpay webhook settlement:
```bash
pnpm --filter @ai-assistant/api test:webhooks
```
*Result: **12 Passed, 0 Failed***

### 5. Multi-Process Persistence & Storage Safety Audit (6 Tests)
Validates multi-process SQLite WAL persistence, crash recovery, ACID rollback, and storage mode safety:
```bash
pnpm --filter @ai-assistant/api test:persistence
```
*Result: **6 Passed, 0 Failed***

### 6. TypeScript Strict Typecheck
```bash
pnpm check-types
```
*Result: **0 errors across all packages***

---

## 🚢 Private Pilot Deployment & Production Readiness

For staging/production deployment with genuine external providers (PostgreSQL, Meta WhatsApp Cloud API, Exotel/Sarvam Voice, and Razorpay), see the complete deployment runbook:
👉 **[DEPLOYMENT_CHECKLIST.md](file:///c:/Users/prati/OneDrive/Desktop/ai-business-assistant/DEPLOYMENT_CHECKLIST.md)**

---

## ⚠️ Honest Simulator Disclosures

To provide a safe and honest demonstration environment without third-party vendor dependencies:
- **WhatsApp Simulator**: Runs within the web interface; does not dispatch real WhatsApp messages unless live Meta Cloud API credentials are configured.
- **Telephony & AI Calling**: Generates realistic call logs and interactive transcripts in simulator mode; does not place live telephone calls.
- **Payments**: Generates mock UPI QR codes and simulated payment links for Kirana demonstrations; does not charge real bank accounts.
- **Tally / ERP Sync**: Displays exportable data formats; live bidirectional Tally XML/ODBC sync is architected for Phase 2.

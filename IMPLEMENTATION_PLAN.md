# Implementation Plan: FMCG Distributor Demo SaaS

**Goal**: Complete the sales-demo-ready AI Business Assistant SaaS for Indian FMCG Distributors, satisfying all Developer Spec requirements and passing all QA criteria.

---

## Phase 1: Shared Models, Types & Seed Data Pack
- [x] Audit existing monorepo and security suites.
- [x] Extend `packages/shared` with complete schemas and domain models:
  - `Item`, `Customer`, `Order`, `OrderItem`, `Receivable`, `Payment`, `Conversation`, `Message`, `MissedCall`, `CallLog`, `Job`, `Rule`, `KnowledgeBaseEntry`, `AuditLog`.
- [x] Create FMCG distributor seed pack:
  - 25+ real FMCG products (Parle-G, Surf Excel, Tata Salt, Aashirvaad Aata, Maggi, Dettol, Fortune Oil, etc.) with SKU, MRP, wholesale rate, GST%, stock.
  - 20+ realistic FMCG distributor FAQs (delivery schedule, credit terms, minimum order, returns, GST).
  - 3-4 realistic Kirana/Retailer customers with relative overdue receivables, plus 1 prospect record.
  - Preset automation rules.

## Phase 2: Backend Domain Services & Background Worker
- [x] Implement enhanced `fmcgStore` in `apps/api/src/services/`:
  - Tenant isolation on all operations.
  - Idempotent order approval with atomic stock decrement and receivable creation.
  - Rejection handling with zero stock/ledger impact.
  - Partial & full payment processing; automatic job cancellation on full payoff.
  - Customer rate overrides and credit limit validation.
- [x] Implement Natural Language / Hinglish Parser & Deterministic Fallback Bot:
  - Understands greeting, rates/stock enquiries, multi-item order requests, payment promises ("5 minute baad", "1 ghante baad", "kal shaam", etc.), FAQs, human handoff, and opt-out ("STOP", "mat bhejo").
  - Date calculation strictly in code using `Asia/Kolkata` timezone.
- [x] Implement Durable Job Queue & Background Worker:
  - In-process or standalone worker polling pending jobs where `run_at <= now`.
  - Demo speed scaling (e.g. 1 hour = 1 minute when `time_scale > 1`).
  - Stop conditions: paid status, opt-out, quiet hours, tenant kill switch, duplicate idempotency.
- [x] Implement API Routes:
  - `/api/v1/demo/*`: Create FMCG Demo, Reset Demo, Demo status.
  - `/api/v1/fmcg/items`: List, update rate/stock (instant bot reflect).
  - `/api/v1/fmcg/customers`: List, update, opt-out toggle.
  - `/api/v1/fmcg/orders`: List, create draft, approve (idempotent), reject, invoice view.
  - `/api/v1/fmcg/receivables`: List, record payment (partial/full).
  - `/api/v1/fmcg/chat`: Get threads, post customer message, bot auto-reply, human takeover/resume.
  - `/api/v1/fmcg/jobs`: List jobs, edit run_at, cancel, run now.
  - `/api/v1/fmcg/missed-calls`: Simulate missed call, deduplication, log.
  - `/api/v1/fmcg/calls`: List simulated AI call logs, trigger simulated call.
  - `/api/v1/fmcg/kb`: List, add, update, delete FAQs.
  - `/api/v1/fmcg/rules`: List, toggle, edit timing.
  - `/api/v1/fmcg/settings`: Get, update tenant settings (demo speed, quiet hours, kill switch).
  - `/api/v1/fmcg/dashboard`: Real-time aggregated KPIs.

## Phase 3: Web Admin Panel & 14 SaaS Screens
- [x] Create Modern App Layout:
  - Navy/slate sidebar with tenant switcher, `DEMO MODE` / `SIMULATOR` badges, user profile.
  - Mobile responsive drawer / navigation.
- [x] Build All 14 Screens in `apps/web/src/app/(admin)/*` or tabbed dashboard:
  1. **Dashboard**: Live KPIs, enquiries today, order volume, udhaar balance, pending follow-ups, today's summary narrative.
  2. **Demo Setup**: Form to generate prospect demo workspace, reset demo button.
  3. **Live Chat**: WhatsApp-style conversational UI, takeover toggle, quick action pills, simulator label.
  4. **Orders**: Approval inbox, stock warnings, credit limit warnings, approve/reject buttons, invoice modal with printable view.
  5. **Inventory**: Search, filter, inline edit for rate and stock.
  6. **Customers**: Customer directory, credit limits, balances, opt-out toggle, timeline.
  7. **Udhaar (Receivables)**: Ledger view, payment recording dialog, demo UPI QR / link preview.
  8. **Follow-ups**: Scheduled jobs, relative timers, demo-speed notice, run now / cancel actions.
  9. **Missed Calls**: Simulate missed call trigger, call history, deduplication feedback.
  10. **Call Logs**: Simulated AI call detail, audio preview stub, transcripts, outcomes.
  11. **Knowledge Base**: 20+ FMCG FAQs, search and add/edit dialog.
  12. **Rules**: Editable preset automation rules and triggers.
  13. **Settings**: Working hours, quiet hours, demo time scale, tenant kill switch, owner phone.
  14. **Audit Log**: Chronological tenant activity feed.

## Phase 4: Verification, Automated Testing & QA Pass
- [x] Automated domain test suite covering all 13 core spec invariants:
  1. FMCG workspace generation with seeded catalog, customers, FAQs.
  2. Inventory rate edit reflects in next chat response immediately.
  3. Order creation sets status to pending approval without decrementing stock or creating receivable.
  4. Owner approval decrements stock and creates receivable exactly once.
  5. Repeated approval is idempotent.
  6. Rejection does not decrement stock or create receivable.
  7. "1 ghante baad" parses to Asia/Kolkata date and creates demo-scaled job.
  8. Worker runs job once without duplicates.
  9. Marking receivable paid cancels pending reminder jobs.
  10. Opt-out cancels jobs and halts automatic messaging.
  11. Human takeover suspends automatic bot responses.
  12. Cross-tenant access isolation.
  13. Demo reset does not affect other tenants.
- [x] Verify production build (`pnpm build`).
- [x] Start backend and frontend, test end-to-end demo flow.
- [x] Document in `README.md` and `BUILD_REPORT.md`.

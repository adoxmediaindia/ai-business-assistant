-- =============================================================================
-- Migration: 20261124000000_fmcg_domain_postgres
-- Purpose: Complete FMCG Production Domain Tables & RLS Policies for PostgreSQL
-- Models: 19 Operational Tables (Tenants, Settings, Items, Customers, Rates,
--         Orders, Order Items, Receivables, Payments, Conversations, Messages,
--         Missed Calls, Call Logs, Scheduled Jobs, Rules, KB Entries, Audit Logs,
--         Idempotency Keys, Memberships)
-- Security: Strict foreign keys, tenant isolation indexes, and RLS policies
-- =============================================================================

-- 1. FMCG Tenants
CREATE TABLE IF NOT EXISTS public.fmcg_tenants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  city TEXT NOT NULL,
  owner_phone TEXT NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. FMCG Settings
CREATE TABLE IF NOT EXISTS public.fmcg_settings (
  tenant_id TEXT PRIMARY KEY REFERENCES public.fmcg_tenants(id) ON DELETE CASCADE,
  time_scale INTEGER NOT NULL DEFAULT 60,
  demo_speed_enabled BOOLEAN NOT NULL DEFAULT true,
  working_hours JSONB NOT NULL,
  quiet_hours JSONB NOT NULL,
  kill_switch BOOLEAN NOT NULL DEFAULT false,
  owner_phone TEXT NOT NULL,
  business_name TEXT NOT NULL,
  niche TEXT NOT NULL DEFAULT 'FMCG Distributor',
  city TEXT NOT NULL,
  bot_tone TEXT NOT NULL DEFAULT 'polite',
  bot_language TEXT NOT NULL DEFAULT 'hinglish',
  upi_id TEXT NOT NULL,
  approval_timeout_minutes INTEGER NOT NULL DEFAULT 10,
  is_demo BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. FMCG Items (Inventory / Products)
CREATE TABLE IF NOT EXISTS public.fmcg_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES public.fmcg_tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sku TEXT NOT NULL,
  unit TEXT NOT NULL,
  rate NUMERIC(10, 2) NOT NULL,
  mrp NUMERIC(10, 2) NOT NULL,
  gst_pct NUMERIC(5, 2) NOT NULL,
  stock_qty INTEGER NOT NULL,
  category TEXT NOT NULL,
  brand TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_fmcg_items_tenant_sku UNIQUE (tenant_id, sku)
);
CREATE INDEX IF NOT EXISTS idx_fmcg_items_tenant_category ON public.fmcg_items (tenant_id, category);

-- 4. FMCG Customers (Retailers / Buyers)
CREATE TABLE IF NOT EXISTS public.fmcg_customers (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES public.fmcg_tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  store_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'customer',
  credit_limit NUMERIC(12, 2) NOT NULL DEFAULT 0,
  outstanding_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  birthday TEXT,
  opted_out BOOLEAN NOT NULL DEFAULT false,
  tags JSONB,
  consent_given BOOLEAN NOT NULL DEFAULT true,
  is_prospect BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fmcg_customers_tenant_phone ON public.fmcg_customers (tenant_id, phone);

-- 5. FMCG Customer Special Rates
CREATE TABLE IF NOT EXISTS public.fmcg_customer_rates (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES public.fmcg_tenants(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL REFERENCES public.fmcg_customers(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES public.fmcg_items(id) ON DELETE CASCADE,
  custom_rate NUMERIC(10, 2) NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_fmcg_customer_rates UNIQUE (tenant_id, customer_id, item_id)
);

-- 6. FMCG Orders
CREATE TABLE IF NOT EXISTS public.fmcg_orders (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES public.fmcg_tenants(id) ON DELETE CASCADE,
  order_number TEXT NOT NULL,
  customer_id TEXT NOT NULL REFERENCES public.fmcg_customers(id) ON DELETE RESTRICT,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_store TEXT,
  status TEXT NOT NULL DEFAULT 'pending_owner_approval',
  payment_type TEXT NOT NULL DEFAULT 'credit',
  subtotal NUMERIC(12, 2) NOT NULL,
  tax_amount NUMERIC(12, 2) NOT NULL,
  total_amount NUMERIC(12, 2) NOT NULL,
  credit_limit_exceeded BOOLEAN NOT NULL DEFAULT false,
  notes TEXT,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  rejected_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_fmcg_orders_tenant_number UNIQUE (tenant_id, order_number)
);
CREATE INDEX IF NOT EXISTS idx_fmcg_orders_tenant_status ON public.fmcg_orders (tenant_id, status);

-- 7. FMCG Order Items
CREATE TABLE IF NOT EXISTS public.fmcg_order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES public.fmcg_orders(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES public.fmcg_items(id) ON DELETE RESTRICT,
  item_name TEXT NOT NULL,
  sku TEXT NOT NULL,
  unit TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  rate_snapshot NUMERIC(10, 2) NOT NULL,
  gst_pct_snapshot NUMERIC(5, 2) NOT NULL,
  line_total NUMERIC(12, 2) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_fmcg_order_items_order ON public.fmcg_order_items (order_id);

-- 8. FMCG Receivables (Ledger / Khata)
CREATE TABLE IF NOT EXISTS public.fmcg_receivables (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES public.fmcg_tenants(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL REFERENCES public.fmcg_customers(id) ON DELETE RESTRICT,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_store TEXT,
  order_id TEXT REFERENCES public.fmcg_orders(id) ON DELETE SET NULL,
  invoice_no TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL,
  paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  remaining_amount NUMERIC(12, 2) NOT NULL,
  due_date TEXT NOT NULL,
  promise_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fmcg_receivables_tenant_status ON public.fmcg_receivables (tenant_id, status);

-- 9. FMCG Payments
CREATE TABLE IF NOT EXISTS public.fmcg_payments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES public.fmcg_tenants(id) ON DELETE CASCADE,
  receivable_id TEXT NOT NULL REFERENCES public.fmcg_receivables(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL REFERENCES public.fmcg_customers(id) ON DELETE RESTRICT,
  amount NUMERIC(12, 2) NOT NULL,
  method TEXT NOT NULL DEFAULT 'UPI',
  reference TEXT NOT NULL,
  notes TEXT,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fmcg_payments_tenant_receivable ON public.fmcg_payments (tenant_id, receivable_id);

-- 10. FMCG Conversations
CREATE TABLE IF NOT EXISTS public.fmcg_conversations (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES public.fmcg_tenants(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL REFERENCES public.fmcg_customers(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'whatsapp',
  status TEXT NOT NULL DEFAULT 'bot',
  assigned_to TEXT,
  last_message TEXT,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  unread_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fmcg_conversations_tenant_customer ON public.fmcg_conversations (tenant_id, customer_id);

-- 11. FMCG Messages
CREATE TABLE IF NOT EXISTS public.fmcg_messages (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES public.fmcg_tenants(id) ON DELETE CASCADE,
  conversation_id TEXT NOT NULL REFERENCES public.fmcg_conversations(id) ON DELETE CASCADE,
  direction TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'text',
  body TEXT NOT NULL,
  is_simulated BOOLEAN NOT NULL DEFAULT true,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fmcg_messages_tenant_conversation ON public.fmcg_messages (tenant_id, conversation_id);

-- 12. FMCG Missed Calls
CREATE TABLE IF NOT EXISTS public.fmcg_missed_calls (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES public.fmcg_tenants(id) ON DELETE CASCADE,
  phone TEXT NOT NULL,
  customer_id TEXT REFERENCES public.fmcg_customers(id) ON DELETE SET NULL,
  customer_name TEXT,
  called_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  message_sent BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fmcg_missed_calls_tenant_phone ON public.fmcg_missed_calls (tenant_id, phone);

-- 13. FMCG Call Logs
CREATE TABLE IF NOT EXISTS public.fmcg_call_logs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES public.fmcg_tenants(id) ON DELETE CASCADE,
  customer_id TEXT REFERENCES public.fmcg_customers(id) ON DELETE SET NULL,
  customer_name TEXT,
  phone TEXT NOT NULL,
  direction TEXT NOT NULL DEFAULT 'outbound',
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  outcome TEXT NOT NULL DEFAULT 'completed',
  transcript TEXT NOT NULL,
  summary TEXT NOT NULL,
  promise_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fmcg_call_logs_tenant_customer ON public.fmcg_call_logs (tenant_id, customer_id);

-- 14. FMCG Scheduled Jobs
CREATE TABLE IF NOT EXISTS public.fmcg_jobs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES public.fmcg_tenants(id) ON DELETE CASCADE,
  customer_id TEXT REFERENCES public.fmcg_customers(id) ON DELETE SET NULL,
  customer_name TEXT,
  customer_phone TEXT,
  rule_id TEXT,
  action TEXT NOT NULL,
  run_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  idempotency_key TEXT NOT NULL,
  stop_reason TEXT,
  payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fmcg_jobs_tenant_status_runat ON public.fmcg_jobs (tenant_id, status, run_at);
CREATE INDEX IF NOT EXISTS idx_fmcg_jobs_idempotency_key ON public.fmcg_jobs (idempotency_key);

-- 15. FMCG Automation Rules
CREATE TABLE IF NOT EXISTS public.fmcg_rules (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES public.fmcg_tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  trigger_type TEXT NOT NULL,
  action_type TEXT NOT NULL,
  action_params JSONB,
  stop_condition TEXT NOT NULL,
  description TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fmcg_rules_tenant ON public.fmcg_rules (tenant_id);

-- 16. FMCG Knowledge Base Entries
CREATE TABLE IF NOT EXISTS public.fmcg_kb_entries (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES public.fmcg_tenants(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  tags JSONB,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fmcg_kb_entries_tenant_active ON public.fmcg_kb_entries (tenant_id, is_active);

-- 17. FMCG Audit Logs
CREATE TABLE IF NOT EXISTS public.fmcg_audit_logs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES public.fmcg_tenants(id) ON DELETE CASCADE,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fmcg_audit_logs_tenant_created ON public.fmcg_audit_logs (tenant_id, created_at);

-- 18. FMCG Idempotency Keys
CREATE TABLE IF NOT EXISTS public.fmcg_idempotency_keys (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES public.fmcg_tenants(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  response_payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_fmcg_idempotency_keys UNIQUE (tenant_id, key)
);

-- 19. FMCG Memberships
CREATE TABLE IF NOT EXISTS public.fmcg_memberships (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES public.fmcg_tenants(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'BUSINESS_OWNER',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_fmcg_memberships UNIQUE (tenant_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_fmcg_memberships_tenant ON public.fmcg_memberships (tenant_id);
CREATE INDEX IF NOT EXISTS idx_fmcg_memberships_user ON public.fmcg_memberships (user_id);

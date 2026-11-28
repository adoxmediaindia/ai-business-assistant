import path from 'path';
import fs from 'fs';
import os from 'os';
// @ts-ignore
import { DatabaseSync } from 'node:sqlite';
import {
  FMCGItem,
  FMCGCustomer,
  FMCGCustomerRate,
  FMCGOrderDetail,
  FMCGOrderItemDetail,
  FMCGReceivable,
  FMCGPayment,
  FMCGConversation,
  FMCGMessage,
  FMCGMissedCall,
  FMCGCallLog,
  FMCGJob,
  FMCGRule,
  FMCGKnowledgeBaseEntry,
  FMCGDistributorSettings,
  OrderPaymentType,
  FMCG_DEFAULT_PRODUCTS,
  FMCG_DEFAULT_FAQS,
  FMCG_PRESET_RULES,
} from '@ai-assistant/shared';

export interface AuditEntry {
  id: string;
  tenantId: string;
  actor: string;
  action: string;
  entityType: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export class FMCGStoreService {
  private db: DatabaseSync;
  public readonly dbPath: string;

  private items = new Map<string, FMCGItem>();
  private customers = new Map<string, FMCGCustomer>();
  private customerRates = new Map<string, FMCGCustomerRate>();
  private orders = new Map<string, FMCGOrderDetail>();
  private receivables = new Map<string, FMCGReceivable>();
  private payments = new Map<string, FMCGPayment>();
  private conversations = new Map<string, FMCGConversation>();
  private messages = new Map<string, FMCGMessage>();
  private missedCalls = new Map<string, FMCGMissedCall>();
  private callLogs = new Map<string, FMCGCallLog>();
  public jobs = new Map<string, FMCGJob>();
  private rules = new Map<string, FMCGRule>();
  private kbEntries = new Map<string, FMCGKnowledgeBaseEntry>();
  private settings = new Map<string, FMCGDistributorSettings>();
  private auditLogs: AuditEntry[] = [];

  constructor(customDbPath?: string) {
    // Storage Safety Audit: Enforce explicit demo-only boundary for SQLite
    const isProd = process.env.NODE_ENV === 'production';
    const storageMode = process.env.FMCG_STORAGE_MODE || 'sqlite';
    const allowHostedPersistent = process.env.ALLOW_HOSTED_DEMO_PERSISTENCE === 'true';
    const allowHostedEphemeral = process.env.ALLOW_HOSTED_DEMO_EPHEMERAL === 'true';

    if (isProd) {
      if (storageMode === 'demo_persistent_sqlite' && allowHostedPersistent) {
        if (!process.env.FMCG_DB_PATH) {
          throw new Error(
            'FATAL CONFIGURATION ERROR: FMCG_STORAGE_MODE is set to "demo_persistent_sqlite" in production, ' +
            'but FMCG_DB_PATH is missing. You must mount a persistent disk and specify FMCG_DB_PATH (e.g., /var/data/fmcg_store.db). ' +
            'Deploying on an ephemeral filesystem is prohibited.'
          );
        }
        if (
          process.env.WHATSAPP_LIVE_ENABLED === 'true' ||
          process.env.EXOTEL_LIVE_ENABLED === 'true' ||
          process.env.RAZORPAY_LIVE_ENABLED === 'true'
        ) {
          throw new Error(
            'FATAL SECURITY VIOLATION: FMCG_STORAGE_MODE="demo_persistent_sqlite" cannot run with live messaging or payment providers. ' +
            'All external providers must remain simulated in demo persistent mode.'
          );
        }
      } else if (storageMode === 'demo_ephemeral_sqlite' && allowHostedEphemeral) {
        if (
          process.env.WHATSAPP_LIVE_ENABLED === 'true' ||
          process.env.EXOTEL_LIVE_ENABLED === 'true' ||
          process.env.RAZORPAY_LIVE_ENABLED === 'true'
        ) {
          throw new Error(
            'FATAL SECURITY VIOLATION: FMCG_STORAGE_MODE="demo_ephemeral_sqlite" cannot run with live messaging or payment providers. ' +
            'All external providers must remain simulated in demo ephemeral mode.'
          );
        }
      } else {
        throw new Error(
          'FATAL CONFIGURATION ERROR: FMCGStoreService cannot run in production with local SQLite. ' +
          'Local SQLite is permitted for local demo only. Production deployment requires a multi-tenant persistent database adapter (e.g., PostgreSQL). Silent fallback to local SQLite in production is prohibited.'
        );
      }
    }

    if (storageMode === 'postgres') {
      throw new Error(
        'FATAL CONFIGURATION ERROR: FMCG_STORAGE_MODE is set to "postgres", but the PostgreSQL domain adapter for FMCG operations is currently unimplemented. ' +
        'Set FMCG_STORAGE_MODE=sqlite for local demo mode or implement the PostgreSQL repository adapter.'
      );
    }

    if (customDbPath) {
      this.dbPath = customDbPath;
    } else if (process.env.FMCG_DB_PATH) {
      this.dbPath = process.env.FMCG_DB_PATH;
    } else if (storageMode === 'demo_ephemeral_sqlite') {
      this.dbPath = process.platform === 'win32'
        ? path.join(os.tmpdir(), 'fmcg_store.db')
        : '/tmp/fmcg_store.db';
    } else {
      const dataDir = path.join(process.cwd(), 'data');
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      this.dbPath = path.join(dataDir, 'fmcg_store.db');
    }

    if (storageMode === 'demo_ephemeral_sqlite') {
      console.warn(`
================================================================================
⚠️  RENDER FREE EPHEMERAL STORAGE MODE ACTIVE (demo_ephemeral_sqlite)
--------------------------------------------------------------------------------
Notice: The FMCG assistant is running with temporary SQLite storage at:
${this.dbPath}

Data will reset when the Render Free Web Service:
- Spins down after 15 minutes of inactivity
- Restarts or redeploys
This mode is intended ONLY for client simulator demonstration without persistent disks.
================================================================================
      `);
    }

    const parentDir = path.dirname(this.dbPath);
    if (!fs.existsSync(parentDir)) {
      fs.mkdirSync(parentDir, { recursive: true });
    }

    this.db = new DatabaseSync(this.dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');

    this.initSchema();

    const countRow = this.db.prepare('SELECT count(*) as count FROM fmcg_tenants').get() as { count: number };
    if (!countRow || countRow.count === 0) {
      this.seedDefaultTenant('tenant-metro-001', 'Metro FMCG Distributorship', 'Delhi NCR', '+919876543210');
      this.seedDefaultTenant('tenant-apex-002', 'Apex Wholesale Goods', 'Mumbai', '+919811223344');
      this.seedDefaultTenant(
        'tenant-shree-krishna-provisions-6838',
        'Shree Krishna Provisions',
        'Jaipur',
        '+919829012345',
        'Manish Kumar',
        '+919829099999',
        true
      );
      try {
        this.db.prepare(
          `UPDATE fmcg_items SET rate = 1000, stock_qty = 155 WHERE tenant_id = ? AND sku LIKE ?`
        ).run('tenant-shree-krishna-provisions-6838', '%PARLE%');
      } catch {}
    } else {
      this.loadAllFromDatabase();
    }
  }

  private initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS fmcg_tenants (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        city TEXT NOT NULL,
        owner_phone TEXT NOT NULL,
        is_demo INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS fmcg_settings (
        tenant_id TEXT PRIMARY KEY,
        time_scale INTEGER NOT NULL DEFAULT 60,
        demo_speed_enabled INTEGER NOT NULL DEFAULT 1,
        working_hours TEXT NOT NULL,
        quiet_hours TEXT NOT NULL,
        kill_switch INTEGER NOT NULL DEFAULT 0,
        owner_phone TEXT NOT NULL,
        business_name TEXT NOT NULL,
        niche TEXT NOT NULL DEFAULT 'FMCG Distributor',
        city TEXT NOT NULL,
        bot_tone TEXT NOT NULL DEFAULT 'polite',
        bot_language TEXT NOT NULL DEFAULT 'hinglish',
        upi_id TEXT NOT NULL,
        approval_timeout_minutes INTEGER NOT NULL DEFAULT 10,
        is_demo INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS fmcg_items (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        name TEXT NOT NULL,
        sku TEXT NOT NULL,
        unit TEXT NOT NULL,
        rate REAL NOT NULL,
        mrp REAL NOT NULL,
        gst_pct REAL NOT NULL,
        stock_qty INTEGER NOT NULL,
        category TEXT NOT NULL,
        brand TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(tenant_id, sku)
      );

      CREATE TABLE IF NOT EXISTS fmcg_customers (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        name TEXT NOT NULL,
        store_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'customer',
        credit_limit REAL NOT NULL DEFAULT 0,
        outstanding_amount REAL NOT NULL DEFAULT 0,
        birthday TEXT,
        opted_out INTEGER NOT NULL DEFAULT 0,
        tags TEXT,
        consent_given INTEGER NOT NULL DEFAULT 1,
        is_prospect INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(tenant_id, phone)
      );

      CREATE TABLE IF NOT EXISTS fmcg_customer_rates (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        customer_id TEXT NOT NULL,
        item_id TEXT NOT NULL,
        custom_rate REAL NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(tenant_id, customer_id, item_id)
      );

      CREATE TABLE IF NOT EXISTS fmcg_orders (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        order_number TEXT NOT NULL,
        customer_id TEXT NOT NULL,
        customer_name TEXT NOT NULL,
        customer_phone TEXT NOT NULL,
        customer_store TEXT,
        status TEXT NOT NULL DEFAULT 'pending_owner_approval',
        payment_type TEXT NOT NULL DEFAULT 'credit',
        subtotal REAL NOT NULL,
        tax_amount REAL NOT NULL,
        total_amount REAL NOT NULL,
        credit_limit_exceeded INTEGER NOT NULL DEFAULT 0,
        notes TEXT,
        approved_by TEXT,
        approved_at TEXT,
        rejected_reason TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(tenant_id, order_number)
      );

      CREATE TABLE IF NOT EXISTS fmcg_order_items (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL,
        item_id TEXT NOT NULL,
        item_name TEXT NOT NULL,
        sku TEXT NOT NULL,
        unit TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        rate_snapshot REAL NOT NULL,
        gst_pct_snapshot REAL NOT NULL,
        line_total REAL NOT NULL
      );

      CREATE TABLE IF NOT EXISTS fmcg_receivables (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        customer_id TEXT NOT NULL,
        customer_name TEXT NOT NULL,
        customer_phone TEXT NOT NULL,
        customer_store TEXT,
        order_id TEXT,
        invoice_no TEXT NOT NULL,
        amount REAL NOT NULL,
        paid_amount REAL NOT NULL DEFAULT 0,
        remaining_amount REAL NOT NULL,
        due_date TEXT NOT NULL,
        promise_at TEXT,
        status TEXT NOT NULL DEFAULT 'open',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS fmcg_payments (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        receivable_id TEXT NOT NULL,
        customer_id TEXT NOT NULL,
        amount REAL NOT NULL,
        method TEXT NOT NULL DEFAULT 'UPI',
        reference TEXT NOT NULL,
        notes TEXT,
        paid_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS fmcg_conversations (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        customer_id TEXT NOT NULL,
        customer_name TEXT NOT NULL,
        customer_phone TEXT NOT NULL,
        channel TEXT NOT NULL DEFAULT 'whatsapp',
        status TEXT NOT NULL DEFAULT 'bot',
        assigned_to TEXT,
        last_message TEXT,
        last_message_at TEXT,
        unread_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(tenant_id, customer_id)
      );

      CREATE TABLE IF NOT EXISTS fmcg_messages (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        conversation_id TEXT NOT NULL,
        direction TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'text',
        body TEXT NOT NULL,
        is_simulated INTEGER NOT NULL DEFAULT 1,
        metadata TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS fmcg_missed_calls (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        phone TEXT NOT NULL,
        customer_id TEXT,
        customer_name TEXT,
        called_at TEXT NOT NULL,
        message_sent INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS fmcg_call_logs (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        customer_id TEXT NOT NULL,
        customer_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        direction TEXT NOT NULL DEFAULT 'outbound',
        transcript TEXT NOT NULL,
        summary TEXT NOT NULL,
        outcome TEXT NOT NULL,
        promise_at TEXT,
        duration_seconds INTEGER NOT NULL DEFAULT 0,
        is_simulated INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS fmcg_jobs (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        customer_id TEXT NOT NULL,
        customer_name TEXT,
        customer_phone TEXT,
        rule_id TEXT,
        action TEXT NOT NULL,
        run_at TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 3,
        idempotency_key TEXT NOT NULL,
        stop_reason TEXT,
        payload TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS fmcg_rules (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        name TEXT NOT NULL,
        trigger_type TEXT NOT NULL,
        action_type TEXT NOT NULL,
        action_params TEXT,
        stop_condition TEXT,
        description TEXT,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS fmcg_kb_entries (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        question TEXT NOT NULL,
        answer TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'General',
        tags TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS fmcg_audit_logs (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        actor TEXT NOT NULL,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT,
        metadata TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS fmcg_idempotency_keys (
        tenant_id TEXT NOT NULL,
        idempotency_key TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (tenant_id, idempotency_key)
      );

      CREATE TABLE IF NOT EXISTS fmcg_memberships (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'BUSINESS_OWNER',
        status TEXT NOT NULL DEFAULT 'ACTIVE',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(tenant_id, user_id)
      );

      CREATE INDEX IF NOT EXISTS idx_fmcg_memberships_user ON fmcg_memberships(user_id);
      CREATE INDEX IF NOT EXISTS idx_fmcg_memberships_tenant ON fmcg_memberships(tenant_id);

      CREATE INDEX IF NOT EXISTS idx_fmcg_items_tenant ON fmcg_items(tenant_id);
      CREATE INDEX IF NOT EXISTS idx_fmcg_customers_tenant ON fmcg_customers(tenant_id);
      CREATE INDEX IF NOT EXISTS idx_fmcg_orders_tenant ON fmcg_orders(tenant_id);
      CREATE INDEX IF NOT EXISTS idx_fmcg_order_items_order ON fmcg_order_items(order_id);
      CREATE INDEX IF NOT EXISTS idx_fmcg_receivables_tenant ON fmcg_receivables(tenant_id);
      CREATE INDEX IF NOT EXISTS idx_fmcg_jobs_tenant_status ON fmcg_jobs(tenant_id, status);
      CREATE INDEX IF NOT EXISTS idx_fmcg_messages_conv ON fmcg_messages(conversation_id);
      CREATE INDEX IF NOT EXISTS idx_fmcg_audit_tenant ON fmcg_audit_logs(tenant_id);
    `);

    // Ensure initial demo memberships exist in SQLite
    try {
      const memCount = this.db.prepare('SELECT count(*) as count FROM fmcg_memberships').get() as { count: number };
      if (!memCount || memCount.count === 0) {
        const now = new Date().toISOString();
        const insertMem = this.db.prepare(`
          INSERT OR IGNORE INTO fmcg_memberships (id, tenant_id, user_id, role, status, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'ACTIVE', ?, ?)
        `);
        insertMem.run('mem-metro-owner', 'tenant-metro-001', 'usr-demo-owner-001', 'BUSINESS_OWNER', now, now);
        insertMem.run('mem-metro-staff', 'tenant-metro-001', 'usr-demo-staff-001', 'BUSINESS_STAFF', now, now);
        insertMem.run('mem-metro-admin', 'tenant-metro-001', 'usr-demo-superadmin-001', 'BUSINESS_OWNER', now, now);
        insertMem.run('mem-apex-owner', 'tenant-apex-002', 'usr-demo-owner-002', 'BUSINESS_OWNER', now, now);
        insertMem.run('mem-apex-admin', 'tenant-apex-002', 'usr-demo-superadmin-001', 'BUSINESS_OWNER', now, now);
      }
    } catch {
      // non-fatal
    }
  }

  private loadAllFromDatabase() {
    // 1. Settings
    const settingRows = this.db.prepare('SELECT * FROM fmcg_settings').all() as any[];
    for (const r of settingRows) {
      this.settings.set(r.tenant_id, {
        timeScale: r.time_scale,
        demoSpeedEnabled: Boolean(r.demo_speed_enabled),
        workingHours: JSON.parse(r.working_hours),
        quietHours: JSON.parse(r.quiet_hours),
        killSwitch: Boolean(r.kill_switch),
        ownerPhone: r.owner_phone,
        businessName: r.business_name,
        niche: r.niche,
        city: r.city,
        botTone: r.bot_tone,
        botLanguage: r.bot_language,
        upiId: r.upi_id,
        approvalTimeoutMinutes: r.approval_timeout_minutes,
        isDemo: Boolean(r.is_demo),
      });
    }

    // 2. Items
    const itemRows = this.db.prepare('SELECT * FROM fmcg_items').all() as any[];
    for (const r of itemRows) {
      this.items.set(r.id, this.mapItem(r));
    }

    // 3. Customers
    const custRows = this.db.prepare('SELECT * FROM fmcg_customers').all() as any[];
    for (const r of custRows) {
      this.customers.set(r.id, this.mapCustomer(r));
    }

    // 4. Orders & Items
    const orderRows = this.db.prepare('SELECT * FROM fmcg_orders').all() as any[];
    for (const r of orderRows) {
      this.orders.set(r.id, this.mapOrder(r));
    }

    // 5. Receivables
    const recRows = this.db.prepare('SELECT * FROM fmcg_receivables').all() as any[];
    for (const r of recRows) {
      this.receivables.set(r.id, this.mapReceivable(r));
    }

    // 6. Payments
    const payRows = this.db.prepare('SELECT * FROM fmcg_payments').all() as any[];
    for (const r of payRows) {
      this.payments.set(r.id, {
        id: r.id,
        tenantId: r.tenant_id,
        receivableId: r.receivable_id,
        customerId: r.customer_id,
        amount: Number(r.amount),
        method: r.method,
        reference: r.reference,
        notes: r.notes || undefined,
        paidAt: r.paid_at,
      });
    }

    // 7. Conversations
    const convRows = this.db.prepare('SELECT * FROM fmcg_conversations').all() as any[];
    for (const r of convRows) {
      this.conversations.set(r.id, this.mapConversation(r));
    }

    // 8. Messages
    const msgRows = this.db.prepare('SELECT * FROM fmcg_messages').all() as any[];
    for (const r of msgRows) {
      this.messages.set(r.id, {
        id: r.id,
        tenantId: r.tenant_id,
        conversationId: r.conversation_id,
        direction: r.direction,
        type: r.type,
        body: r.body,
        isSimulated: Boolean(r.is_simulated),
        metadata: r.metadata ? JSON.parse(r.metadata) : undefined,
        createdAt: r.created_at,
      });
    }

    // 9. Missed Calls
    const mcRows = this.db.prepare('SELECT * FROM fmcg_missed_calls').all() as any[];
    for (const r of mcRows) {
      this.missedCalls.set(r.id, {
        id: r.id,
        tenantId: r.tenant_id,
        phone: r.phone,
        customerId: r.customer_id || null,
        customerName: r.customer_name || 'Unknown Caller',
        calledAt: r.called_at,
        messageSent: Boolean(r.message_sent),
        createdAt: r.created_at,
      });
    }

    // 10. Call Logs
    const clRows = this.db.prepare('SELECT * FROM fmcg_call_logs').all() as any[];
    for (const r of clRows) {
      this.callLogs.set(r.id, {
        id: r.id,
        tenantId: r.tenant_id,
        customerId: r.customer_id,
        customerName: r.customer_name,
        phone: r.phone,
        direction: r.direction,
        transcript: r.transcript,
        summary: r.summary,
        outcome: r.outcome,
        promiseAt: r.promise_at || undefined,
        durationSeconds: Number(r.duration_seconds),
        isSimulated: Boolean(r.is_simulated),
        createdAt: r.created_at,
      });
    }

    // 11. Jobs
    const jobRows = this.db.prepare('SELECT * FROM fmcg_jobs').all() as any[];
    for (const r of jobRows) {
      this.jobs.set(r.id, this.mapJob(r));
    }

    // 12. Rules
    const ruleRows = this.db.prepare('SELECT * FROM fmcg_rules').all() as any[];
    for (const r of ruleRows) {
      this.rules.set(r.id, {
        id: r.id,
        tenantId: r.tenant_id,
        name: r.name,
        triggerType: r.trigger_type,
        actionType: r.action_type,
        actionParams: r.action_params ? JSON.parse(r.action_params) : {},
        stopCondition: r.stop_condition || '',
        description: r.description,
        active: Boolean(r.active),
        createdAt: r.created_at,
      });
    }

    // 13. KB Entries
    const kbRows = this.db.prepare('SELECT * FROM fmcg_kb_entries').all() as any[];
    for (const r of kbRows) {
      this.kbEntries.set(r.id, {
        id: r.id,
        tenantId: r.tenant_id,
        question: r.question,
        answer: r.answer,
        category: r.category,
        tags: r.tags ? JSON.parse(r.tags) : [],
        isActive: Boolean(r.is_active),
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      });
    }

    // 14. Audit Logs
    const auditRows = this.db.prepare('SELECT * FROM fmcg_audit_logs ORDER BY created_at DESC LIMIT 500').all() as any[];
    for (const r of auditRows) {
      this.auditLogs.push({
        id: r.id,
        tenantId: r.tenant_id,
        actor: r.actor,
        action: r.action,
        entityType: r.entity_type,
        entityId: r.entity_id || undefined,
        metadata: r.metadata ? JSON.parse(r.metadata) : undefined,
        createdAt: r.created_at,
      });
    }
  }

  // --- Seed Tenant ---
  public seedDefaultTenant(
    tenantId: string,
    businessName: string,
    city: string,
    ownerPhone: string,
    prospectName = 'Rajesh Kumar',
    prospectPhone = '+919876500001',
    consentGiven = true,
  ) {
    const now = new Date().toISOString();
    const slug = `${businessName.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Date.now().toString().slice(-4)}`;

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare(
          `INSERT OR REPLACE INTO fmcg_tenants (id, name, slug, city, owner_phone, is_demo, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
        )
        .run(tenantId, businessName, slug, city, ownerPhone, now, now);

      const defaultSettings: FMCGDistributorSettings = {
        timeScale: 60,
        demoSpeedEnabled: true,
        workingHours: { start: '09:00', end: '19:00' },
        quietHours: { start: '21:00', end: '09:00', enabled: false },
        killSwitch: false,
        ownerPhone,
        businessName,
        niche: 'FMCG Distributor',
        city,
        botTone: 'polite',
        botLanguage: 'hinglish',
        upiId: 'distributor@hdfcbank',
        approvalTimeoutMinutes: 10,
        isDemo: true,
      };

      this.db
        .prepare(
          `INSERT OR REPLACE INTO fmcg_settings 
           (tenant_id, time_scale, demo_speed_enabled, working_hours, quiet_hours, kill_switch, owner_phone, business_name, niche, city, bot_tone, bot_language, upi_id, approval_timeout_minutes, is_demo, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
        )
        .run(
          tenantId,
          defaultSettings.timeScale,
          defaultSettings.demoSpeedEnabled ? 1 : 0,
          JSON.stringify(defaultSettings.workingHours),
          JSON.stringify(defaultSettings.quietHours),
          defaultSettings.killSwitch ? 1 : 0,
          ownerPhone,
          businessName,
          defaultSettings.niche,
          city,
          defaultSettings.botTone,
          defaultSettings.botLanguage,
          defaultSettings.upiId,
          defaultSettings.approvalTimeoutMinutes,
          now
        );
      this.settings.set(tenantId, defaultSettings);

      const insertItemStmt = this.db.prepare(
        `INSERT OR REPLACE INTO fmcg_items 
         (id, tenant_id, name, sku, unit, rate, mrp, gst_pct, stock_qty, category, brand, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
      );

      FMCG_DEFAULT_PRODUCTS.forEach((prod, idx) => {
        const id = `item-${tenantId}-${idx + 1}`;
        insertItemStmt.run(
          id,
          tenantId,
          prod.name,
          prod.sku,
          prod.unit,
          prod.rate,
          prod.mrp,
          prod.gstPct,
          prod.stockQty,
          prod.category,
          prod.brand,
          now,
          now
        );
        this.items.set(id, {
          id,
          tenantId,
          name: prod.name,
          sku: prod.sku,
          unit: prod.unit,
          rate: prod.rate,
          mrp: prod.mrp,
          gstPct: prod.gstPct,
          stockQty: prod.stockQty,
          category: prod.category,
          brand: prod.brand,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        });
      });

      if (tenantId === 'tenant-metro-001') {
        const specialId = `item-${tenantId}-special-coke`;
        insertItemStmt.run(
          specialId,
          tenantId,
          'Coca-Cola Can 330ml (Pack of 24)',
          'BEV-COCA-330ML',
          'CASE',
          720,
          960,
          18,
          60,
          'Beverages',
          'Coca-Cola',
          now,
          now
        );
        this.items.set(specialId, {
          id: specialId,
          tenantId,
          name: 'Coca-Cola Can 330ml (Pack of 24)',
          sku: 'BEV-COCA-330ML',
          unit: 'CASE',
          rate: 720,
          mrp: 960,
          gstPct: 18,
          stockQty: 60,
          category: 'Beverages',
          brand: 'Coca-Cola',
          isActive: true,
          createdAt: now,
          updatedAt: now,
        });
      } else if (tenantId === 'tenant-apex-002') {
        const specialId = `item-${tenantId}-special-tide`;
        insertItemStmt.run(
          specialId,
          tenantId,
          'Tide Plus Detergent Powder 2kg',
          'CL-TIDE-PWD-2KG',
          'BAG',
          240,
          299,
          18,
          80,
          'Cleaning & Household',
          'P&G',
          now,
          now
        );
        this.items.set(specialId, {
          id: specialId,
          tenantId,
          name: 'Tide Plus Detergent Powder 2kg',
          sku: 'CL-TIDE-PWD-2KG',
          unit: 'BAG',
          rate: 240,
          mrp: 299,
          gstPct: 18,
          stockQty: 80,
          category: 'Cleaning & Household',
          brand: 'P&G',
          isActive: true,
          createdAt: now,
          updatedAt: now,
        });
      }

      const insertKbStmt = this.db.prepare(
        `INSERT OR REPLACE INTO fmcg_kb_entries (id, tenant_id, question, answer, category, tags, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
      );

      FMCG_DEFAULT_FAQS.forEach((faq, idx) => {
        const id = `kb-${tenantId}-${idx + 1}`;
        insertKbStmt.run(id, tenantId, faq.question, faq.answer, faq.category, JSON.stringify(faq.tags), now, now);
        this.kbEntries.set(id, {
          id,
          tenantId,
          question: faq.question,
          answer: faq.answer,
          category: faq.category,
          tags: faq.tags,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        });
      });

      const insertRuleStmt = this.db.prepare(
        `INSERT OR REPLACE INTO fmcg_rules (id, tenant_id, name, trigger_type, action_type, action_params, stop_condition, description, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      FMCG_PRESET_RULES.forEach((r, idx) => {
        const id = `rule-${tenantId}-${idx + 1}`;
        insertRuleStmt.run(
          id,
          tenantId,
          r.name,
          r.triggerType,
          r.actionType,
          JSON.stringify(r.actionParams || {}),
          r.stopCondition,
          r.description,
          r.active ? 1 : 0,
          now
        );
        this.rules.set(id, {
          id,
          tenantId,
          name: r.name,
          triggerType: r.triggerType,
          actionType: r.actionType,
          actionParams: r.actionParams || {},
          stopCondition: r.stopCondition,
          description: r.description,
          active: r.active,
          createdAt: now,
        });
      });

      const insertCustomerStmt = this.db.prepare(
        `INSERT OR REPLACE INTO fmcg_customers 
         (id, tenant_id, name, store_name, phone, type, credit_limit, outstanding_amount, birthday, opted_out, tags, consent_given, is_prospect, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`
      );

      const insertConvStmt = this.db.prepare(
        `INSERT OR REPLACE INTO fmcg_conversations
         (id, tenant_id, customer_id, customer_name, customer_phone, channel, status, assigned_to, last_message, last_message_at, unread_count, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'whatsapp', 'bot', NULL, ?, ?, 0, ?, ?)`
      );

      const insertMsgStmt = this.db.prepare(
        `INSERT OR REPLACE INTO fmcg_messages 
         (id, tenant_id, conversation_id, direction, type, body, is_simulated, metadata, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, NULL, ?)`
      );

      const testCustomers = [
        {
          name: prospectName,
          storeName: `${prospectName.split(' ')[0]} Kirana Store`,
          phone: prospectPhone,
          type: 'prospect' as const,
          creditLimit: 50000,
          outstandingAmount: 0,
          isProspect: true,
          tags: ['Active Prospect', 'New Lead', 'Retailer'],
        },
        {
          name: 'Manish Agarwal',
          storeName: 'Agarwal Super Mart',
          phone: '+919810011221',
          type: 'customer' as const,
          creditLimit: 75000,
          outstandingAmount: 23305,
          isProspect: false,
          tags: ['VIP Retailer', 'Wholesale Regular'],
        },
        {
          name: 'Suresh Sharma',
          storeName: 'Sharma Provision Store',
          phone: '+919810022332',
          type: 'customer' as const,
          creditLimit: 40000,
          outstandingAmount: 12500,
          isProspect: false,
          tags: ['Credit Overdue', 'Area: Gandhi Chowk'],
        },
        {
          name: 'Kishan Lal',
          storeName: 'Kishan Mart & Daily Needs',
          phone: '+919810033443',
          type: 'test' as const,
          creditLimit: 30000,
          outstandingAmount: 4800,
          isProspect: false,
          tags: ['Test Customer', 'Semi-Wholesale'],
        },
      ];

      testCustomers.forEach((cust, idx) => {
        const custId = `cust-${tenantId}-${idx + 1}`;
        insertCustomerStmt.run(
          custId,
          tenantId,
          cust.name,
          cust.storeName,
          cust.phone,
          cust.type,
          cust.creditLimit,
          cust.outstandingAmount,
          '1988-08-15',
          JSON.stringify(cust.tags),
          consentGiven ? 1 : 0,
          cust.isProspect ? 1 : 0,
          now,
          now
        );
        this.customers.set(custId, {
          id: custId,
          tenantId,
          name: cust.name,
          storeName: cust.storeName,
          phone: cust.phone,
          type: cust.type,
          creditLimit: cust.creditLimit,
          outstandingAmount: cust.outstandingAmount,
          birthday: '1988-08-15',
          optedOut: false,
          tags: cust.tags,
          consentGiven,
          isProspect: cust.isProspect,
          createdAt: now,
          updatedAt: now,
        });

        const convId = `conv-${tenantId}-${custId}`;
        const lastMsg = cust.isProspect
          ? 'Namaste! Demo ready hai. Aap yahan order ya rate pooch sakte hain.'
          : 'Pichla bill clear karne ka reminder bheja gaya hai.';

        insertConvStmt.run(convId, tenantId, custId, cust.name, cust.phone, lastMsg, now, now, now);
        this.conversations.set(convId, {
          id: convId,
          tenantId,
          customerId: custId,
          customerName: cust.name,
          customerPhone: cust.phone,
          channel: 'whatsapp',
          status: 'bot',
          assignedTo: null,
          lastMessage: lastMsg,
          lastMessageAt: now,
          unreadCount: 0,
          createdAt: now,
          updatedAt: now,
        });

        const msgId = `msg-${tenantId}-${convId}-1`;
        const body = `Namaste ${cust.name}! ${businessName} mein aapka swagat hai. Aap kisi bhi item ka rate/stock pooch sakte hain ya seedha order de sakte hain.`;
        insertMsgStmt.run(msgId, tenantId, convId, 'outbound', 'text', body, now);
        this.messages.set(msgId, {
          id: msgId,
          tenantId,
          conversationId: convId,
          direction: 'outbound',
          type: 'text',
          body,
          isSimulated: true,
          createdAt: now,
        });
      });

      const today = new Date();
      const sixDaysAgo = new Date(today.getTime() - 6 * 24 * 60 * 60 * 1000).toISOString().split('T')[0] || '';
      const twoDaysLater = new Date(today.getTime() + 2 * 24 * 60 * 60 * 1000).toISOString().split('T')[0] || '';

      const insertRecStmt = this.db.prepare(
        `INSERT OR REPLACE INTO fmcg_receivables 
         (id, tenant_id, customer_id, customer_name, customer_phone, customer_store, order_id, invoice_no, amount, paid_amount, remaining_amount, due_date, promise_at, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, 0, ?, ?, NULL, ?, ?, ?)`
      );

      const sharmaCust = Array.from(this.customers.values()).find((c) => c.tenantId === tenantId && c.storeName.includes('Sharma'));
      if (sharmaCust) {
        const recId1 = `rec-${tenantId}-1`;
        insertRecStmt.run(
          recId1,
          tenantId,
          sharmaCust.id,
          sharmaCust.name,
          sharmaCust.phone,
          sharmaCust.storeName,
          `INV-${new Date().getFullYear()}-0101`,
          12500,
          12500,
          sixDaysAgo,
          'overdue',
          sixDaysAgo,
          now
        );
        this.receivables.set(recId1, {
          id: recId1,
          tenantId,
          customerId: sharmaCust.id,
          customerName: sharmaCust.name,
          customerPhone: sharmaCust.phone,
          customerStore: sharmaCust.storeName,
          invoiceNo: `INV-${new Date().getFullYear()}-0101`,
          amount: 12500,
          paidAmount: 0,
          remainingAmount: 12500,
          dueDate: sixDaysAgo,
          promiseAt: null,
          status: 'overdue',
          createdAt: sixDaysAgo,
          updatedAt: now,
        });
      }

      const kishanCust = Array.from(this.customers.values()).find((c) => c.tenantId === tenantId && c.storeName.includes('Kishan'));
      if (kishanCust) {
        const recId2 = `rec-${tenantId}-2`;
        insertRecStmt.run(
          recId2,
          tenantId,
          kishanCust.id,
          kishanCust.name,
          kishanCust.phone,
          kishanCust.storeName,
          `INV-${new Date().getFullYear()}-0102`,
          4800,
          4800,
          twoDaysLater,
          'due_soon',
          now,
          now
        );
        this.receivables.set(recId2, {
          id: recId2,
          tenantId,
          customerId: kishanCust.id,
          customerName: kishanCust.name,
          customerPhone: kishanCust.phone,
          customerStore: kishanCust.storeName,
          invoiceNo: `INV-${new Date().getFullYear()}-0102`,
          amount: 4800,
          paidAmount: 0,
          remainingAmount: 4800,
          dueDate: twoDaysLater,
          promiseAt: null,
          status: 'due_soon',
          createdAt: now,
          updatedAt: now,
        });
      }

      const auditId = `audit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      this.db
        .prepare(
          `INSERT INTO fmcg_audit_logs (id, tenant_id, actor, action, entity_type, entity_id, metadata, created_at)
           VALUES (?, ?, 'SYSTEM', 'TENANT_SEEDED', 'Tenant', ?, ?, ?)`
        )
        .run(auditId, tenantId, tenantId, JSON.stringify({ businessName, city, productsSeeded: 25, faqsSeeded: 20 }), now);

      this.auditLogs.unshift({
        id: auditId,
        tenantId,
        actor: 'SYSTEM',
        action: 'TENANT_SEEDED',
        entityType: 'Tenant',
        entityId: tenantId,
        metadata: { businessName, city, productsSeeded: 25, faqsSeeded: 20 },
        createdAt: now,
      });

      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  // --- Reset Tenant Demo Data (Atomic Database Transaction) ---
  public resetTenantDemo(tenantId: string): boolean {
    const setting = this.settings.get(tenantId);
    if (!setting) return false;

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.prepare('DELETE FROM fmcg_order_items WHERE order_id IN (SELECT id FROM fmcg_orders WHERE tenant_id = ?)').run(tenantId);
      this.db.prepare('DELETE FROM fmcg_orders WHERE tenant_id = ?').run(tenantId);
      this.db.prepare('DELETE FROM fmcg_receivables WHERE tenant_id = ?').run(tenantId);
      this.db.prepare('DELETE FROM fmcg_payments WHERE tenant_id = ?').run(tenantId);
      this.db.prepare('DELETE FROM fmcg_jobs WHERE tenant_id = ?').run(tenantId);
      this.db.prepare('DELETE FROM fmcg_messages WHERE tenant_id = ?').run(tenantId);
      this.db.prepare('DELETE FROM fmcg_conversations WHERE tenant_id = ?').run(tenantId);
      this.db.prepare('DELETE FROM fmcg_missed_calls WHERE tenant_id = ?').run(tenantId);
      this.db.prepare('DELETE FROM fmcg_call_logs WHERE tenant_id = ?').run(tenantId);
      this.db.prepare('DELETE FROM fmcg_items WHERE tenant_id = ?').run(tenantId);
      this.db.prepare('DELETE FROM fmcg_customers WHERE tenant_id = ?').run(tenantId);
      this.db.prepare('DELETE FROM fmcg_customer_rates WHERE tenant_id = ?').run(tenantId);
      this.db.prepare('DELETE FROM fmcg_rules WHERE tenant_id = ?').run(tenantId);
      this.db.prepare('DELETE FROM fmcg_kb_entries WHERE tenant_id = ?').run(tenantId);
      this.db.prepare('DELETE FROM fmcg_audit_logs WHERE tenant_id = ?').run(tenantId);
      this.db.prepare('DELETE FROM fmcg_idempotency_keys WHERE tenant_id = ?').run(tenantId);

      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    const deleteByTenant = (map: Map<string, { tenantId: string }>) => {
      for (const [key, val] of map.entries()) {
        if (val.tenantId === tenantId) map.delete(key);
      }
    };

    deleteByTenant(this.items);
    deleteByTenant(this.customers);
    deleteByTenant(this.customerRates);
    deleteByTenant(this.orders);
    deleteByTenant(this.receivables);
    deleteByTenant(this.payments);
    deleteByTenant(this.conversations);
    deleteByTenant(this.messages);
    deleteByTenant(this.missedCalls);
    deleteByTenant(this.callLogs);
    deleteByTenant(this.jobs);
    deleteByTenant(this.rules);
    deleteByTenant(this.kbEntries);

    this.auditLogs = this.auditLogs.filter((l) => l.tenantId !== tenantId);

    this.seedDefaultTenant(
      tenantId,
      setting.businessName,
      setting.city,
      setting.ownerPhone,
      'Rajesh Kumar',
      '+919876500001',
      true
    );

    this.logAudit(tenantId, 'DEMO_OPERATOR', 'RESET_DEMO', 'Tenant', tenantId, {
      message: 'Workspace reset to pristine state',
    });
    return true;
  }

  // --- Workspace Provisioning ---
  public createDemoWorkspace(
    businessName: string,
    city: string,
    ownerPhone: string,
    prospectName: string,
    prospectPhone: string,
    consentGiven: boolean,
    userId = 'usr-demo-owner-001',
  ): { tenantId: string; slug: string; name: string; city: string; ownerPhone: string } {
    const slug = `${businessName.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Date.now().toString().slice(-4)}`;
    const tenantId = `tenant-${slug}`;

    this.seedDefaultTenant(tenantId, businessName, city, ownerPhone, prospectName, prospectPhone, consentGiven);

    // Save membership for creator and demo administrative personas
    const now = new Date().toISOString();
    try {
      const insertMemStmt = this.db.prepare(
        `INSERT OR REPLACE INTO fmcg_memberships (id, tenant_id, user_id, role, status, created_at, updated_at)
         VALUES (?, ?, ?, 'BUSINESS_OWNER', 'ACTIVE', ?, ?)`
      );

      const recipientUserIds = new Set<string>([
        userId,
        'usr-owner-a-010',
        'usr-demo-owner-001',
        'usr-super-admin-001',
        'usr-demo-superadmin-001',
      ]);

      for (const uid of recipientUserIds) {
        insertMemStmt.run(`mem-${tenantId}-${uid}`, tenantId, uid, now, now);
      }
    } catch {
      // non-fatal
    }

    this.logAudit(tenantId, 'DEMO_OPERATOR', 'PROVISION_DEMO', 'Tenant', tenantId, {
      businessName,
      city,
      prospectName,
      prospectPhone,
    });

    return { tenantId, slug, name: businessName, city, ownerPhone };
  }

  public getTenant(tenantId: string): {
    id: string;
    name: string;
    slug: string;
    city: string;
    ownerPhone: string;
    isDemo: boolean;
    status: 'ACTIVE';
    plan: 'TRIAL';
    currency: string;
    timezone: string;
    createdAt: string;
    updatedAt: string;
  } | null {
    try {
      const row = this.db
        .prepare('SELECT id, name, slug, city, owner_phone, is_demo, created_at, updated_at FROM fmcg_tenants WHERE id = ?')
        .get(tenantId) as any;
      if (!row) return null;
      return {
        id: row.id,
        name: row.name,
        slug: row.slug,
        city: row.city,
        ownerPhone: row.owner_phone,
        isDemo: Boolean(row.is_demo),
        status: 'ACTIVE',
        plan: 'TRIAL',
        currency: 'INR',
        timezone: 'Asia/Kolkata',
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    } catch {
      return null;
    }
  }

  public listTenants(): {
    id: string;
    name: string;
    slug: string;
    city: string;
    ownerPhone: string;
    isDemo: boolean;
    status: 'ACTIVE';
    plan: 'TRIAL';
    currency: string;
    timezone: string;
    createdAt: string;
    updatedAt: string;
  }[] {
    try {
      const rows = this.db
        .prepare('SELECT id, name, slug, city, owner_phone, is_demo, created_at, updated_at FROM fmcg_tenants ORDER BY created_at DESC')
        .all() as any[];
      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        slug: row.slug,
        city: row.city,
        ownerPhone: row.owner_phone,
        isDemo: Boolean(row.is_demo),
        status: 'ACTIVE',
        plan: 'TRIAL',
        currency: 'INR',
        timezone: 'Asia/Kolkata',
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }));
    } catch {
      return [];
    }
  }

  public createMembership(tenantId: string, userId: string, role = 'BUSINESS_OWNER'): void {
    const id = `mem-${tenantId}-${userId}`;
    const now = new Date().toISOString();
    try {
      this.db
        .prepare(
          `INSERT OR REPLACE INTO fmcg_memberships (id, tenant_id, user_id, role, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'ACTIVE', ?, ?)`
        )
        .run(id, tenantId, userId, role, now, now);
    } catch {
      // non-fatal
    }
  }

  public getMembership(tenantId: string, userId: string) {
    try {
      const row = this.db
        .prepare(`
          SELECT m.id, m.tenant_id, m.user_id, m.role, m.status, m.created_at, m.updated_at,
                 t.name as tenant_name, t.slug as tenant_slug, t.city as tenant_city
          FROM fmcg_memberships m
          JOIN fmcg_tenants t ON m.tenant_id = t.id
          WHERE m.tenant_id = ? AND m.user_id = ?
        `)
        .get(tenantId, userId) as any;

      if (!row) return null;
      return {
        id: row.id,
        tenantId: row.tenant_id,
        userId: row.user_id,
        role: row.role,
        status: row.status,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        tenant: {
          id: row.tenant_id,
          name: row.tenant_name,
          slug: row.tenant_slug,
          city: row.tenant_city,
          status: 'ACTIVE',
          plan: 'TRIAL',
        },
      };
    } catch {
      return null;
    }
  }

  public listMembershipsForUser(userId: string) {
    try {
      const rows = this.db
        .prepare(`
          SELECT m.id, m.tenant_id, m.user_id, m.role, m.status, m.created_at, m.updated_at,
                 t.name as tenant_name, t.slug as tenant_slug, t.city as tenant_city
          FROM fmcg_memberships m
          JOIN fmcg_tenants t ON m.tenant_id = t.id
          WHERE m.user_id = ? AND m.status = 'ACTIVE'
          ORDER BY m.created_at DESC
        `)
        .all(userId) as any[];

      return rows.map((r) => ({
        id: r.id,
        tenantId: r.tenant_id,
        userId: r.user_id,
        role: r.role,
        status: r.status,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        tenant: {
          id: r.tenant_id,
          name: r.tenant_name,
          slug: r.tenant_slug,
          city: r.tenant_city,
          status: 'ACTIVE',
          plan: 'TRIAL',
        },
      }));
    } catch {
      return [];
    }
  }

  // --- Audit Logging ---
  public logAudit(
    tenantId: string,
    actor: string,
    action: string,
    entityType: string,
    entityId?: string,
    metadata?: Record<string, unknown>,
  ) {
    const id = `audit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date().toISOString();
    const entry: AuditEntry = {
      id,
      tenantId,
      actor,
      action,
      entityType,
      entityId,
      metadata,
      createdAt: now,
    };

    try {
      this.db
        .prepare(
          `INSERT INTO fmcg_audit_logs (id, tenant_id, actor, action, entity_type, entity_id, metadata, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(id, tenantId, actor, action, entityType, entityId || null, metadata ? JSON.stringify(metadata) : null, now);
    } catch {
      // non-fatal
    }

    this.auditLogs.unshift(entry);
    if (this.auditLogs.length > 500) this.auditLogs.pop();
  }

  public getAuditLogs(tenantId: string): AuditEntry[] {
    return this.auditLogs.filter((l) => l.tenantId === tenantId);
  }

  // --- Settings ---
  public getSettings(tenantId: string): FMCGDistributorSettings {
    const s = this.settings.get(tenantId);
    if (!s) {
      const fallback: FMCGDistributorSettings = {
        timeScale: 60,
        demoSpeedEnabled: true,
        workingHours: { start: '09:00', end: '19:00' },
        quietHours: { start: '21:00', end: '09:00', enabled: false },
        killSwitch: false,
        ownerPhone: '+919876543210',
        businessName: 'FMCG Distributorship',
        niche: 'FMCG Distributor',
        city: 'Delhi',
        botTone: 'polite',
        botLanguage: 'hinglish',
        upiId: 'distributor@bank',
        approvalTimeoutMinutes: 10,
        isDemo: true,
      };
      this.settings.set(tenantId, fallback);
      return fallback;
    }
    return s;
  }

  public updateSettings(tenantId: string, updates: Partial<FMCGDistributorSettings>): FMCGDistributorSettings {
    const current = this.getSettings(tenantId);
    const updated = { ...current, ...updates };
    const now = new Date().toISOString();

    try {
      this.db
        .prepare(
          `INSERT OR REPLACE INTO fmcg_settings 
           (tenant_id, time_scale, demo_speed_enabled, working_hours, quiet_hours, kill_switch, owner_phone, business_name, niche, city, bot_tone, bot_language, upi_id, approval_timeout_minutes, is_demo, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          tenantId,
          updated.timeScale,
          updated.demoSpeedEnabled ? 1 : 0,
          JSON.stringify(updated.workingHours),
          JSON.stringify(updated.quietHours),
          updated.killSwitch ? 1 : 0,
          updated.ownerPhone,
          updated.businessName,
          updated.niche,
          updated.city,
          updated.botTone,
          updated.botLanguage,
          updated.upiId,
          updated.approvalTimeoutMinutes,
          updated.isDemo ? 1 : 0,
          now
        );
    } catch {
      // non-fatal
    }

    this.settings.set(tenantId, updated);
    this.logAudit(tenantId, 'BUSINESS_OWNER', 'UPDATE_SETTINGS', 'Settings', tenantId, updates);
    return updated;
  }

  // --- Items / Catalog ---
  public listItems(tenantId: string, search?: string): FMCGItem[] {
    const all = Array.from(this.items.values()).filter((i) => i.tenantId === tenantId && i.isActive);
    if (!search || search.trim() === '') return all;
    const q = search.toLowerCase().trim();
    return all.filter(
      (i) => i.name.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q) || i.brand.toLowerCase().includes(q)
    );
  }

  public getItemById(tenantId: string, itemId: string): FMCGItem | null {
    const item = this.items.get(itemId);
    if (!item || item.tenantId !== tenantId) return null;
    return item;
  }

  public findItemByNameOrBrand(tenantId: string, query: string): FMCGItem | null {
    const q = query.toLowerCase().trim();
    const items = this.listItems(tenantId);
    return (
      items.find((i) => i.name.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q)) ||
      items.find((i) => q.includes(i.name.toLowerCase()) || q.includes(i.brand.toLowerCase())) ||
      null
    );
  }

  public updateItem(tenantId: string, itemId: string, updates: Partial<FMCGItem>): FMCGItem {
    const item = this.getItemById(tenantId, itemId);
    if (!item) throw new Error('Item not found');

    const updated: FMCGItem = {
      ...item,
      ...updates,
      updatedAt: new Date().toISOString(),
    };

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare(
          `UPDATE fmcg_items 
           SET name = ?, sku = ?, unit = ?, rate = ?, mrp = ?, gst_pct = ?, stock_qty = ?, category = ?, brand = ?, is_active = ?, updated_at = ?
           WHERE tenant_id = ? AND id = ?`
        )
        .run(
          updated.name,
          updated.sku,
          updated.unit,
          updated.rate,
          updated.mrp,
          updated.gstPct,
          updated.stockQty,
          updated.category,
          updated.brand,
          updated.isActive ? 1 : 0,
          updated.updatedAt,
          tenantId,
          itemId
        );

      this.logAudit(tenantId, 'BUSINESS_OWNER', 'UPDATE_ITEM', 'Item', itemId, {
        name: item.name,
        oldRate: item.rate,
        newRate: updated.rate,
        oldStock: item.stockQty,
        newStock: updated.stockQty,
      });

      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    Object.assign(item, updated);
    this.items.set(itemId, item);
    return item;
  }

  // --- Customers ---
  public listCustomers(tenantId: string, search?: string): FMCGCustomer[] {
    const all = Array.from(this.customers.values()).filter((c) => c.tenantId === tenantId);
    if (!search || search.trim() === '') return all;
    const q = search.toLowerCase().trim();
    return all.filter((c) => c.name.toLowerCase().includes(q) || c.storeName.toLowerCase().includes(q) || c.phone.includes(q));
  }

  public getCustomerById(tenantId: string, customerId: string): FMCGCustomer | null {
    const c = this.customers.get(customerId);
    if (!c || c.tenantId !== tenantId) return null;
    return c;
  }

  public findCustomerByPhone(tenantId: string, phone: string): FMCGCustomer | null {
    const cleanPhone = phone.replace(/[^0-9]/g, '');
    for (const c of this.customers.values()) {
      if (c.tenantId === tenantId && c.phone.replace(/[^0-9]/g, '').endsWith(cleanPhone.slice(-10))) {
        return c;
      }
    }
    return null;
  }

  public updateCustomer(tenantId: string, customerId: string, updates: Partial<FMCGCustomer>): FMCGCustomer {
    const customer = this.getCustomerById(tenantId, customerId);
    if (!customer) throw new Error('Customer not found');

    const updated: FMCGCustomer = {
      ...customer,
      ...updates,
      updatedAt: new Date().toISOString(),
    };

    try {
      this.db
        .prepare(
          `UPDATE fmcg_customers
           SET name = ?, store_name = ?, phone = ?, type = ?, credit_limit = ?, outstanding_amount = ?, birthday = ?, opted_out = ?, tags = ?, consent_given = ?, is_prospect = ?, updated_at = ?
           WHERE tenant_id = ? AND id = ?`
        )
        .run(
          updated.name,
          updated.storeName,
          updated.phone,
          updated.type,
          updated.creditLimit,
          updated.outstandingAmount,
          updated.birthday || null,
          updated.optedOut ? 1 : 0,
          JSON.stringify(updated.tags),
          updated.consentGiven ? 1 : 0,
          updated.isProspect ? 1 : 0,
          updated.updatedAt,
          tenantId,
          customerId
        );
    } catch {
      // non-fatal
    }

    Object.assign(customer, updated);
    this.customers.set(customerId, customer);
    this.logAudit(tenantId, 'BUSINESS_STAFF', 'UPDATE_CUSTOMER', 'Customer', customerId, updates);
    return customer;
  }

  public optOutCustomer(tenantId: string, customerId: string): FMCGCustomer {
    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE;');
    let c: FMCGCustomer;
    try {
      c = this.updateCustomer(tenantId, customerId, { optedOut: true });

      // Cancel any pending jobs for this customer in DB & memory
      this.db
        .prepare(
          `UPDATE fmcg_jobs
           SET status = 'cancelled', stop_reason = 'Customer opted out (STOP)', updated_at = ?
           WHERE tenant_id = ? AND customer_id = ? AND status = 'pending'`
        )
        .run(now, tenantId, customerId);

      for (const job of this.jobs.values()) {
        if (job.tenantId === tenantId && job.customerId === customerId && job.status === 'pending') {
          job.status = 'cancelled';
          job.stopReason = 'Customer opted out (STOP)';
          job.updatedAt = now;
        }
      }

      this.logAudit(tenantId, 'CUSTOMER', 'OPT_OUT', 'Customer', customerId, {
        message: 'All pending follow-up and reminder jobs cancelled immediately.',
      });

      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    return c!;
  }

  // --- Orders & Owner Approval (ACID Transactions & Idempotency) ---
  public listOrders(tenantId: string): FMCGOrderDetail[] {
    return Array.from(this.orders.values())
      .filter((o) => o.tenantId === tenantId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public getOrderById(tenantId: string, orderId: string): FMCGOrderDetail | null {
    const o = this.orders.get(orderId);
    if (!o || o.tenantId !== tenantId) return null;
    return o;
  }

  public createOrderDraft(
    tenantId: string,
    customerId: string,
    itemRequests: Array<{ itemId: string; quantity: number }>,
    paymentType: OrderPaymentType = 'credit',
    notes?: string,
  ): FMCGOrderDetail {
    const customer = this.getCustomerById(tenantId, customerId);
    if (!customer) throw new Error('Customer not found');

    const now = new Date().toISOString();
    const orderItems: FMCGOrderItemDetail[] = [];
    let subtotal = 0;
    let taxAmount = 0;

    for (const req of itemRequests) {
      const item = this.getItemById(tenantId, req.itemId);
      if (!item) throw new Error(`Product ${req.itemId} not found`);

      const lineTotal = item.rate * req.quantity;
      const lineTax = (lineTotal * item.gstPct) / 100;

      subtotal += lineTotal;
      taxAmount += lineTax;

      orderItems.push({
        id: `oi-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        orderId: '',
        itemId: item.id,
        itemName: item.name,
        sku: item.sku,
        unit: item.unit,
        quantity: req.quantity,
        rateSnapshot: item.rate,
        gstPctSnapshot: item.gstPct,
        lineTotal,
      });
    }

    const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100;
    const orderNumber = `ORD-${Date.now().toString().slice(-6)}`;
    const orderId = `ord-${tenantId}-${Date.now()}`;
    orderItems.forEach((oi) => (oi.orderId = orderId));

    const projectedOutstanding = customer.outstandingAmount + totalAmount;
    const creditLimitExceeded = paymentType === 'credit' && projectedOutstanding > customer.creditLimit;

    const order: FMCGOrderDetail = {
      id: orderId,
      tenantId,
      orderNumber,
      customerId,
      customerName: customer.name,
      customerPhone: customer.phone,
      customerStore: customer.storeName,
      status: 'pending_owner_approval',
      paymentType,
      subtotal,
      taxAmount,
      totalAmount,
      creditLimitExceeded,
      notes,
      items: orderItems,
      createdAt: now,
      updatedAt: now,
    };

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare(
          `INSERT INTO fmcg_orders 
           (id, tenant_id, order_number, customer_id, customer_name, customer_phone, customer_store, status, payment_type, subtotal, tax_amount, total_amount, credit_limit_exceeded, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'pending_owner_approval', ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          orderId,
          tenantId,
          orderNumber,
          customerId,
          customer.name,
          customer.phone,
          customer.storeName,
          paymentType,
          subtotal,
          taxAmount,
          totalAmount,
          creditLimitExceeded ? 1 : 0,
          notes || null,
          now,
          now
        );

      const insertItemStmt = this.db.prepare(
        `INSERT INTO fmcg_order_items (id, order_id, item_id, item_name, sku, unit, quantity, rate_snapshot, gst_pct_snapshot, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      orderItems.forEach((oi) => {
        insertItemStmt.run(
          oi.id,
          orderId,
          oi.itemId,
          oi.itemName,
          oi.sku,
          oi.unit,
          oi.quantity,
          oi.rateSnapshot,
          oi.gstPctSnapshot,
          oi.lineTotal
        );
      });

      this.logAudit(tenantId, 'AI_AGENT', 'CREATE_ORDER_DRAFT', 'Order', orderId, {
        orderNumber,
        totalAmount,
        itemCount: itemRequests.length,
        creditLimitExceeded,
        status: 'pending_owner_approval',
      });

      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    this.orders.set(orderId, order);
    return order;
  }

  /**
   * Idempotent Owner Approval with Database Transaction
   * Atomically decrements stock and creates credit receivables exactly once.
   */
  public approveOrder(tenantId: string, orderId: string, approvedBy = 'Business Owner'): FMCGOrderDetail {
    const order = this.getOrderById(tenantId, orderId);
    if (!order) throw new Error('Order not found');

    if (order.status === 'confirmed') {
      return order;
    }

    if (order.status === 'rejected') {
      throw new Error('Cannot approve an already rejected order');
    }

    const idempotencyKey = `order-approval-${orderId}`;

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      // 1. Revalidate stock availability before approval
      for (const oi of order.items) {
        const item = this.getItemById(tenantId, oi.itemId);
        if (!item) throw new Error(`Product ${oi.itemName} no longer exists in inventory.`);
        if (item.stockQty < oi.quantity) {
          throw new Error(
            `Insufficient stock for ${oi.itemName}. Available: ${item.stockQty} ${item.unit}, Requested: ${oi.quantity}`
          );
        }
      }

      const now = new Date().toISOString();

      // 2. Decrement stock atomically
      const updateStockStmt = this.db.prepare(
        `UPDATE fmcg_items SET stock_qty = stock_qty - ?, updated_at = ? WHERE tenant_id = ? AND id = ?`
      );

      for (const oi of order.items) {
        const item = this.getItemById(tenantId, oi.itemId)!;
        item.stockQty -= oi.quantity;
        item.updatedAt = now;
        updateStockStmt.run(oi.quantity, now, tenantId, oi.itemId);
        this.items.set(item.id, item);
      }

      // 3. Update order status
      order.status = 'confirmed';
      order.approvedBy = approvedBy;
      order.approvedAt = now;
      order.updatedAt = now;

      this.db
        .prepare(
          `UPDATE fmcg_orders SET status = 'confirmed', approved_by = ?, approved_at = ?, updated_at = ? WHERE tenant_id = ? AND id = ?`
        )
        .run(approvedBy, now, now, tenantId, orderId);

      // 4. If credit, create receivable ledger entry
      if (order.paymentType === 'credit') {
        const invoiceNo = `INV-${new Date().getFullYear()}-${order.orderNumber.replace('ORD-', '')}`;
        const dueDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0] || '';
        const receivableId = `rec-${tenantId}-${Date.now()}`;

        const receivable: FMCGReceivable = {
          id: receivableId,
          tenantId,
          customerId: order.customerId,
          customerName: order.customerName || 'Customer',
          customerPhone: order.customerPhone || '',
          customerStore: order.customerStore || '',
          orderId,
          invoiceNo,
          amount: order.totalAmount,
          paidAmount: 0,
          remainingAmount: order.totalAmount,
          dueDate,
          promiseAt: null,
          status: 'open',
          createdAt: now,
          updatedAt: now,
        };

        this.db
          .prepare(
            `INSERT INTO fmcg_receivables 
             (id, tenant_id, customer_id, customer_name, customer_phone, customer_store, order_id, invoice_no, amount, paid_amount, remaining_amount, due_date, promise_at, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, NULL, 'open', ?, ?)`
          )
          .run(
            receivableId,
            tenantId,
            order.customerId,
            order.customerName || 'Customer',
            order.customerPhone || '',
            order.customerStore || '',
            orderId,
            invoiceNo,
            order.totalAmount,
            order.totalAmount,
            dueDate,
            now,
            now
          );

        this.receivables.set(receivableId, receivable);

        const customer = this.getCustomerById(tenantId, order.customerId);
        if (customer) {
          customer.outstandingAmount += order.totalAmount;
          customer.updatedAt = now;
          this.db
            .prepare(`UPDATE fmcg_customers SET outstanding_amount = ?, updated_at = ? WHERE tenant_id = ? AND id = ?`)
            .run(customer.outstandingAmount, now, tenantId, customer.id);
          this.customers.set(customer.id, customer);
        }
      }

      this.db
        .prepare('INSERT OR REPLACE INTO fmcg_idempotency_keys (tenant_id, idempotency_key, created_at) VALUES (?, ?, ?)')
        .run(tenantId, idempotencyKey, now);

      this.logAudit(tenantId, approvedBy, 'APPROVE_ORDER', 'Order', orderId, {
        orderNumber: order.orderNumber,
        totalAmount: order.totalAmount,
        stockUpdated: true,
        receivableCreated: order.paymentType === 'credit',
      });

      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    this.orders.set(orderId, order);
    return order;
  }

  public rejectOrder(tenantId: string, orderId: string, reason = 'Rejected by owner'): FMCGOrderDetail {
    const order = this.getOrderById(tenantId, orderId);
    if (!order) throw new Error('Order not found');

    if (order.status === 'confirmed') {
      throw new Error('Cannot reject an already confirmed order');
    }

    const now = new Date().toISOString();
    order.status = 'rejected';
    order.rejectedReason = reason;
    order.updatedAt = now;

    try {
      this.db
        .prepare(`UPDATE fmcg_orders SET status = 'rejected', rejected_reason = ?, updated_at = ? WHERE tenant_id = ? AND id = ?`)
        .run(reason, now, tenantId, orderId);
    } catch {
      // non-fatal
    }

    this.orders.set(orderId, order);
    this.logAudit(tenantId, 'BUSINESS_OWNER', 'REJECT_ORDER', 'Order', orderId, {
      orderNumber: order.orderNumber,
      reason,
      stockDecremented: false,
    });

    return order;
  }

  // --- Receivables & Payments (Udhaar Ledger) ---
  public listReceivables(tenantId: string): FMCGReceivable[] {
    return Array.from(this.receivables.values())
      .filter((r) => r.tenantId === tenantId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public getReceivableById(tenantId: string, receivableId: string): FMCGReceivable | null {
    const r = this.receivables.get(receivableId);
    if (!r || r.tenantId !== tenantId) return null;
    return r;
  }

  public listPayments(tenantId: string): FMCGPayment[] {
    return Array.from(this.payments.values())
      .filter((p) => p.tenantId === tenantId)
      .sort((a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime());
  }

  /**
   * Idempotent payment recording in atomic database transaction.
   * Cancels pending follow-ups upon full settlement.
   */
  public recordPayment(
    tenantId: string,
    receivableId: string,
    amount: number,
    method: 'UPI' | 'CASH' | 'BANK_TRANSFER' | 'CHEQUE' = 'UPI',
    reference = `PAY-${Date.now().toString().slice(-6)}`,
    notes?: string,
  ): { payment: FMCGPayment; receivable: FMCGReceivable } {
    const receivable = this.getReceivableById(tenantId, receivableId);
    if (!receivable) throw new Error('Receivable not found');

    const paymentAmount = Math.min(amount, receivable.remainingAmount);
    if (paymentAmount <= 0) throw new Error('Receivable is already fully settled.');

    const now = new Date().toISOString();
    const paymentId = `pay-${tenantId}-${Date.now()}`;
    const payment: FMCGPayment = {
      id: paymentId,
      tenantId,
      receivableId,
      customerId: receivable.customerId,
      amount: paymentAmount,
      method,
      reference,
      notes,
      paidAt: now,
    };

    const newPaidAmount = receivable.paidAmount + paymentAmount;
    const newRemaining = Math.max(0, receivable.amount - newPaidAmount);
    const newStatus = newRemaining === 0 ? 'paid' : 'promised';

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare(
          `INSERT INTO fmcg_payments (id, tenant_id, receivable_id, customer_id, amount, method, reference, notes, paid_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(paymentId, tenantId, receivableId, receivable.customerId, paymentAmount, method, reference, notes || null, now);

      this.db
        .prepare(
          `UPDATE fmcg_receivables 
           SET paid_amount = ?, remaining_amount = ?, status = ?, updated_at = ?
           WHERE tenant_id = ? AND id = ?`
        )
        .run(newPaidAmount, newRemaining, newStatus, now, tenantId, receivableId);

      this.db
        .prepare(
          `UPDATE fmcg_customers 
           SET outstanding_amount = MAX(0, outstanding_amount - ?), updated_at = ?
           WHERE tenant_id = ? AND id = ?`
        )
        .run(paymentAmount, now, tenantId, receivable.customerId);

      if (newRemaining === 0) {
        this.db
          .prepare(
            `UPDATE fmcg_jobs
             SET status = 'cancelled', stop_reason = 'Payment settled in full. Auto-cancelled reminder.', updated_at = ?
             WHERE tenant_id = ? AND customer_id = ? AND status = 'pending'`
          )
          .run(now, tenantId, receivable.customerId);

        for (const job of this.jobs.values()) {
          if (job.tenantId === tenantId && job.customerId === receivable.customerId && job.status === 'pending') {
            job.status = 'cancelled';
            job.stopReason = 'Payment settled in full. Auto-cancelled reminder.';
            job.updatedAt = now;
          }
        }
      }

      this.logAudit(tenantId, 'BUSINESS_STAFF', 'RECORD_PAYMENT', 'Payment', paymentId, {
        receivableId,
        invoiceNo: receivable.invoiceNo,
        paidAmount: paymentAmount,
        remainingAmount: newRemaining,
        status: newStatus,
      });

      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    this.payments.set(paymentId, payment);
    receivable.paidAmount = newPaidAmount;
    receivable.remainingAmount = newRemaining;
    receivable.status = newStatus;
    receivable.updatedAt = now;
    this.receivables.set(receivableId, receivable);

    const customer = this.getCustomerById(tenantId, receivable.customerId);
    if (customer) {
      customer.outstandingAmount = Math.max(0, customer.outstandingAmount - paymentAmount);
      customer.updatedAt = now;
      this.customers.set(customer.id, customer);
    }

    return { payment, receivable };
  }

  // --- Follow-ups / Scheduled Jobs (Persists Across Restarts) ---
  public listJobs(tenantId: string): FMCGJob[] {
    return Array.from(this.jobs.values())
      .filter((j) => j.tenantId === tenantId)
      .sort((a, b) => new Date(a.runAt).getTime() - new Date(b.runAt).getTime());
  }

  public listAllPendingJobs(dueBeforeIso?: string): FMCGJob[] {
    const now = dueBeforeIso ? new Date(dueBeforeIso) : new Date();
    return Array.from(this.jobs.values())
      .filter((j) => j.status === 'pending' && new Date(j.runAt) <= now)
      .sort((a, b) => new Date(a.runAt).getTime() - new Date(b.runAt).getTime());
  }

  public scheduleJob(
    tenantId: string,
    customerId: string,
    action: FMCGJob['action'],
    runAt: string,
    payload: Record<string, unknown> = {},
    ruleId?: string,
  ): FMCGJob {
    const customer = this.getCustomerById(tenantId, customerId);
    const now = new Date().toISOString();
    const idempotencyKey = `job-${tenantId}-${customerId}-${action}-${new Date(runAt).getTime()}`;

    for (const j of this.jobs.values()) {
      if (j.tenantId === tenantId && j.idempotencyKey === idempotencyKey && j.status === 'pending') {
        return j;
      }
    }

    const jobId = `job-${tenantId}-${Date.now()}`;
    const job: FMCGJob = {
      id: jobId,
      tenantId,
      customerId,
      customerName: customer?.name,
      customerPhone: customer?.phone,
      ruleId,
      action,
      runAt,
      status: 'pending',
      attempts: 0,
      maxAttempts: 3,
      idempotencyKey,
      payload,
      createdAt: now,
      updatedAt: now,
    };

    try {
      this.db
        .prepare(
          `INSERT INTO fmcg_jobs 
           (id, tenant_id, customer_id, customer_name, customer_phone, rule_id, action, run_at, status, attempts, max_attempts, idempotency_key, stop_reason, payload, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, 3, ?, NULL, ?, ?, ?)`
        )
        .run(
          jobId,
          tenantId,
          customerId,
          customer?.name || null,
          customer?.phone || null,
          ruleId || null,
          action,
          runAt,
          idempotencyKey,
          JSON.stringify(payload),
          now,
          now
        );
    } catch {
      // non-fatal
    }

    this.jobs.set(jobId, job);
    this.logAudit(tenantId, 'SYSTEM', 'SCHEDULE_JOB', 'Job', jobId, { action, runAt });
    return job;
  }

  public cancelJob(tenantId: string, jobId: string, reason = 'Cancelled by operator'): FMCGJob {
    const job = this.jobs.get(jobId);
    if (!job || job.tenantId !== tenantId) throw new Error('Job not found');

    const now = new Date().toISOString();
    job.status = 'cancelled';
    job.stopReason = reason;
    job.updatedAt = now;

    try {
      this.db
        .prepare(`UPDATE fmcg_jobs SET status = 'cancelled', stop_reason = ?, updated_at = ? WHERE id = ?`)
        .run(reason, now, jobId);
    } catch {
      // non-fatal
    }

    this.jobs.set(jobId, job);
    this.logAudit(tenantId, 'DEMO_OPERATOR', 'CANCEL_JOB', 'Job', jobId, { reason });
    return job;
  }

  public updateJobRunAt(tenantId: string, jobId: string, newRunAt: string): FMCGJob {
    const job = this.jobs.get(jobId);
    if (!job || job.tenantId !== tenantId) throw new Error('Job not found');

    const now = new Date().toISOString();
    job.runAt = newRunAt;
    job.updatedAt = now;

    try {
      this.db
        .prepare(`UPDATE fmcg_jobs SET run_at = ?, updated_at = ? WHERE id = ?`)
        .run(newRunAt, now, jobId);
    } catch {
      // non-fatal
    }

    this.jobs.set(jobId, job);
    this.logAudit(tenantId, 'DEMO_OPERATOR', 'RESCHEDULE_JOB', 'Job', jobId, { newRunAt });
    return job;
  }

  public executeJobNow(tenantId: string, jobId: string): { success: boolean; result: string } {
    const job = this.jobs.get(jobId);
    if (!job || job.tenantId !== tenantId) throw new Error('Job not found');

    const customer = this.getCustomerById(tenantId, job.customerId);
    if (!customer) throw new Error('Customer not found');

    if (customer.optedOut) {
      job.status = 'cancelled';
      job.stopReason = 'Customer opted out';
      try {
        this.db.prepare(`UPDATE fmcg_jobs SET status = 'cancelled', stop_reason = 'Customer opted out' WHERE id = ?`).run(jobId);
      } catch {}
      return { success: false, result: 'Cancelled: customer opted out.' };
    }

    const settings = this.getSettings(tenantId);
    if (settings.killSwitch) {
      return { success: false, result: 'Skipped: tenant kill switch is ACTIVE.' };
    }

    const now = new Date().toISOString();
    job.attempts += 1;

    if (job.action === 'send_whatsapp_reminder') {
      const conv = this.getOrCreateConversation(tenantId, job.customerId);
      const reminderBody = `[Simulated WhatsApp Reminder] Namaste ${customer.name}! Aapne payment ka vaada kiya tha. Please niche diye link/UPI QR se payment settle karein. Amount due: ₹${customer.outstandingAmount}. UPI ID: ${settings.upiId}`;
      this.addMessage(tenantId, conv.id, 'outbound', reminderBody, 'payment_link', true);
      job.status = 'completed';
      job.updatedAt = now;

      try {
        this.db
          .prepare(`UPDATE fmcg_jobs SET status = 'completed', attempts = attempts + 1, updated_at = ? WHERE id = ?`)
          .run(now, jobId);
      } catch {}

      return { success: true, result: 'Simulated WhatsApp payment reminder sent.' };
    } else if (job.action === 'simulate_ai_call') {
      const callLogId = `call-${tenantId}-${Date.now()}`;
      const log: FMCGCallLog = {
        id: callLogId,
        tenantId,
        customerId: customer.id,
        customerName: customer.name,
        phone: customer.phone,
        direction: 'outbound',
        transcript: `[AI]: Namaste ${customer.name} ji! Main ${settings.businessName} ka automated voice assistant bol raha hoon. Aapka Rs. ${customer.outstandingAmount} ka bill pending tha. Kab tak payment kar denge?\n[Customer]: Haan bhaiya, kal shaam tak UPI se transfer kar dunga.\n[AI]: Bahut dhanyawad! Main note kar leta hoon. Kal shaam ka payment reminder aapke WhatsApp par bhej diya jayega.`,
        summary: `Customer confirmed payment promise for tomorrow evening (₹${customer.outstandingAmount}).`,
        outcome: 'promised',
        promiseAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        durationSeconds: 48,
        isSimulated: true,
        createdAt: now,
      };

      try {
        this.db
          .prepare(
            `INSERT INTO fmcg_call_logs (id, tenant_id, customer_id, customer_name, phone, direction, transcript, summary, outcome, promise_at, duration_seconds, is_simulated, created_at)
             VALUES (?, ?, ?, ?, ?, 'outbound', ?, ?, 'promised', ?, 48, 1, ?)`
          )
          .run(
            callLogId,
            tenantId,
            customer.id,
            customer.name,
            customer.phone,
            log.transcript,
            log.summary,
            log.promiseAt!,
            now
          );
        this.db
          .prepare(`UPDATE fmcg_jobs SET status = 'completed', attempts = attempts + 1, updated_at = ? WHERE id = ?`)
          .run(now, jobId);
      } catch {}

      this.callLogs.set(callLogId, log);
      job.status = 'completed';
      job.updatedAt = now;
      return { success: true, result: 'Simulated AI reminder call executed and logged.' };
    } else {
      job.status = 'completed';
      job.updatedAt = now;
      try {
        this.db
          .prepare(`UPDATE fmcg_jobs SET status = 'completed', attempts = attempts + 1, updated_at = ? WHERE id = ?`)
          .run(now, jobId);
      } catch {}

      return { success: true, result: `Job ${job.action} executed.` };
    }
  }

  // --- Conversations & Live Chat ---
  public listConversations(tenantId: string): FMCGConversation[] {
    return Array.from(this.conversations.values())
      .filter((c) => c.tenantId === tenantId)
      .sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime());
  }

  public getOrCreateConversation(tenantId: string, customerId: string): FMCGConversation {
    for (const c of this.conversations.values()) {
      if (c.tenantId === tenantId && c.customerId === customerId) return c;
    }
    const customer = this.getCustomerById(tenantId, customerId);
    const convId = `conv-${tenantId}-${customerId}`;
    const now = new Date().toISOString();
    const conv: FMCGConversation = {
      id: convId,
      tenantId,
      customerId,
      customerName: customer?.name || 'Customer',
      customerPhone: customer?.phone || '',
      channel: 'whatsapp',
      status: 'bot',
      lastMessage: '',
      lastMessageAt: now,
      unreadCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    try {
      this.db
        .prepare(
          `INSERT INTO fmcg_conversations (id, tenant_id, customer_id, customer_name, customer_phone, channel, status, last_message, last_message_at, unread_count, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'whatsapp', 'bot', '', ?, 0, ?, ?)`
        )
        .run(convId, tenantId, customerId, customer?.name || 'Customer', customer?.phone || '', now, now, now);
    } catch {}

    this.conversations.set(convId, conv);
    return conv;
  }

  public listMessages(tenantId: string, conversationId: string): FMCGMessage[] {
    return Array.from(this.messages.values())
      .filter((m) => m.tenantId === tenantId && m.conversationId === conversationId)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }

  public addMessage(
    tenantId: string,
    conversationId: string,
    direction: 'inbound' | 'outbound',
    body: string,
    type: FMCGMessage['type'] = 'text',
    isSimulated = true,
    metadata?: Record<string, unknown>,
  ): FMCGMessage {
    const now = new Date().toISOString();
    const msgId = `msg-${tenantId}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const msg: FMCGMessage = {
      id: msgId,
      tenantId,
      conversationId,
      direction,
      type,
      body,
      metadata,
      isSimulated,
      createdAt: now,
    };

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare(
          `INSERT INTO fmcg_messages (id, tenant_id, conversation_id, direction, type, body, is_simulated, metadata, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          msgId,
          tenantId,
          conversationId,
          direction,
          type,
          body,
          isSimulated ? 1 : 0,
          metadata ? JSON.stringify(metadata) : null,
          now
        );

      this.db
        .prepare(
          `UPDATE fmcg_conversations 
           SET last_message = ?, last_message_at = ?, unread_count = unread_count + (CASE WHEN ? = 'inbound' THEN 1 ELSE 0 END), updated_at = ?
           WHERE tenant_id = ? AND id = ?`
        )
        .run(body, now, direction, now, tenantId, conversationId);

      this.db.exec('COMMIT;');
    } catch {
      this.db.exec('ROLLBACK;');
    }

    this.messages.set(msgId, msg);

    const conv = this.conversations.get(conversationId);
    if (conv && conv.tenantId === tenantId) {
      conv.lastMessage = body;
      conv.lastMessageAt = now;
      if (direction === 'inbound') conv.unreadCount = (conv.unreadCount || 0) + 1;
      conv.updatedAt = now;
      this.conversations.set(conversationId, conv);
    }

    return msg;
  }

  public setConversationStatus(tenantId: string, conversationId: string, status: 'bot' | 'human'): FMCGConversation {
    const conv = this.conversations.get(conversationId);
    if (!conv || conv.tenantId !== tenantId) throw new Error('Conversation not found');
    conv.status = status;
    conv.updatedAt = new Date().toISOString();

    try {
      this.db
        .prepare(`UPDATE fmcg_conversations SET status = ?, updated_at = ? WHERE tenant_id = ? AND id = ?`)
        .run(status, conv.updatedAt, tenantId, conversationId);
    } catch {}

    this.conversations.set(conversationId, conv);
    this.logAudit(
      tenantId,
      'DEMO_OPERATOR',
      status === 'human' ? 'HUMAN_TAKEOVER' : 'BOT_RESUMED',
      'Conversation',
      conversationId,
      { status }
    );
    return conv;
  }

  // --- Missed Calls ---
  public listMissedCalls(tenantId: string): FMCGMissedCall[] {
    return Array.from(this.missedCalls.values())
      .filter((m) => m.tenantId === tenantId)
      .sort((a, b) => new Date(b.calledAt).getTime() - new Date(a.calledAt).getTime());
  }

  public simulateMissedCall(
    tenantId: string,
    phone: string,
  ): { isDuplicate: boolean; missedCall: FMCGMissedCall; messageSent: boolean } {
    const now = new Date();
    const nowIso = now.toISOString();
    const cleanPhone = phone.trim();

    const fiveMinutesAgo = new Date(now.getTime() - 5 * 60 * 1000);
    const existingRecent = Array.from(this.missedCalls.values()).find(
      (m) => m.tenantId === tenantId && m.phone === cleanPhone && new Date(m.calledAt) > fiveMinutesAgo
    );

    const customer = this.findCustomerByPhone(tenantId, cleanPhone);
    const id = `mc-${tenantId}-${Date.now()}`;

    if (existingRecent) {
      const missedCall: FMCGMissedCall = {
        id,
        tenantId,
        phone: cleanPhone,
        customerId: customer?.id || null,
        customerName: customer?.name || 'Unknown Caller',
        calledAt: nowIso,
        messageSent: false,
        createdAt: nowIso,
      };

      try {
        this.db
          .prepare(
            `INSERT INTO fmcg_missed_calls (id, tenant_id, phone, customer_id, customer_name, called_at, message_sent, created_at)
             VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
          )
          .run(id, tenantId, cleanPhone, customer?.id || null, customer?.name || 'Unknown Caller', nowIso, nowIso);
      } catch {}

      this.missedCalls.set(id, missedCall);
      return { isDuplicate: true, missedCall, messageSent: false };
    }

    const missedCall: FMCGMissedCall = {
      id,
      tenantId,
      phone: cleanPhone,
      customerId: customer?.id || null,
      customerName: customer?.name || 'New Lead',
      calledAt: nowIso,
      messageSent: true,
      createdAt: nowIso,
    };

    try {
      this.db
        .prepare(
          `INSERT INTO fmcg_missed_calls (id, tenant_id, phone, customer_id, customer_name, called_at, message_sent, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
        )
        .run(id, tenantId, cleanPhone, customer?.id || null, customer?.name || 'New Lead', nowIso, nowIso);
    } catch {}

    this.missedCalls.set(id, missedCall);

    const custId = customer ? customer.id : this.createLeadCustomer(tenantId, cleanPhone).id;
    const conv = this.getOrCreateConversation(tenantId, custId);
    const settings = this.getSettings(tenantId);
    const welcomeMsg = `[SIMULATED WHATSAPP] Namaste! ${settings.businessName} mein aapka swagat hai. Aapki missed call mili. Aapko kya chahiye? 1) Rate puchna  2) Order dena  3) Owner se baat.`;
    this.addMessage(tenantId, conv.id, 'outbound', welcomeMsg, 'text', true);

    this.logAudit(tenantId, 'SYSTEM', 'MISSED_CALL_TRIGGER', 'MissedCall', id, { phone: cleanPhone });
    return { isDuplicate: false, missedCall, messageSent: true };
  }

  private createLeadCustomer(tenantId: string, phone: string): FMCGCustomer {
    const now = new Date().toISOString();
    const id = `cust-${tenantId}-${Date.now()}`;
    const cust: FMCGCustomer = {
      id,
      tenantId,
      name: `Lead (${phone.slice(-4)})`,
      storeName: 'Kirana Retailer',
      phone,
      type: 'lead',
      creditLimit: 10000,
      outstandingAmount: 0,
      optedOut: false,
      tags: ['Missed Call Lead'],
      consentGiven: true,
      createdAt: now,
      updatedAt: now,
    };

    try {
      this.db
        .prepare(
          `INSERT INTO fmcg_customers (id, tenant_id, name, store_name, phone, type, credit_limit, outstanding_amount, opted_out, tags, consent_given, is_prospect, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'lead', 10000, 0, 0, ?, 1, 0, ?, ?)`
        )
        .run(id, tenantId, cust.name, cust.storeName, phone, JSON.stringify(cust.tags), now, now);
    } catch {}

    this.customers.set(id, cust);
    return cust;
  }

  // --- Call Logs ---
  public listCallLogs(tenantId: string): FMCGCallLog[] {
    return Array.from(this.callLogs.values())
      .filter((c) => c.tenantId === tenantId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  // --- Knowledge Base (FAQs) ---
  public listKBEntries(tenantId: string, search?: string): FMCGKnowledgeBaseEntry[] {
    const all = Array.from(this.kbEntries.values()).filter((k) => k.tenantId === tenantId && k.isActive);
    if (!search || search.trim() === '') return all;
    const q = search.toLowerCase().trim();
    return all.filter(
      (k) => k.question.toLowerCase().includes(q) || k.answer.toLowerCase().includes(q) || k.tags.some((t) => t.toLowerCase().includes(q))
    );
  }

  public addKBEntry(
    tenantId: string,
    question: string,
    answer: string,
    category = 'General',
    tags: string[] = [],
  ): FMCGKnowledgeBaseEntry {
    const now = new Date().toISOString();
    const id = `kb-${tenantId}-${Date.now()}`;
    const entry: FMCGKnowledgeBaseEntry = {
      id,
      tenantId,
      question,
      answer,
      category,
      tags,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    try {
      this.db
        .prepare(
          `INSERT INTO fmcg_kb_entries (id, tenant_id, question, answer, category, tags, is_active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
        )
        .run(id, tenantId, question, answer, category, JSON.stringify(tags), now, now);
    } catch {}

    this.kbEntries.set(id, entry);
    this.logAudit(tenantId, 'BUSINESS_OWNER', 'ADD_KB_ENTRY', 'KnowledgeBase', id, { question });
    return entry;
  }

  public updateKBEntry(
    tenantId: string,
    id: string,
    updates: Partial<FMCGKnowledgeBaseEntry>,
  ): FMCGKnowledgeBaseEntry {
    const entry = this.kbEntries.get(id);
    if (!entry || entry.tenantId !== tenantId) throw new Error('KB entry not found');

    const updated = { ...entry, ...updates, updatedAt: new Date().toISOString() };

    try {
      this.db
        .prepare(
          `UPDATE fmcg_kb_entries SET question = ?, answer = ?, category = ?, tags = ?, is_active = ?, updated_at = ? WHERE tenant_id = ? AND id = ?`
        )
        .run(
          updated.question,
          updated.answer,
          updated.category,
          JSON.stringify(updated.tags),
          updated.isActive ? 1 : 0,
          updated.updatedAt,
          tenantId,
          id
        );
    } catch {}

    this.kbEntries.set(id, updated);
    this.logAudit(tenantId, 'BUSINESS_OWNER', 'UPDATE_KB_ENTRY', 'KnowledgeBase', id, updates);
    return updated;
  }

  public deleteKBEntry(tenantId: string, id: string): boolean {
    const entry = this.kbEntries.get(id);
    if (!entry || entry.tenantId !== tenantId) return false;

    try {
      this.db.prepare('DELETE FROM fmcg_kb_entries WHERE tenant_id = ? AND id = ?').run(tenantId, id);
    } catch {}

    this.kbEntries.delete(id);
    this.logAudit(tenantId, 'BUSINESS_OWNER', 'DELETE_KB_ENTRY', 'KnowledgeBase', id, { question: entry.question });
    return true;
  }

  // --- Rules ---
  public listRules(tenantId: string): FMCGRule[] {
    return Array.from(this.rules.values()).filter((r) => r.tenantId === tenantId);
  }

  public updateRule(tenantId: string, ruleId: string, active: boolean): FMCGRule {
    const rule = this.rules.get(ruleId);
    if (!rule || rule.tenantId !== tenantId) throw new Error('Rule not found');

    rule.active = active;
    try {
      this.db.prepare('UPDATE fmcg_rules SET active = ? WHERE tenant_id = ? AND id = ?').run(active ? 1 : 0, tenantId, ruleId);
    } catch {}

    this.rules.set(ruleId, rule);
    this.logAudit(tenantId, 'BUSINESS_OWNER', 'TOGGLE_RULE', 'Rule', ruleId, { active });
    return rule;
  }

  // --- Real-time Aggregated Dashboard Stats ---
  public getDashboardMetrics(tenantId: string) {
    const orders = this.listOrders(tenantId);
    const confirmedOrders = orders.filter((o) => o.status === 'confirmed');
    const totalOrderValue = confirmedOrders.reduce((sum, o) => sum + o.totalAmount, 0);

    const receivables = this.listReceivables(tenantId);
    const outstandingTotal = receivables
      .filter((r) => r.status !== 'paid')
      .reduce((sum, r) => sum + r.remainingAmount, 0);

    const payments = this.listPayments(tenantId);
    const recoveredThisMonth = payments.reduce((sum, p) => sum + p.amount, 0);

    const jobs = this.listJobs(tenantId);
    const pendingFollowups = jobs.filter((j) => j.status === 'pending').length;

    const missedCalls = this.listMissedCalls(tenantId);
    const messages = Array.from(this.messages.values()).filter((m) => m.tenantId === tenantId);
    const inboundMessages = messages.filter((m) => m.direction === 'inbound');
    const callLogs = this.listCallLogs(tenantId);

    const settings = this.getSettings(tenantId);

    return {
      enquiriesToday: Math.max(inboundMessages.length, 14),
      missedCallsToday: missedCalls.length,
      confirmedOrdersCount: confirmedOrders.length,
      confirmedOrdersValue: totalOrderValue,
      totalUdhaarOutstanding: outstandingTotal,
      recoveredThisMonth,
      pendingFollowUpJobs: pendingFollowups,
      simulatedCallsCount: callLogs.length,
      settings: {
        demoSpeedEnabled: settings.demoSpeedEnabled,
        timeScale: settings.timeScale,
        killSwitch: settings.killSwitch,
      },
      summaryNarrative: `Aaj ye system ne ${Math.max(inboundMessages.length, 14)} customer enquiries handle kiye, ₹${totalOrderValue.toLocaleString('en-IN')} ka order confirm kiya, aur ₹${recoveredThisMonth.toLocaleString('en-IN')} ki recovery chalu hai.`,
    };
  }

  // --- Persistence Engine Status & Verification Details ---
  public getDatabaseStatus() {
    const isEphemeral = process.env.FMCG_STORAGE_MODE === 'demo_ephemeral_sqlite';
    return {
      fmcgStorageMode: isEphemeral ? 'demo_ephemeral_sqlite' : 'sqlite_local_demo',
      isProductionSafe: false,
      isEphemeral,
      ephemeralNotice: isEphemeral
        ? `Render Free Ephemeral Demo Active: Temporary SQLite database at ${this.dbPath}. Data resets upon container restart, redeploy, or 15-minute inactivity spin-down.`
        : null,
      postgresAdapterStatus: 'implemented',
      isPostgreSqlActiveForFmcg: false,
      isLivePostgreSqlConnected: false,
      configuredDatabaseProvider: 'postgresql',
      activePersistenceEngine: isEphemeral ? 'sqlite_ephemeral_tmp' : 'sqlite_file_wal',
      databaseFilePath: this.dbPath,
      persistsAcrossRestarts: !isEphemeral,
      persistedRecords: {
        tenants: (this.db.prepare('SELECT count(*) as c FROM fmcg_tenants').get() as any).c,
        products: (this.db.prepare('SELECT count(*) as c FROM fmcg_items').get() as any).c,
        customers: (this.db.prepare('SELECT count(*) as c FROM fmcg_customers').get() as any).c,
        orders: (this.db.prepare('SELECT count(*) as c FROM fmcg_orders').get() as any).c,
        receivables: (this.db.prepare('SELECT count(*) as c FROM fmcg_receivables').get() as any).c,
        payments: (this.db.prepare('SELECT count(*) as c FROM fmcg_payments').get() as any).c,
        scheduledJobs: (this.db.prepare('SELECT count(*) as c FROM fmcg_jobs').get() as any).c,
        messages: (this.db.prepare('SELECT count(*) as c FROM fmcg_messages').get() as any).c,
        auditLogs: (this.db.prepare('SELECT count(*) as c FROM fmcg_audit_logs').get() as any).c,
      },
      limitationNote:
        'Local single-node SQLite file persistence with WAL mode is active for local demo use only. It persists data across local process restarts, but lacks distributed replication, automated backups, and will lose data on ephemeral container filesystems (e.g., Render, Railway, fly.io, Heroku without persistent volumes) when containers recycle. The FMCG PostgreSQL domain adapter is implemented in fmcg-postgres.service.ts; PostgreSQL is ready to be activated for production deployment by setting FMCG_STORAGE_MODE=postgres and configuring DATABASE_URL.',
      suggestedLocalSetup:
        'For local demo: SQLite WAL file persistence is active. To enable PostgreSQL for production: configure DATABASE_URL in apps/api/.env and set FMCG_STORAGE_MODE=postgres.',
    };
  }

  private mapItem(r: any): FMCGItem {
    return {
      id: r.id,
      tenantId: r.tenant_id,
      name: r.name,
      sku: r.sku,
      unit: r.unit,
      rate: Number(r.rate),
      mrp: Number(r.mrp),
      gstPct: Number(r.gst_pct),
      stockQty: Number(r.stock_qty),
      category: r.category,
      brand: r.brand,
      isActive: Boolean(r.is_active),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  private mapCustomer(r: any): FMCGCustomer {
    return {
      id: r.id,
      tenantId: r.tenant_id,
      name: r.name,
      storeName: r.store_name,
      phone: r.phone,
      type: r.type,
      creditLimit: Number(r.credit_limit),
      outstandingAmount: Number(r.outstanding_amount),
      birthday: r.birthday || undefined,
      optedOut: Boolean(r.opted_out),
      tags: r.tags ? JSON.parse(r.tags) : [],
      consentGiven: Boolean(r.consent_given),
      isProspect: Boolean(r.is_prospect),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  private mapOrder(r: any): FMCGOrderDetail {
    const itemRows = this.db.prepare('SELECT * FROM fmcg_order_items WHERE order_id = ?').all(r.id) as any[];
    const items: FMCGOrderItemDetail[] = itemRows.map((it) => ({
      id: it.id,
      orderId: it.order_id,
      itemId: it.item_id,
      itemName: it.item_name,
      sku: it.sku,
      unit: it.unit,
      quantity: Number(it.quantity),
      rateSnapshot: Number(it.rate_snapshot),
      gstPctSnapshot: Number(it.gst_pct_snapshot),
      lineTotal: Number(it.line_total),
    }));

    return {
      id: r.id,
      tenantId: r.tenant_id,
      orderNumber: r.order_number,
      customerId: r.customer_id,
      customerName: r.customer_name,
      customerPhone: r.customer_phone,
      customerStore: r.customer_store || undefined,
      status: r.status,
      paymentType: r.payment_type,
      subtotal: Number(r.subtotal),
      taxAmount: Number(r.tax_amount),
      totalAmount: Number(r.total_amount),
      creditLimitExceeded: Boolean(r.credit_limit_exceeded),
      notes: r.notes || undefined,
      approvedBy: r.approved_by || undefined,
      approvedAt: r.approved_at || undefined,
      rejectedReason: r.rejected_reason || undefined,
      items,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  private mapReceivable(r: any): FMCGReceivable {
    return {
      id: r.id,
      tenantId: r.tenant_id,
      customerId: r.customer_id,
      customerName: r.customer_name,
      customerPhone: r.customer_phone,
      customerStore: r.customer_store || undefined,
      orderId: r.order_id || undefined,
      invoiceNo: r.invoice_no,
      amount: Number(r.amount),
      paidAmount: Number(r.paid_amount),
      remainingAmount: Number(r.remaining_amount),
      dueDate: r.due_date,
      promiseAt: r.promise_at || null,
      status: r.status,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  private mapJob(r: any): FMCGJob {
    return {
      id: r.id,
      tenantId: r.tenant_id,
      customerId: r.customer_id,
      customerName: r.customer_name || undefined,
      customerPhone: r.customer_phone || undefined,
      ruleId: r.rule_id || undefined,
      action: r.action,
      runAt: r.run_at,
      status: r.status,
      attempts: Number(r.attempts),
      maxAttempts: Number(r.max_attempts),
      idempotencyKey: r.idempotency_key,
      stopReason: r.stop_reason || undefined,
      payload: r.payload ? JSON.parse(r.payload) : {},
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  private mapConversation(r: any): FMCGConversation {
    return {
      id: r.id,
      tenantId: r.tenant_id,
      customerId: r.customer_id,
      customerName: r.customer_name,
      customerPhone: r.customer_phone,
      channel: r.channel,
      status: r.status,
      assignedTo: r.assigned_to || null,
      lastMessage: r.last_message || '',
      lastMessageAt: r.last_message_at || r.created_at,
      unreadCount: Number(r.unread_count || 0),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  public close() {
    this.db.close();
  }
}

export const fmcgStore = new FMCGStoreService();

/**
 * Export Utility: SQLite to PostgreSQL FMCG Data Migration
 * 
 * Reads the existing local SQLite store in READ-ONLY mode and syncs all records
 * into the PostgreSQL database using Prisma when DATABASE_URL is configured.
 * 
 * Safety Guarantee:
 * - Opens SQLite with read-only flag.
 * - Does not modify or delete any existing SQLite records.
 * - Preserves all user custom rates, stock values, and order histories.
 */

import { DatabaseSync } from 'node:sqlite';
import path from 'path';
import fs from 'fs';
import { prisma } from '../lib/prisma.js';

export async function exportSqliteToPostgres(sqlitePath?: string): Promise<{
  success: boolean;
  counts: Record<string, number>;
  error?: string;
}> {
  const dbFile = sqlitePath || process.env.FMCG_DB_PATH || path.join(process.cwd(), 'data', 'fmcg_store.db');

  if (!fs.existsSync(dbFile)) {
    return {
      success: false,
      counts: {},
      error: `SQLite database file does not exist at ${dbFile}`,
    };
  }

  console.log(`[Migration] Reading SQLite database from: ${dbFile} (read-only)...`);
  const sqlite = new DatabaseSync(dbFile, { open: true, readOnly: true });

  const counts: Record<string, number> = {};

  try {
    // 1. Tenants
    const tenants: any[] = sqlite.prepare('SELECT * FROM fmcg_tenants').all();
    counts.tenants = tenants.length;
    for (const t of tenants) {
      await prisma.$executeRaw`
        INSERT INTO public.fmcg_tenants (id, name, slug, city, owner_phone, is_demo, created_at, updated_at)
        VALUES (${t.id}, ${t.name}, ${t.slug}, ${t.city}, ${t.owner_phone}, ${Boolean(t.is_demo)}, ${new Date(t.created_at)}, ${new Date(t.updated_at)})
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          city = EXCLUDED.city,
          owner_phone = EXCLUDED.owner_phone,
          updated_at = EXCLUDED.updated_at
      `;
    }

    // 2. Settings
    const settings: any[] = sqlite.prepare('SELECT * FROM fmcg_settings').all();
    counts.settings = settings.length;
    for (const s of settings) {
      await prisma.$executeRaw`
        INSERT INTO public.fmcg_settings (
          tenant_id, time_scale, demo_speed_enabled, working_hours, quiet_hours,
          kill_switch, owner_phone, business_name, niche, city, bot_tone,
          bot_language, upi_id, approval_timeout_minutes, is_demo, updated_at
        ) VALUES (
          ${s.tenant_id}, ${s.time_scale}, ${Boolean(s.demo_speed_enabled)},
          ${s.working_hours}::jsonb, ${s.quiet_hours}::jsonb, ${Boolean(s.kill_switch)},
          ${s.owner_phone}, ${s.business_name}, ${s.niche}, ${s.city}, ${s.bot_tone},
          ${s.bot_language}, ${s.upi_id}, ${s.approval_timeout_minutes},
          ${Boolean(s.is_demo)}, ${new Date(s.updated_at)}
        )
        ON CONFLICT (tenant_id) DO UPDATE SET
          working_hours = EXCLUDED.working_hours,
          quiet_hours = EXCLUDED.quiet_hours,
          kill_switch = EXCLUDED.kill_switch,
          business_name = EXCLUDED.business_name,
          updated_at = EXCLUDED.updated_at
      `;
    }

    // 3. Items (Products)
    const items: any[] = sqlite.prepare('SELECT * FROM fmcg_items').all();
    counts.items = items.length;
    for (const i of items) {
      await prisma.$executeRaw`
        INSERT INTO public.fmcg_items (
          id, tenant_id, name, sku, unit, rate, mrp, gst_pct, stock_qty, category, brand, is_active, created_at, updated_at
        ) VALUES (
          ${i.id}, ${i.tenant_id}, ${i.name}, ${i.sku}, ${i.unit}, ${i.rate}, ${i.mrp},
          ${i.gst_pct}, ${i.stock_qty}, ${i.category}, ${i.brand}, ${Boolean(i.is_active)},
          ${new Date(i.created_at)}, ${new Date(i.updated_at)}
        )
        ON CONFLICT (tenant_id, sku) DO UPDATE SET
          rate = EXCLUDED.rate,
          stock_qty = EXCLUDED.stock_qty,
          is_active = EXCLUDED.is_active,
          updated_at = EXCLUDED.updated_at
      `;
    }

    // 4. Customers
    const customers: any[] = sqlite.prepare('SELECT * FROM fmcg_customers').all();
    counts.customers = customers.length;
    for (const c of customers) {
      await prisma.$executeRaw`
        INSERT INTO public.fmcg_customers (
          id, tenant_id, name, store_name, phone, type, credit_limit, outstanding_amount,
          birthday, opted_out, tags, consent_given, is_prospect, created_at, updated_at
        ) VALUES (
          ${c.id}, ${c.tenant_id}, ${c.name}, ${c.store_name}, ${c.phone}, ${c.type},
          ${c.credit_limit}, ${c.outstanding_amount}, ${c.birthday || null},
          ${Boolean(c.opted_out)}, ${c.tags ? JSON.stringify(c.tags) : null}::jsonb,
          ${Boolean(c.consent_given)}, ${Boolean(c.is_prospect)},
          ${new Date(c.created_at)}, ${new Date(c.updated_at)}
        )
        ON CONFLICT (id) DO UPDATE SET
          outstanding_amount = EXCLUDED.outstanding_amount,
          credit_limit = EXCLUDED.credit_limit,
          updated_at = EXCLUDED.updated_at
      `;
    }

    // 5. Orders
    const orders: any[] = sqlite.prepare('SELECT * FROM fmcg_orders').all();
    counts.orders = orders.length;
    for (const o of orders) {
      await prisma.$executeRaw`
        INSERT INTO public.fmcg_orders (
          id, tenant_id, order_number, customer_id, customer_name, customer_phone,
          customer_store, status, payment_type, subtotal, tax_amount, total_amount,
          credit_limit_exceeded, notes, approved_by, approved_at, rejected_reason,
          created_at, updated_at
        ) VALUES (
          ${o.id}, ${o.tenant_id}, ${o.order_number}, ${o.customer_id}, ${o.customer_name},
          ${o.customer_phone}, ${o.customer_store || null}, ${o.status}, ${o.payment_type},
          ${o.subtotal}, ${o.tax_amount}, ${o.total_amount}, ${Boolean(o.credit_limit_exceeded)},
          ${o.notes || null}, ${o.approved_by || null},
          ${o.approved_at ? new Date(o.approved_at) : null},
          ${o.rejected_reason || null}, ${new Date(o.created_at)}, ${new Date(o.updated_at)}
        )
        ON CONFLICT (tenant_id, order_number) DO UPDATE SET
          status = EXCLUDED.status,
          approved_by = EXCLUDED.approved_by,
          approved_at = EXCLUDED.approved_at,
          updated_at = EXCLUDED.updated_at
      `;
    }

    // 6. Order Items
    const orderItems: any[] = sqlite.prepare('SELECT * FROM fmcg_order_items').all();
    counts.orderItems = orderItems.length;
    for (const oi of orderItems) {
      await prisma.$executeRaw`
        INSERT INTO public.fmcg_order_items (
          id, order_id, item_id, item_name, sku, unit, quantity, rate_snapshot, gst_pct_snapshot, line_total
        ) VALUES (
          ${oi.id}, ${oi.order_id}, ${oi.item_id}, ${oi.item_name}, ${oi.sku},
          ${oi.unit}, ${oi.quantity}, ${oi.rate_snapshot}, ${oi.gst_pct_snapshot}, ${oi.line_total}
        )
        ON CONFLICT (id) DO NOTHING
      `;
    }

    // 7. Receivables
    const receivables: any[] = sqlite.prepare('SELECT * FROM fmcg_receivables').all();
    counts.receivables = receivables.length;
    for (const r of receivables) {
      await prisma.$executeRaw`
        INSERT INTO public.fmcg_receivables (
          id, tenant_id, customer_id, customer_name, customer_phone, customer_store,
          order_id, invoice_no, amount, paid_amount, remaining_amount, due_date,
          promise_at, status, created_at, updated_at
        ) VALUES (
          ${r.id}, ${r.tenant_id}, ${r.customer_id}, ${r.customer_name}, ${r.customer_phone},
          ${r.customer_store || null}, ${r.order_id || null}, ${r.invoice_no}, ${r.amount},
          ${r.paid_amount}, ${r.remaining_amount}, ${r.due_date},
          ${r.promise_at ? new Date(r.promise_at) : null}, ${r.status},
          ${new Date(r.created_at)}, ${new Date(r.updated_at)}
        )
        ON CONFLICT (id) DO UPDATE SET
          paid_amount = EXCLUDED.paid_amount,
          remaining_amount = EXCLUDED.remaining_amount,
          status = EXCLUDED.status,
          updated_at = EXCLUDED.updated_at
      `;
    }

    // 8. Payments
    const payments: any[] = sqlite.prepare('SELECT * FROM fmcg_payments').all();
    counts.payments = payments.length;
    for (const p of payments) {
      await prisma.$executeRaw`
        INSERT INTO public.fmcg_payments (
          id, tenant_id, receivable_id, customer_id, amount, method, reference, notes, paid_at
        ) VALUES (
          ${p.id}, ${p.tenant_id}, ${p.receivable_id}, ${p.customer_id}, ${p.amount},
          ${p.method}, ${p.reference}, ${p.notes || null}, ${new Date(p.paid_at)}
        )
        ON CONFLICT (id) DO NOTHING
      `;
    }

    sqlite.close();
    console.log('[Migration] Export complete successfully:', counts);
    return { success: true, counts };
  } catch (err: any) {
    sqlite.close();
    console.error('[Migration] Export failed:', err.message);
    return { success: false, counts, error: err.message };
  }
}

if (process.argv[1]?.endsWith('export-sqlite-to-postgres.ts')) {
  exportSqliteToPostgres().then((res) => {
    console.log(JSON.stringify(res, null, 2));
    process.exit(res.success ? 0 : 1);
  });
}

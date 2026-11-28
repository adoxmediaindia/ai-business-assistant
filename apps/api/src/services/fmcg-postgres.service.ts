import { prisma } from '../lib/prisma.js';

export interface FMCGPostgresOrderApprovalInput {
  tenantId: string;
  orderId: string;
  actorUserId?: string;
  idempotencyKey?: string;
}

export interface FMCGPostgresPaymentInput {
  tenantId: string;
  receivableId: string;
  amount: number;
  method?: string;
  reference: string;
  notes?: string;
  idempotencyKey?: string;
}

export class FMCGPostgresAdapter {
  private isConfigured: boolean;

  constructor() {
    this.isConfigured = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.includes('postgresql'));
  }

  public getAdapterStatus(): {
    status: 'implemented' | 'unimplemented';
    isConfigured: boolean;
    provider: string;
  } {
    return {
      status: 'implemented',
      isConfigured: this.isConfigured,
      provider: 'postgresql',
    };
  }

  public async isReady(): Promise<boolean> {
    if (!this.isConfigured) return false;
    try {
      await prisma.$queryRaw`SELECT 1 as alive`;
      return true;
    } catch {
      return false;
    }
  }

  /**
   * ACID Transactional Order Approval
   * 1. Checks and saves idempotency key
   * 2. Validates order status is pending_owner_approval
   * 3. Locks and validates stock quantity for each item
   * 4. Decrements item stock
   * 5. Updates order status to approved
   * 6. Creates fmcg_receivables ledger entry
   * 7. Updates customer outstanding balance
   * 8. Records audit log
   */
  public async approveOrder(input: FMCGPostgresOrderApprovalInput): Promise<{
    success: boolean;
    orderId: string;
    receivableId: string;
    totalAmount: number;
    error?: string;
  }> {
    if (!await this.isReady()) {
      throw new Error('PostgreSQL database is not reachable. Ensure DATABASE_URL is configured.');
    }

    const { tenantId, orderId, actorUserId, idempotencyKey } = input;

    return await prisma.$transaction(async (tx) => {
      // 1. Idempotency Key check
      if (idempotencyKey) {
        const existingKey: any[] = await tx.$queryRaw`
          SELECT * FROM public.fmcg_idempotency_keys 
          WHERE tenant_id = ${tenantId} AND key = ${idempotencyKey}
          LIMIT 1
        `;
        if (existingKey.length > 0 && existingKey[0].response_payload) {
          return existingKey[0].response_payload;
        }
      }

      // 2. Fetch Order
      const orders: any[] = await tx.$queryRaw`
        SELECT * FROM public.fmcg_orders
        WHERE id = ${orderId} AND tenant_id = ${tenantId}
        FOR UPDATE
      `;
      if (orders.length === 0) {
        throw new Error(`Order ${orderId} not found`);
      }

      const order = orders[0];
      if (order.status !== 'pending_owner_approval') {
        throw new Error(`Order ${orderId} is not pending approval (status: ${order.status})`);
      }

      // 3. Fetch Order Items
      const items: any[] = await tx.$queryRaw`
        SELECT * FROM public.fmcg_order_items
        WHERE order_id = ${orderId}
      `;

      // 4. Validate and decrement stock
      for (const item of items) {
        const stockRows: any[] = await tx.$queryRaw`
          SELECT stock_qty FROM public.fmcg_items
          WHERE id = ${item.item_id} AND tenant_id = ${tenantId}
          FOR UPDATE
        `;
        if (stockRows.length === 0) {
          throw new Error(`Product ${item.item_id} not found`);
        }
        const currentStock = Number(stockRows[0].stock_qty);
        if (currentStock < item.quantity) {
          throw new Error(`Insufficient stock for ${item.item_name}. Available: ${currentStock}, Required: ${item.quantity}`);
        }

        await tx.$executeRaw`
          UPDATE public.fmcg_items
          SET stock_qty = stock_qty - ${item.quantity},
              updated_at = NOW()
          WHERE id = ${item.item_id} AND tenant_id = ${tenantId}
        `;
      }

      // 5. Update Order status
      const now = new Date();
      await tx.$executeRaw`
        UPDATE public.fmcg_orders
        SET status = 'approved',
            approved_by = ${actorUserId || 'owner'},
            approved_at = ${now},
            updated_at = ${now}
        WHERE id = ${orderId} AND tenant_id = ${tenantId}
      `;

      // 6. Create Receivable
      const receivableId = `recv-${tenantId}-${Date.now()}`;
      const invoiceNo = `INV-${order.order_number}`;
      const dueDate = new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0];
      const totalAmount = Number(order.total_amount);

      await tx.$executeRaw`
        INSERT INTO public.fmcg_receivables (
          id, tenant_id, customer_id, customer_name, customer_phone, customer_store,
          order_id, invoice_no, amount, paid_amount, remaining_amount, due_date, status, created_at, updated_at
        ) VALUES (
          ${receivableId}, ${tenantId}, ${order.customer_id}, ${order.customer_name},
          ${order.customer_phone}, ${order.customer_store}, ${orderId}, ${invoiceNo},
          ${totalAmount}, 0, ${totalAmount}, ${dueDate}, 'open', ${now}, ${now}
        )
      `;

      // 7. Update Customer Outstanding
      await tx.$executeRaw`
        UPDATE public.fmcg_customers
        SET outstanding_amount = outstanding_amount + ${totalAmount},
            updated_at = ${now}
        WHERE id = ${order.customer_id} AND tenant_id = ${tenantId}
      `;

      // 8. Record Audit Log
      const auditId = `audit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      await tx.$executeRaw`
        INSERT INTO public.fmcg_audit_logs (
          id, tenant_id, actor, action, entity_type, entity_id, metadata, created_at
        ) VALUES (
          ${auditId}, ${tenantId}, ${actorUserId || 'owner'}, 'ORDER_APPROVED',
          'ORDER', ${orderId}, ${JSON.stringify({ receivableId, totalAmount, invoiceNo })}::jsonb, ${now}
        )
      `;

      const result = {
        success: true,
        orderId,
        receivableId,
        totalAmount,
      };

      // Save Idempotency response
      if (idempotencyKey) {
        const idKeyId = `idk-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
        await tx.$executeRaw`
          INSERT INTO public.fmcg_idempotency_keys (
            id, tenant_id, key, response_payload, created_at
          ) VALUES (
            ${idKeyId}, ${tenantId}, ${idempotencyKey}, ${JSON.stringify(result)}::jsonb, ${now}
          ) ON CONFLICT (tenant_id, key) DO NOTHING
        `;
      }

      return result;
    });
  }

  /**
   * ACID Transactional Payment Recording & Ledger Settlement
   */
  public async recordPayment(input: FMCGPostgresPaymentInput): Promise<{
    success: boolean;
    paymentId: string;
    remainingAmount: number;
    settled: boolean;
  }> {
    if (!await this.isReady()) {
      throw new Error('PostgreSQL database is not reachable. Ensure DATABASE_URL is configured.');
    }

    const { tenantId, receivableId, amount, method = 'UPI', reference, notes, idempotencyKey } = input;

    return await prisma.$transaction(async (tx) => {
      // Idempotency check
      if (idempotencyKey) {
        const existingKey: any[] = await tx.$queryRaw`
          SELECT * FROM public.fmcg_idempotency_keys 
          WHERE tenant_id = ${tenantId} AND key = ${idempotencyKey}
          LIMIT 1
        `;
        if (existingKey.length > 0 && existingKey[0].response_payload) {
          return existingKey[0].response_payload;
        }
      }

      // Fetch Receivable
      const recvRows: any[] = await tx.$queryRaw`
        SELECT * FROM public.fmcg_receivables
        WHERE id = ${receivableId} AND tenant_id = ${tenantId}
        FOR UPDATE
      `;
      if (recvRows.length === 0) {
        throw new Error(`Receivable ${receivableId} not found`);
      }

      const recv = recvRows[0];
      const curRemaining = Number(recv.remaining_amount);
      const curPaid = Number(recv.paid_amount);
      const newPaid = curPaid + amount;
      const newRemaining = Math.max(0, curRemaining - amount);
      const newStatus = newRemaining <= 0 ? 'paid' : 'partial';
      const now = new Date();

      // Update Receivable
      await tx.$executeRaw`
        UPDATE public.fmcg_receivables
        SET paid_amount = ${newPaid},
            remaining_amount = ${newRemaining},
            status = ${newStatus},
            updated_at = ${now}
        WHERE id = ${receivableId} AND tenant_id = ${tenantId}
      `;

      // Insert Payment
      const paymentId = `pay-${tenantId}-${Date.now()}`;
      await tx.$executeRaw`
        INSERT INTO public.fmcg_payments (
          id, tenant_id, receivable_id, customer_id, amount, method, reference, notes, paid_at
        ) VALUES (
          ${paymentId}, ${tenantId}, ${receivableId}, ${recv.customer_id}, ${amount},
          ${method}, ${reference}, ${notes || null}, ${now}
        )
      `;

      // Update Customer Outstanding Amount
      await tx.$executeRaw`
        UPDATE public.fmcg_customers
        SET outstanding_amount = GREATEST(0, outstanding_amount - ${amount}),
            updated_at = ${now}
        WHERE id = ${recv.customer_id} AND tenant_id = ${tenantId}
      `;

      // Auto-cancel pending reminders if fully paid
      if (newStatus === 'paid') {
        await tx.$executeRaw`
          UPDATE public.fmcg_jobs
          SET status = 'cancelled',
              stop_reason = 'Payment settled in full',
              updated_at = ${now}
          WHERE tenant_id = ${tenantId} AND customer_id = ${recv.customer_id} AND status = 'pending'
        `;
      }

      // Record Audit Log
      const auditId = `audit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      await tx.$executeRaw`
        INSERT INTO public.fmcg_audit_logs (
          id, tenant_id, actor, action, entity_type, entity_id, metadata, created_at
        ) VALUES (
          ${auditId}, ${tenantId}, 'system_payment', 'PAYMENT_RECORDED',
          'PAYMENT', ${paymentId}, ${JSON.stringify({ receivableId, amount, method, reference, newRemaining })}::jsonb, ${now}
        )
      `;

      const result = {
        success: true,
        paymentId,
        remainingAmount: newRemaining,
        settled: newStatus === 'paid',
      };

      if (idempotencyKey) {
        const idKeyId = `idk-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
        await tx.$executeRaw`
          INSERT INTO public.fmcg_idempotency_keys (
            id, tenant_id, key, response_payload, created_at
          ) VALUES (
            ${idKeyId}, ${tenantId}, ${idempotencyKey}, ${JSON.stringify(result)}::jsonb, ${now}
          ) ON CONFLICT (tenant_id, key) DO NOTHING
        `;
      }

      return result;
    });
  }
}

export const fmcgPostgresAdapter = new FMCGPostgresAdapter();

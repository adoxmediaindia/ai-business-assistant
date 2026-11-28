import { fmcgStore } from './fmcg-store.service.js';

export class BackgroundWorkerService {
  private static timer: NodeJS.Timeout | null = null;

  public static start(intervalMs = 5000) {
    if (this.timer) return;
    console.log(`[Background Worker] Started automatic polling loop (Interval: ${intervalMs}ms)`);

    this.timer = setInterval(async () => {
      try {
        await this.processDueJobs();
      } catch (err) {
        console.error('[Background Worker] Error in polling cycle:', err);
      }
    }, intervalMs);
  }

  public static stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      console.log('[Background Worker] Stopped.');
    }
  }

  public static async processDueJobs(): Promise<number> {
    const now = new Date();
    const nowIso = now.toISOString();
    let processedCount = 0;

    const dueJobs = fmcgStore.listAllPendingJobs(nowIso);

    for (const job of dueJobs) {
      if (job.status !== 'pending') continue;

      const tenantId = job.tenantId;
      const customer = fmcgStore.getCustomerById(tenantId, job.customerId);
      const settings = fmcgStore.getSettings(tenantId);

      // 1. Safety Check: Customer Opted Out
      if (customer?.optedOut) {
        fmcgStore.cancelJob(tenantId, job.id, 'Customer opted out (STOP)');
        continue;
      }

      // 2. Safety Check: Tenant Kill Switch
      if (settings.killSwitch) {
        continue; // Leave pending until kill switch is disabled
      }

      // 3. Safety Check: Is it a payment reminder job and customer already paid?
      if (job.action === 'send_whatsapp_reminder') {
        const recId = job.payload?.receivableId as string | undefined;
        if (recId) {
          const rec = fmcgStore.getReceivableById(tenantId, recId);
          if (rec && rec.status === 'paid') {
            fmcgStore.cancelJob(tenantId, job.id, 'Receivable settled in full. Auto-cancelled reminder.');
            continue;
          }
        }
        if (customer && customer.outstandingAmount === 0) {
          fmcgStore.cancelJob(tenantId, job.id, 'Customer balance is 0. Auto-cancelled reminder.');
          continue;
        }
      }

      // 4. Execute Job
      const res = fmcgStore.executeJobNow(tenantId, job.id);
      if (res.success) {
        processedCount++;
        console.log(`[Background Worker] Executed job ${job.id} (${job.action}) for ${customer?.name || job.customerId}`);
      }
    }

    return processedCount;
  }
}

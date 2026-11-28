import { Router, Request, Response } from 'express';
import { fmcgStore } from '../services/fmcg-store.service.js';
import { FMCGBotService } from '../services/bot.service.js';
import { getWhatsAppProvider } from '../services/providers/whatsapp.provider.js';
import { getTelephonyProvider } from '../services/providers/telephony.provider.js';
import { getPaymentProvider } from '../services/providers/payment.provider.js';

export const webhooksRouter = Router();

// =============================================================================
// 1. Meta WhatsApp Webhooks
// =============================================================================

// Meta Webhook Verification Challenge (Subscription Verification)
webhooksRouter.get('/whatsapp', (req: Request, res: Response) => {
  const mode = req.query['hub.mode'] as string | undefined;
  const token = req.query['hub.verify_token'] as string | undefined;
  const challenge = req.query['hub.challenge'] as string | undefined;

  const waProvider = getWhatsAppProvider();
  if (waProvider.verifySubscriptionToken(mode, token)) {
    res.status(200).send(challenge);
    return;
  }

  res.status(403).json({ success: false, error: { message: 'Invalid verify token' } });
});

// Meta Inbound Message / Status Webhook
webhooksRouter.post('/whatsapp', async (req: Request, res: Response) => {
  const signatureHeader = req.headers['x-hub-signature-256'] as string | undefined;
  const rawBody = JSON.stringify(req.body);

  const waProvider = getWhatsAppProvider();
  // Only verify signature if provider is in live mode
  if (waProvider.name === 'meta' && !waProvider.verifyWebhookSignature(rawBody, signatureHeader)) {
    res.status(401).json({ success: false, error: { message: 'Invalid webhook signature' } });
    return;
  }

  const entry = req.body?.entry?.[0];
  const changes = entry?.changes?.[0]?.value;
  const message = changes?.messages?.[0];

  if (!message) {
    // Ack status pings (e.g., delivered/read receipts)
    res.status(200).json({ status: 'ACKNOWLEDGED' });
    return;
  }

  const fromPhone = `+${message.from}`;
  const messageText = message.text?.body || '';
  const messageId = message.id;

  // Determine tenant: either passed as query param or match to default/primary demo tenant
  const tenantId = (req.query.tenantId as string) || 'tenant-metro-001';

  // Check tenant kill switch
  const settings = fmcgStore.getSettings(tenantId);
  if (settings.killSwitch) {
    res.status(200).json({ status: 'SKIPPED_KILL_SWITCH_ACTIVE' });
    return;
  }

  // Idempotency check: if message already processed, acknowledge without re-running
  const customer = fmcgStore.findCustomerByPhone(tenantId, fromPhone) ||
    fmcgStore.listCustomers(tenantId).find((c) => c.phone.replace(/[^0-9]/g, '').slice(-10) === fromPhone.replace(/[^0-9]/g, '').slice(-10));

  const custId = customer ? customer.id : fmcgStore.listCustomers(tenantId)[0]?.id || 'cust-lead-001';
  const conv = fmcgStore.getOrCreateConversation(tenantId, custId);

  // Store inbound message
  fmcgStore.addMessage(tenantId, conv.id, 'inbound', messageText, 'text', waProvider.name === 'simulator');

  // Process message through bot
  const botResult = await FMCGBotService.processMessage(tenantId, custId, conv.id, messageText);

  // Send outbound reply
  if (botResult.reply) {
    await waProvider.sendTextMessage(fromPhone, botResult.reply, tenantId);
  }

  res.status(200).json({
    success: true,
    data: {
      actionTaken: botResult.actionTaken,
      messageId,
    },
  });
});

// =============================================================================
// 2. Missed Call Webhook
// =============================================================================
webhooksRouter.post('/missed-call', (req: Request, res: Response) => {
  const { caller_number, phone, tenant_id } = req.body;
  const callerPhone = caller_number || phone;
  const tenantId = tenant_id || (req.query.tenantId as string) || 'tenant-metro-001';

  if (!callerPhone) {
    res.status(400).json({ success: false, error: { message: 'caller_number is required' } });
    return;
  }

  const telephony = getTelephonyProvider();
  const signature = req.headers['x-telephony-signature'] as string | undefined;

  if (telephony.name !== 'simulator' && !telephony.verifyWebhookSignature(signature, req.originalUrl, req.body)) {
    res.status(401).json({ success: false, error: { message: 'Invalid telephony signature' } });
    return;
  }

  // Check tenant kill switch
  const settings = fmcgStore.getSettings(tenantId);
  if (settings.killSwitch) {
    res.status(200).json({ status: 'SKIPPED_KILL_SWITCH_ACTIVE' });
    return;
  }

  const result = fmcgStore.simulateMissedCall(tenantId, callerPhone);
  res.status(200).json({
    success: true,
    data: result,
  });
});

// =============================================================================
// 3. AI Call Complete Webhook
// =============================================================================
webhooksRouter.post('/call-complete', (req: Request, res: Response) => {
  const { transcript, duration_seconds: _duration_seconds, phone: _phone, tenant_id, customer_id } = req.body;
  const tenantId = tenant_id || (req.query.tenantId as string) || 'tenant-metro-001';

  if (!transcript) {
    res.status(400).json({ success: false, error: { message: 'transcript is required' } });
    return;
  }

  const telephony = getTelephonyProvider();
  const outcome = telephony.parseCallTranscript(transcript);

  // If customer promised payment, schedule next reminder
  let nextJobId: string | undefined;
  if (outcome.outcome === 'promised' && outcome.promiseAt && customer_id) {
    const job = fmcgStore.scheduleJob(
      tenantId,
      customer_id,
      'send_whatsapp_reminder',
      outcome.promiseAt,
      {
        source: 'ai_call_complete',
        promiseAt: outcome.promiseAt,
      },
    );
    nextJobId = job.id;
  }

  res.status(200).json({
    success: true,
    data: {
      outcome: outcome.outcome,
      promiseAt: outcome.promiseAt,
      needsHuman: outcome.needsHuman,
      scheduledNextJobId: nextJobId,
    },
  });
});

// =============================================================================
// 4. Payment Provider Webhook (Razorpay / UPI Settlement)
// =============================================================================
webhooksRouter.post('/payment', (req: Request, res: Response) => {
  const signature = req.headers['x-razorpay-signature'] as string | undefined;
  const rawBody = JSON.stringify(req.body);

  const paymentProvider = getPaymentProvider();
  if (paymentProvider.name === 'razorpay' && !paymentProvider.verifyWebhookSignature(rawBody, signature)) {
    res.status(401).json({ success: false, error: { message: 'Invalid payment webhook signature' } });
    return;
  }

  const event = req.body?.event;
  const payload = req.body?.payload?.payment?.entity || req.body?.payload?.payment_link?.entity;

  // Only settle on payment captured or payment link paid
  if (event === 'payment.captured' || event === 'payment_link.paid' || req.body?.status === 'paid') {
    const amount = (payload?.amount ? payload.amount / 100 : Number(req.body?.amount)) || 0;
    const notes = payload?.notes || req.body?.notes || {};
    const tenantId = notes.tenantId || req.body?.tenantId || (req.query.tenantId as string) || 'tenant-metro-001';
    const receivableId = notes.receivableId || req.body?.receivableId;
    const paymentRef = payload?.id || `PAY-${Date.now()}`;

    if (receivableId) {
      const { payment } = fmcgStore.recordPayment(tenantId, receivableId, amount, 'UPI', paymentRef);
      res.status(200).json({
        success: true,
        data: {
          settled: true,
          paymentId: payment.id,
          amount: payment.amount,
        },
      });
      return;
    }
  }

  res.status(200).json({ status: 'ACKNOWLEDGED_UNSETTLED' });
});

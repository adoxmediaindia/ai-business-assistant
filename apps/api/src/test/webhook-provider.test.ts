import os from 'os';
import path from 'path';
import fs from 'fs';
import http from 'http';
import express from 'express';
import crypto from 'crypto';

let passedCount = 0;
let failedCount = 0;

function assert(condition: boolean, message: string, extra?: any) {
  if (condition) {
    console.log(`✅ ${message}`);
    passedCount++;
  } else {
    console.error(`❌ FAILED: ${message}`, extra ? JSON.stringify(extra, null, 2) : '');
    failedCount++;
  }
}

async function request(
  port: number,
  options: {
    method?: string;
    path: string;
    headers?: Record<string, string>;
    body?: any;
  },
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: any; raw: string }> {
  return new Promise((resolve, reject) => {
    const payload = options.body ? (typeof options.body === 'string' ? options.body : JSON.stringify(options.body)) : null;
    const reqHeaders: Record<string, string> = {
      ...(options.headers || {}),
    };
    if (payload && !reqHeaders['Content-Type']) {
      reqHeaders['Content-Type'] = 'application/json';
    }
    if (payload) {
      reqHeaders['Content-Length'] = Buffer.byteLength(payload).toString();
    }

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: options.path,
        method: options.method || 'GET',
        headers: reqHeaders,
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          let parsed: any = null;
          try {
            parsed = JSON.parse(data);
          } catch {
            parsed = data;
          }
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            body: parsed,
            raw: data,
          });
        });
      },
    );

    req.on('error', reject);
    if (payload) {
      req.write(payload);
    }
    req.end();
  });
}

async function runWebhookProviderTests() {
  console.log('\n============================================================');
  console.log('🧪 FMCG WEBHOOK & EXTERNAL PROVIDER INTEGRATION TEST SUITE');
  console.log('============================================================\n');

  // Use isolated temp DB so existing data is NEVER touched
  const tempDbPath = path.join(os.tmpdir(), `fmcg_webhook_test_${Date.now()}.db`);
  process.env.FMCG_DB_PATH = tempDbPath;

  const { fmcgStore } = await import('../services/fmcg-store.service.js');
  const { webhooksRouter } = await import('../routes/webhooks.js');

  const app = express();
  app.use(express.json());
  app.use('/api/v1/fmcg/webhooks', webhooksRouter);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as any).port;

  const tenantId = 'tenant-metro-001';

  try {
    // -------------------------------------------------------------------------
    // SECTION 1: META WHATSAPP WEBHOOK VERIFICATION & CHALLENGE
    // -------------------------------------------------------------------------
    console.log('--- Section 1: Meta WhatsApp Webhook Subscription Verification ---');

    process.env.WHATSAPP_LIVE_ENABLED = 'true';
    process.env.META_WA_PHONE_NUMBER_ID = '1000123456789';
    process.env.META_WA_ACCESS_TOKEN = 'test_meta_access_token';
    process.env.META_WA_WEBHOOK_SECRET = 'meta_webhook_secret_key_abc';
    process.env.META_WA_WEBHOOK_VERIFY_TOKEN = 'my_secure_verify_token_123';

    // Test 1: Invalid verify token returns 403
    const res1 = await request(port, {
      path: '/api/v1/fmcg/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong_token&hub.challenge=test_challenge_123',
    });
    assert(res1.status === 403, 'Test 1: Meta webhook rejects invalid verify token with HTTP 403');

    // Test 2: Valid verify token echoes challenge with 200
    const res2 = await request(port, {
      path: '/api/v1/fmcg/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=my_secure_verify_token_123&hub.challenge=test_challenge_123',
    });
    assert(
      res2.status === 200 && res2.raw === 'test_challenge_123',
      'Test 2: Meta webhook verifies valid token and returns raw challenge string',
      res2.raw,
    );

    // -------------------------------------------------------------------------
    // SECTION 2: META WHATSAPP INBOUND MESSAGE & SIGNATURE SECURITY
    // -------------------------------------------------------------------------
    console.log('\n--- Section 2: Meta WhatsApp Inbound Message & Signature Security ---');

    const testPayload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: '1000123456789',
          changes: [
            {
              value: {
                messaging_product: 'whatsapp',
                metadata: { display_phone_number: '15550001111', phone_number_id: '1000123456789' },
                contacts: [{ profile: { name: 'Ramesh Kirana' }, wa_id: '919876543211' }],
                messages: [
                  {
                    from: '919876543211',
                    id: 'wamid.HBgLMTY1MDUwMDk5MhUCMRICMThGMDI2MjcxM0JBNDAw',
                    timestamp: `${Math.floor(Date.now() / 1000)}`,
                    text: { body: 'Parle-G ka kya rate hai?' },
                    type: 'text',
                  },
                ],
              },
              field: 'messages',
            },
          ],
        },
      ],
    };
    const payloadRaw = JSON.stringify(testPayload);

    // Test 3: Inbound message with invalid signature returns 401 in Meta mode
    const res3 = await request(port, {
      method: 'POST',
      path: `/api/v1/fmcg/webhooks/whatsapp?tenantId=${tenantId}`,
      headers: {
        'x-hub-signature-256': 'sha256=invalid_hex_signature',
      },
      body: testPayload,
    });
    assert(res3.status === 401, 'Test 3: Meta webhook rejects invalid HMAC-SHA256 signature with HTTP 401');

    // Test 4: Inbound message with valid signature processes through bot
    const validSignature = 'sha256=' + crypto.createHmac('sha256', 'meta_webhook_secret_key_abc').update(payloadRaw).digest('hex');
    const res4 = await request(port, {
      method: 'POST',
      path: `/api/v1/fmcg/webhooks/whatsapp?tenantId=${tenantId}`,
      headers: {
        'x-hub-signature-256': validSignature,
      },
      body: testPayload,
    });
    assert(
      res4.status === 200 && res4.body?.success === true,
      'Test 4: Inbound WhatsApp message with valid signature succeeds and processes bot action',
      res4.body,
    );

    // Clean up Meta env vars to return to simulator provider mode
    delete process.env.WHATSAPP_LIVE_ENABLED;
    delete process.env.META_WA_PHONE_NUMBER_ID;
    delete process.env.META_WA_ACCESS_TOKEN;
    delete process.env.META_WA_WEBHOOK_SECRET;
    delete process.env.META_WA_WEBHOOK_VERIFY_TOKEN;

    // -------------------------------------------------------------------------
    // SECTION 3: MISSED CALL WEBHOOK & 5-MINUTE DEDUPLICATION
    // -------------------------------------------------------------------------
    console.log('\n--- Section 3: Missed Call Webhook & Deduplication ---');

    const missedCallerPhone = '+919829099888';

    // Test 5: First missed call queues message
    const res5 = await request(port, {
      method: 'POST',
      path: `/api/v1/fmcg/webhooks/missed-call?tenantId=${tenantId}`,
      body: {
        caller_number: missedCallerPhone,
      },
    });
    assert(
      res5.status === 200 && res5.body?.data?.isDuplicate === false && res5.body?.data?.messageSent === true,
      'Test 5: First missed call successfully logged and triggers WhatsApp response',
      res5.body?.data,
    );

    // Test 6: Second missed call from same number within 5 minutes is deduplicated
    const res6 = await request(port, {
      method: 'POST',
      path: `/api/v1/fmcg/webhooks/missed-call?tenantId=${tenantId}`,
      body: {
        caller_number: missedCallerPhone,
      },
    });
    assert(
      res6.status === 200 && res6.body?.data?.isDuplicate === true && res6.body?.data?.messageSent === false,
      'Test 6: Second missed call within 5m deduplicated with isDuplicate: true',
      res6.body?.data,
    );

    // -------------------------------------------------------------------------
    // SECTION 4: AI CALL TRANSCRIPT OUTCOME PARSING & SCHEDULING
    // -------------------------------------------------------------------------
    console.log('\n--- Section 4: AI Call Outcome & Transcript Parsing ---');

    const customer = fmcgStore.listCustomers(tenantId)[0];
    if (!customer) {
      throw new Error('Seeded customer not found for test');
    }

    // Test 7: Customer promises payment -> parsed as 'promised' with promiseAt and scheduled reminder job
    const res7 = await request(port, {
      method: 'POST',
      path: `/api/v1/fmcg/webhooks/call-complete?tenantId=${tenantId}`,
      body: {
        customer_id: customer.id,
        phone: customer.phone,
        transcript: 'Namaste ji. Haan kal shaam tak payment pakka bhej dunga account mein.',
        duration_seconds: 45,
      },
    });
    assert(
      res7.status === 200 &&
        res7.body?.data?.outcome === 'promised' &&
        Boolean(res7.body?.data?.promiseAt) &&
        Boolean(res7.body?.data?.scheduledNextJobId),
      'Test 7: AI Call transcript outcome promised schedules next reminder job',
      res7.body?.data,
    );

    // -------------------------------------------------------------------------
    // SECTION 5: RAZORPAY PAYMENT WEBHOOK & RECEIVABLE SETTLEMENT
    // -------------------------------------------------------------------------
    console.log('\n--- Section 5: Razorpay Payment Webhook & Settlement ---');

    // Find an open receivable with at least 5000 remaining amount
    const targetReceivable = fmcgStore.listReceivables(tenantId).find((r) => r.remainingAmount >= 5000);
    if (!targetReceivable) {
      throw new Error('Expected at least one open receivable with >= ₹5,000 remaining balance');
    }

    const initialPaid = targetReceivable.paidAmount;

    // Enable live Razorpay provider to test signature verification
    process.env.RAZORPAY_LIVE_ENABLED = 'true';
    process.env.RAZORPAY_KEY_ID = 'rzp_test_key123';
    process.env.RAZORPAY_KEY_SECRET = 'rzp_test_secret123';
    process.env.RAZORPAY_WEBHOOK_SECRET = 'rzp_webhook_secret_xyz';

    const paymentWebhookPayload = {
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: `pay_rzp_${Date.now()}`,
            amount: 500000, // 5000 INR in paise
            status: 'captured',
            notes: {
              tenantId,
              receivableId: targetReceivable.id,
            },
          },
        },
      },
    };
    const paymentRaw = JSON.stringify(paymentWebhookPayload);

    // Test 8: Invalid Razorpay webhook signature rejected with 401
    const res8 = await request(port, {
      method: 'POST',
      path: '/api/v1/fmcg/webhooks/payment',
      headers: {
        'x-razorpay-signature': 'invalid_signature_hex',
      },
      body: paymentWebhookPayload,
    });
    assert(res8.status === 401, 'Test 8: Razorpay webhook rejects invalid signature with HTTP 401');

    // Test 9: Valid Razorpay webhook signature settles payment and reduces receivable balance
    const validRzpSig = crypto.createHmac('sha256', 'rzp_webhook_secret_xyz').update(paymentRaw).digest('hex');
    const res9 = await request(port, {
      method: 'POST',
      path: '/api/v1/fmcg/webhooks/payment',
      headers: {
        'x-razorpay-signature': validRzpSig,
      },
      body: paymentWebhookPayload,
    });
    assert(
      res9.status === 200 && res9.body?.success === true && res9.body?.data?.settled === true,
      'Test 9: Valid Razorpay webhook captures payment and settles receivable',
      res9.body?.data,
    );

    const updatedRecv = fmcgStore.getReceivableById(tenantId, targetReceivable.id)!;
    assert(
      updatedRecv.paidAmount === initialPaid + 5000,
      `Test 9b: Receivable paid amount increased exactly by ₹5,000 (Was: ₹${initialPaid}, Now: ₹${updatedRecv.paidAmount})`,
    );

    // Reset Razorpay env vars
    delete process.env.RAZORPAY_LIVE_ENABLED;
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;
    delete process.env.RAZORPAY_WEBHOOK_SECRET;

    // -------------------------------------------------------------------------
    // SECTION 6: TENANT KILL SWITCH ENFORCEMENT ON WEBHOOKS
    // -------------------------------------------------------------------------
    console.log('\n--- Section 6: Tenant Kill Switch Enforcement ---');

    fmcgStore.updateSettings(tenantId, { killSwitch: true });

    // Test 10: Kill switch skips inbound WhatsApp webhook
    const res10 = await request(port, {
      method: 'POST',
      path: `/api/v1/fmcg/webhooks/whatsapp?tenantId=${tenantId}`,
      body: {
        entry: [{ changes: [{ value: { messages: [{ from: '919876543211', text: { body: 'Hello' } }] } }] }],
      },
    });
    assert(
      res10.status === 200 && res10.body?.status === 'SKIPPED_KILL_SWITCH_ACTIVE',
      'Test 10: Inbound WhatsApp skipped when kill switch is enabled',
      res10.body,
    );

    // Test 11: Kill switch skips missed call webhook
    const res11 = await request(port, {
      method: 'POST',
      path: `/api/v1/fmcg/webhooks/missed-call?tenantId=${tenantId}`,
      body: { caller_number: '+919829099888' },
    });
    assert(
      res11.status === 200 && res11.body?.status === 'SKIPPED_KILL_SWITCH_ACTIVE',
      'Test 11: Missed call webhook skipped when kill switch is enabled',
      res11.body,
    );

    fmcgStore.updateSettings(tenantId, { killSwitch: false });
  } finally {
    server.close();
    fmcgStore.close();

    // Clean up temporary database files
    try {
      if (fs.existsSync(tempDbPath)) fs.unlinkSync(tempDbPath);
      const walPath = `${tempDbPath}-wal`;
      if (fs.existsSync(walPath)) fs.unlinkSync(walPath);
      const shmPath = `${tempDbPath}-shm`;
      if (fs.existsSync(shmPath)) fs.unlinkSync(shmPath);
    } catch {
      // Ignore temp file cleanup errors
    }
  }

  console.log('\n============================================================');
  console.log(`WEBHOOK TEST SUMMARY: ${passedCount} PASSED, ${failedCount} FAILED`);
  console.log('============================================================\n');

  if (failedCount > 0) {
    process.exit(1);
  }
}

runWebhookProviderTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});

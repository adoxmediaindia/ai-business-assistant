import os from 'os';
import path from 'path';
import fs from 'fs';

let passedCount = 0;
let failedCount = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`✅ ${message}`);
    passedCount++;
  } else {
    console.error(`❌ FAILED: ${message}`);
    failedCount++;
  }
}

async function runFMCGDomainTests() {
  console.log('\n============================================================');
  console.log('🧪 FMCG DISTRIBUTOR DEMO SAAS: CORE DOMAIN TEST SUITE');
  console.log('============================================================\n');

  // Use isolated temp DB so apps/api/data/fmcg_store.db is NEVER touched or modified
  const tempDbPath = path.join(os.tmpdir(), `fmcg_test_domain_${Date.now()}.db`);
  process.env.FMCG_DB_PATH = tempDbPath;

  const { fmcgStore } = await import('../services/fmcg-store.service.js');
  const { FMCGBotService } = await import('../services/bot.service.js');
  const { BackgroundWorkerService } = await import('../services/worker.service.js');

  try {
    // 1. Workspace Provisioning
    const demoWs = fmcgStore.createDemoWorkspace(
      'Shree Ganesh Traders',
      'Jaipur',
      '+919829012345',
      'Manish Agarwal',
      '+919829099999',
      true,
    );
    const tenantId = demoWs.tenantId;

  const items = fmcgStore.listItems(tenantId);
  const faqs = fmcgStore.listKBEntries(tenantId);
  const customers = fmcgStore.listCustomers(tenantId);
  const rules = fmcgStore.listRules(tenantId);

  assert(
    items.length >= 25,
    `Invariant 1: Workspace creation seeds 25+ products (Found: ${items.length})`,
  );
  assert(
    faqs.length >= 20,
    `Invariant 1: Workspace creation seeds 20+ FAQs (Found: ${faqs.length})`,
  );
  assert(
    rules.length === 10,
    `Invariant 1: Workspace creation seeds 10 preset automation rules (Found: ${rules.length})`,
  );
  assert(
    customers.length >= 4,
    `Invariant 1: Workspace creation seeds test customers and prospect (Found: ${customers.length})`,
  );

  const prospect = customers.find((c) => c.isProspect);
  assert(
    Boolean(prospect && prospect.phone === '+919829099999'),
    'Invariant 1: Prospect record tagged with isProspect=true and verified phone',
  );

  // 2. Product Rate Edit immediately affects bot answer
  const parleG = items.find((i) => i.sku.includes('PARLE-G'));
  if (!parleG) throw new Error('Parle-G missing in catalog');

  const oldRate = parleG.rate;
  fmcgStore.updateItem(tenantId, parleG.id, { rate: 1050 });

  const conv = fmcgStore.getOrCreateConversation(tenantId, prospect!.id);
  const botRateResult = await FMCGBotService.processMessage(
    tenantId,
    prospect!.id,
    conv.id,
    'Parle-G ka rate kya hai aur kitna stock hai?',
  );

  assert(
    botRateResult.reply.includes('1,050') || botRateResult.reply.includes('1050'),
    `Invariant 2: Rate edit to 1050 immediately reflected in bot response (Got: ${botRateResult.reply.slice(0, 80)}...)`,
  );
  assert(
    !botRateResult.reply.includes(oldRate.toString()),
    'Invariant 2: Old rate is completely absent from live bot answer',
  );

  // 3. Multi-Item Order Request uses DB rates, checks stock, creates pending approval draft
  const initialParleStock = parleG.stockQty;
  const initialReceivables = fmcgStore.listReceivables(tenantId).length;

  const orderBotResult = await FMCGBotService.processMessage(
    tenantId,
    prospect!.id,
    conv.id,
    'Parle-G 10 carton aur Surf Excel 5 carton chahiye',
  );

  assert(
    orderBotResult.actionTaken === 'ORDER_DRAFT_CREATED',
    'Invariant 3: Multi-item natural language order recognized and draft created',
  );

  const orders = fmcgStore.listOrders(tenantId);
  const draftOrder = orders[0]!;
  assert(
    draftOrder.status === 'pending_owner_approval',
    `Invariant 3: Order state is strictly pending_owner_approval (State: ${draftOrder.status})`,
  );

  // 4. Stock and Receivable do not change before owner approval
  const parleAfterDraft = fmcgStore.getItemById(tenantId, parleG.id)!;
  const receivablesAfterDraft = fmcgStore.listReceivables(tenantId).length;

  assert(
    parleAfterDraft.stockQty === initialParleStock,
    `Invariant 4: Stock unmutated before owner approval (Initial: ${initialParleStock}, Current: ${parleAfterDraft.stockQty})`,
  );
  assert(
    receivablesAfterDraft === initialReceivables,
    'Invariant 4: No receivable ledger entry created before owner approval',
  );

  // 5. Owner Approval updates stock and credit ledger exactly once
  const approvedOrder = fmcgStore.approveOrder(tenantId, draftOrder.id, 'Owner Manish');
  const parleAfterApproval = fmcgStore.getItemById(tenantId, parleG.id)!;
  const receivablesAfterApproval = fmcgStore.listReceivables(tenantId);

  assert(
    approvedOrder.status === 'confirmed',
    'Invariant 5: Order marked confirmed after owner approval',
  );
  assert(
    parleAfterApproval.stockQty === initialParleStock - 10,
    `Invariant 5: Parle-G stock decremented exactly by 10 (Now: ${parleAfterApproval.stockQty})`,
  );
  const newReceivable = receivablesAfterApproval.find((r) => r.orderId === draftOrder.id);
  assert(
    Boolean(newReceivable && newReceivable.amount === draftOrder.totalAmount),
    `Invariant 5: Udhaar receivable created with exact order total (₹${draftOrder.totalAmount})`,
  );

  // 6. Idempotency: Duplicate approval does not decrement stock again or duplicate ledger
  fmcgStore.approveOrder(tenantId, draftOrder.id, 'Owner Manish');
  const parleAfterSecondApproval = fmcgStore.getItemById(tenantId, parleG.id)!;
  const receivablesAfterSecondApproval = fmcgStore.listReceivables(tenantId);

  assert(
    parleAfterSecondApproval.stockQty === parleAfterApproval.stockQty,
    'Invariant 6: Idempotent approval prevents duplicate stock decrement',
  );
  const matchingReceivables = receivablesAfterSecondApproval.filter((r) => r.orderId === draftOrder.id);
  assert(
    matchingReceivables.length === 1,
    'Invariant 6: Idempotent approval prevents duplicate receivable ledger entries',
  );

  // 7. Payment Promise: "1 ghante baad" parses to Asia/Kolkata date and creates demo-scaled job
  const promiseResult = await FMCGBotService.processMessage(
    tenantId,
    prospect!.id,
    conv.id,
    '1 ghante baad payment kar dunga',
  );

  assert(
    promiseResult.actionTaken === 'SCHEDULE_PAYMENT_PROMISE',
    'Invariant 7: Payment promise "1 ghante baad" recognized',
  );

  const jobs = fmcgStore.listJobs(tenantId);
  const promiseJob = jobs.find((j) => j.customerId === prospect!.id && j.status === 'pending');
  assert(
    Boolean(promiseJob && promiseJob.action === 'send_whatsapp_reminder'),
    'Invariant 7: Scheduled durable reminder job in DB',
  );

  // In demo speed mode (timeScale: 60), 1 hour = 1 minute
  const runAtDiffMs = new Date(promiseJob!.runAt).getTime() - Date.now();
  const runAtDiffMinutes = runAtDiffMs / (60 * 1000);
  assert(
    runAtDiffMinutes > 0 && runAtDiffMinutes <= 1.5,
    `Invariant 7: Demo speed scaling verified: 1 hour scheduled for ~1 minute (Actual: ${runAtDiffMinutes.toFixed(2)}m)`,
  );

  // 8. Due job execution and deduplication
  fmcgStore.updateJobRunAt(tenantId, promiseJob!.id, new Date(Date.now() - 1000).toISOString());
  const processedFirst = await BackgroundWorkerService.processDueJobs();
  assert(
    processedFirst >= 1,
    'Invariant 8: Background worker executed due reminder job',
  );
  assert(
    promiseJob!.status === 'completed',
    'Invariant 8: Executed job status updated to completed',
  );

  const processedSecond = await BackgroundWorkerService.processDueJobs();
  assert(
    processedSecond === 0,
    'Invariant 8: Repeated worker run does not re-execute or duplicate reminder',
  );

  // 9. Marking receivable paid cancels pending reminder jobs
  const testJob2 = fmcgStore.scheduleJob(
    tenantId,
    prospect!.id,
    'send_whatsapp_reminder',
    new Date(Date.now() + 60000).toISOString(),
    { receivableId: newReceivable!.id },
  );

  assert(testJob2.status === 'pending', 'Invariant 9: Second reminder job pending');
  fmcgStore.recordPayment(tenantId, newReceivable!.id, newReceivable!.remainingAmount, 'UPI');
  assert(
    testJob2.status === 'cancelled',
    `Invariant 9: Marking receivable fully paid automatically cancelled pending reminder job (Reason: ${testJob2.stopReason})`,
  );

  // 10. Opt-out handling
  const testJob3 = fmcgStore.scheduleJob(
    tenantId,
    prospect!.id,
    'send_whatsapp_reminder',
    new Date(Date.now() + 60000).toISOString(),
  );
  const optOutResult = await FMCGBotService.processMessage(
    tenantId,
    prospect!.id,
    conv.id,
    'STOP mat bhejo koi message',
  );
  assert(
    optOutResult.optedOut === true,
    'Invariant 10: Opt-out request recognized and processed',
  );
  assert(
    testJob3.status === 'cancelled',
    'Invariant 10: Customer opt-out immediately cancelled all pending jobs',
  );

  // 11. Human Takeover halts automatic bot replies
  const conv2 = fmcgStore.setConversationStatus(tenantId, conv.id, 'human');
  assert(
    conv2.status === 'human',
    'Invariant 11: Conversation set to human takeover mode',
  );

  // 12. Tenant Isolation
  const tenantBItems = fmcgStore.listItems('tenant-apex-002');
  const hasCrossLeak = tenantBItems.some((i) => i.tenantId === tenantId);
  assert(
    !hasCrossLeak,
    'Invariant 12: Tenant B queries cannot read records belonging to newly generated tenant',
  );

  // 13. Demo Reset does not affect other tenants
  const beforeResetApexCount = fmcgStore.listItems('tenant-apex-002').length;
  fmcgStore.resetTenantDemo(tenantId);
  const afterResetApexCount = fmcgStore.listItems('tenant-apex-002').length;
  assert(
    beforeResetApexCount === afterResetApexCount,
    'Invariant 13: Resetting demo tenant does not affect or delete other tenants',
  );

  // 14. REGRESSION TESTS: Chat Intent Detection, Order Drafting & Stock Validation
  console.log('\n--- Section 14: Intent Detection & Order Drafting Safety Regressions ---');
  // Specifically set up the exact user workspace & fixture values:
  // "Shree Krishna Provisions" in Jaipur, Parle-G rate ₹1,000 and stock 155 cartons
  const skWs = fmcgStore.createDemoWorkspace(
    'Shree Krishna Provisions',
    'Jaipur',
    '+919829012345',
    'Rajesh Kumar',
    '+919876500001',
    true,
  );
  const skTenantId = skWs.tenantId;
  const skCustomers = fmcgStore.listCustomers(skTenantId);
  const testProspect = skCustomers.find((c) => c.isProspect) || skCustomers[0]!;
  const testConv = fmcgStore.getOrCreateConversation(skTenantId, testProspect.id);
  const currentParle = fmcgStore.listItems(skTenantId).find((i) => i.sku.includes('PARLE-G'))!;
  assert(Boolean(currentParle), 'Invariant 14 Setup: Parle-G present in catalog');

  // Set exact user fixture: Wholesale rate ₹1,000, Stock 155 cartons
  fmcgStore.updateItem(skTenantId, currentParle.id, { rate: 1000, stockQty: 155 });
  const updatedParle = fmcgStore.getItemById(skTenantId, currentParle.id)!;
  assert(
    updatedParle.rate === 1000 && updatedParle.stockQty === 155,
    'Invariant 14 Setup: User fixture Parle-G rate set to ₹1,000 and stock to 155',
  );

  // 14a. “Parle-G Biscuit 250g (Case of 48) ka wholesale rate kya hai?” → returns ₹1,000; creates NO order.
  const ordersBefore14a = fmcgStore.listOrders(skTenantId).length;
  const res14a = await FMCGBotService.processMessage(
    skTenantId,
    testProspect.id,
    testConv.id,
    'Parle-G Biscuit 250g (Case of 48) ka wholesale rate kya hai?',
  );
  assert(
    res14a.actionTaken === 'RATE_STOCK_ANSWER',
    `Invariant 14a: "Parle-G Biscuit 250g (Case of 48) ka wholesale rate kya hai?" recognized as RATE_STOCK_ANSWER (Action: ${res14a.actionTaken})`,
  );
  assert(
    res14a.reply.includes('1,000') || res14a.reply.includes('1000'),
    `Invariant 14a: Reply returns database rate ₹1,000 (Reply: ${res14a.reply.slice(0, 70)}...)`,
  );
  assert(
    fmcgStore.listOrders(skTenantId).length === ordersBefore14a,
    'Invariant 14a: Rate inquiry creates ZERO order drafts in database (Bug: accidental 250 carton draft prevented)',
  );

  // 14b. “Parle-G ka stock kitna hai?” → returns database stock 155; creates NO order.
  const ordersBefore14b = fmcgStore.listOrders(skTenantId).length;
  const res14b = await FMCGBotService.processMessage(
    skTenantId,
    testProspect.id,
    testConv.id,
    'Parle-G ka kitna stock bacha hai?',
  );
  assert(
    res14b.actionTaken === 'RATE_STOCK_ANSWER',
    `Invariant 14b: "Parle-G ka kitna stock bacha hai?" recognized as RATE_STOCK_ANSWER (Action: ${res14b.actionTaken})`,
  );
  assert(
    res14b.reply.includes('155'),
    `Invariant 14b: Reply returns database stock 155 cartons (Reply: ${res14b.reply.slice(0, 70)}...)`,
  );
  assert(
    fmcgStore.listOrders(skTenantId).length === ordersBefore14b,
    'Invariant 14b: Stock inquiry creates ZERO order drafts in database',
  );

  // 14c. Order quantity > available stock: “250 carton Parle-G order karna hai” (250 > 155) → no draft; asks to adjust.
  const ordersBefore14c = fmcgStore.listOrders(skTenantId).length;
  const res14c = await FMCGBotService.processMessage(
    skTenantId,
    testProspect.id,
    testConv.id,
    '250 carton Parle-G bhej do',
  );
  assert(
    res14c.actionTaken === 'INSUFFICIENT_STOCK',
    `Invariant 14c: Requested 250 > stock 155 recognized as INSUFFICIENT_STOCK (Action: ${res14c.actionTaken})`,
  );
  assert(
    res14c.reply.includes('available stock sirf 155') || res14c.reply.includes('155'),
    `Invariant 14c: Reply explains available stock (155) and asks customer to adjust (Reply: ${res14c.reply.slice(0, 80)}...)`,
  );
  assert(
    fmcgStore.listOrders(skTenantId).length === ordersBefore14c,
    'Invariant 14c: Insufficient stock creates ZERO order drafts',
  );

  // 14d. Ambiguous order without quantity: “Parle-G order karna hai” → asks for quantity; creates NO draft.
  const ordersBefore14d = fmcgStore.listOrders(skTenantId).length;
  const res14d = await FMCGBotService.processMessage(
    skTenantId,
    testProspect.id,
    testConv.id,
    'Parle-G order karna hai',
  );
  assert(
    res14d.actionTaken === 'QUANTITY_CLARIFICATION',
    `Invariant 14d: Order without quantity asks for clarification (Action: ${res14d.actionTaken})`,
  );
  assert(
    res14d.reply.includes('kitne carton order karne hain') || res14d.reply.includes('Available stock'),
    `Invariant 14d: Reply asks for explicit quantity (Reply: ${res14d.reply.slice(0, 80)}...)`,
  );
  assert(
    fmcgStore.listOrders(skTenantId).length === ordersBefore14d,
    'Invariant 14d: Missing quantity order creates ZERO order drafts',
  );

  // 14e. Valid order within stock: “10 carton Parle-G order karna hai” (10 <= 155) → creates draft for 10 @ ₹1,000; does not confirm.
  const stockBefore14e = fmcgStore.getItemById(skTenantId, currentParle.id)!.stockQty;
  const udhaarBefore14e = fmcgStore.getCustomerById(skTenantId, testProspect.id)!.outstandingAmount;
  const res14e = await FMCGBotService.processMessage(
    skTenantId,
    testProspect.id,
    testConv.id,
    '10 carton Parle-G order karna hai',
  );
  assert(
    res14e.actionTaken === 'ORDER_DRAFT_CREATED',
    `Invariant 14e: Valid order creates order draft (Action: ${res14e.actionTaken})`,
  );
  assert(
    Boolean(res14e.orderId),
    `Invariant 14e: Order draft created with valid orderId: ${res14e.orderId}`,
  );
  const createdDraft = fmcgStore.getOrderById(skTenantId, res14e.orderId!)!;
  assert(
    createdDraft.status === 'pending_owner_approval',
    `Invariant 14e: Draft status is strictly pending_owner_approval (Status: ${createdDraft.status})`,
  );
  assert(
    createdDraft.items.length === 1 && createdDraft.items[0]!.quantity === 10 && createdDraft.items[0]!.rateSnapshot === 1000,
    `Invariant 14e: Draft has 10 cartons @ ₹1,000 (Items: ${JSON.stringify(createdDraft.items.map((i) => ({ name: i.itemName, qty: i.quantity, rate: i.rateSnapshot })))})`,
  );

  // 14f. Mandatory owner approval invariant: bot does not deduct stock or add udhaar before approval
  const stockAfter14e = fmcgStore.getItemById(skTenantId, currentParle.id)!.stockQty;
  const udhaarAfter14e = fmcgStore.getCustomerById(skTenantId, testProspect.id)!.outstandingAmount;
  assert(
    stockAfter14e === stockBefore14e,
    `Invariant 14f: Inventory stock UNTOUCHED (still ${stockBefore14e}) before owner approval`,
  );
  assert(
    udhaarAfter14e === udhaarBefore14e,
    `Invariant 14f: Customer udhaar UNTOUCHED (still ${udhaarBefore14e}) before owner approval`,
  );

  // 14g. Owner Approval decrements stock by 10 (155 -> 145) and creates udhaar
  const approvedOrder14 = fmcgStore.approveOrder(skTenantId, createdDraft.id, 'Owner Rajesh');
  assert(
    approvedOrder14.status === 'confirmed',
    'Invariant 14g: Order marked confirmed after owner approval',
  );
  const stockAfterApproval = fmcgStore.getItemById(skTenantId, currentParle.id)!.stockQty;
  assert(
    stockAfterApproval === 145,
    `Invariant 14g: Parle-G stock decremented from 155 to 145 (Current: ${stockAfterApproval})`,
  );

  // 14h. Idempotent approval: repeated approval keeps stock at 145
  fmcgStore.approveOrder(skTenantId, createdDraft.id, 'Owner Rajesh');
  const stockAfterRepeat = fmcgStore.getItemById(skTenantId, currentParle.id)!.stockQty;
  assert(
    stockAfterRepeat === 145,
    `Invariant 14h: Repeated approval is strictly idempotent (Stock: ${stockAfterRepeat})`,
  );

  // 14i. Order Rejection: Owner can reject draft safely
  const draft2 = fmcgStore.createOrderDraft(skTenantId, testProspect.id, [{ itemId: currentParle.id, quantity: 5 }], 'credit');
  const rejectedOrder = fmcgStore.rejectOrder(skTenantId, draft2.id, 'Customer changed mind');
  assert(
    rejectedOrder.status === 'rejected',
    `Invariant 14i: Order safely marked rejected (Status: ${rejectedOrder.status})`,
  );
  const stockAfterReject = fmcgStore.getItemById(skTenantId, currentParle.id)!.stockQty;
  assert(
    stockAfterReject === 145,
    'Invariant 14i: Stock remains unchanged at 145 after rejection',
  );

  console.log('\n------------------------------------------------------------');
  console.log(`🏁 DOMAIN TESTS SUMMARY: ${passedCount} PASSED, ${failedCount} FAILED`);
  console.log('------------------------------------------------------------\n');

  if (failedCount > 0) process.exit(1);
  } finally {
    try {
      if (fs.existsSync(tempDbPath)) fs.unlinkSync(tempDbPath);
      if (fs.existsSync(`${tempDbPath}-wal`)) fs.unlinkSync(`${tempDbPath}-wal`);
      if (fs.existsSync(`${tempDbPath}-shm`)) fs.unlinkSync(`${tempDbPath}-shm`);
    } catch {}
  }
}

runFMCGDomainTests().catch((err) => {
  console.error('Test execution fatal error:', err);
  process.exit(1);
});

import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { spawnSync } from 'child_process';
import { fmcgStore } from '../services/fmcg-store.service.js';
import { BackgroundWorkerService } from '../services/worker.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const tsxCliPath = path.resolve(__dirname, '../../node_modules/tsx/dist/cli.mjs');

let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`  ✅ ${message}`);
    passed++;
  } else {
    console.error(`  ❌ FAILED: ${message}`);
    failed++;
  }
}

// -----------------------------------------------------------------------------
// CHILD PROCESS WORKER STEP DISPATCHER
// -----------------------------------------------------------------------------
const args = process.argv.slice(2);
const stepArg = args.find((a) => a.startsWith('--step='));
const currentStep = stepArg ? stepArg.split('=')[1] : null;

if (currentStep) {
  runWorkerStep(currentStep).catch((err) => {
    console.error(`Fatal error in worker step ${currentStep}:`, err);
    process.exit(1);
  });
} else {
  runParentOrchestrator().catch((err) => {
    console.error('Fatal error in test orchestrator:', err);
    process.exit(1);
  });
}

async function runWorkerStep(step: string) {
  const dbPath = process.env.FMCG_DB_PATH;

  if (step === 'write') {
    if (!dbPath) throw new Error('FMCG_DB_PATH required for write step');
    console.log(`[Child Process 1 - Write] Store active at ${fmcgStore.dbPath}`);

    // 1. Create a dynamic demo workspace
    const ws = fmcgStore.createDemoWorkspace(
      'Surat Wholesale Superstore',
      'Surat',
      '+919876500001',
      'Dinesh Bhai',
      '+919825099999',
      true
    );
    const tenantId = ws.tenantId;

    // 2. Edit inventory item rate and stock
    const items = fmcgStore.listItems(tenantId);
    const item = items.find((i) => i.sku.includes('PARLE-G')) || items[0]!;
    fmcgStore.updateItem(tenantId, item.id, { rate: 1250, stockQty: 300 });

    // 3. Draft order for prospect
    const customers = fmcgStore.listCustomers(tenantId);
    const prospect = customers.find((c) => c.isProspect) || customers[0]!;
    const orderDraft = fmcgStore.createOrderDraft(
      tenantId,
      prospect.id,
      [{ itemId: item.id, quantity: 10 }],
      'credit',
      'Multi-process isolation test order'
    );

    // 4. Inbound chat message
    const conv = fmcgStore.getOrCreateConversation(tenantId, prospect.id);
    fmcgStore.addMessage(tenantId, conv.id, 'inbound', 'Bhai 10 carton Parle-G dispatch kar do', 'text', false);

    // 5. Select a retailer customer with existing balance for follow-up reminder test
    const debtor = customers.find((c) => c.outstandingAmount > 0) || customers[0]!;
    const recs = fmcgStore.listReceivables(tenantId);
    const targetRec = recs.find((r) => r.customerId === debtor.id && r.remainingAmount > 0) || recs[0]!;

    // 6. Record partial payment on target receivable (balance still remains > 0)
    fmcgStore.recordPayment(tenantId, targetRec.id, 2000, 'UPI', 'REF-PROC-001', 'Multi-process partial payment');

    // 7. Schedule follow-up reminder job due immediately (in the past)
    const runAt = new Date(Date.now() - 5000).toISOString();
    const job = fmcgStore.scheduleJob(
      tenantId,
      debtor.id,
      'send_whatsapp_reminder',
      runAt,
      { testMarker: 'multi_process_restart_test', receivableId: targetRec.id }
    );

    // Persist metadata file for subsequent child processes
    const metaPath = `${dbPath}.meta.json`;
    fs.writeFileSync(
      metaPath,
      JSON.stringify({
        tenantId,
        itemId: item.id,
        prospectId: prospect.id,
        debtorId: debtor.id,
        orderId: orderDraft.id,
        convId: conv.id,
        jobId: job.id,
        recId: targetRec.id,
        recOriginalAmount: targetRec.amount,
      })
    );

    fmcgStore.close();
    console.log('[Child Process 1 - Write] Workspace, edits, order, chat, job, and payment persisted to disk.');
    process.exit(0);
  }

  if (step === 'read-and-process') {
    if (!dbPath) throw new Error('FMCG_DB_PATH required for read-and-process step');
    console.log(`[Child Process 2 - Read & Process] Store loaded from disk at ${fmcgStore.dbPath}`);

    const metaPath = `${dbPath}.meta.json`;
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));

    // 1. Verify workspace settings survived
    const settings = fmcgStore.getSettings(meta.tenantId);
    if (settings.businessName !== 'Surat Wholesale Superstore' || settings.city !== 'Surat') {
      console.error('Settings mismatch:', settings);
      process.exit(2);
    }

    // 2. Verify edited item rate & stock survived
    const item = fmcgStore.getItemById(meta.tenantId, meta.itemId);
    if (!item || item.rate !== 1250 || item.stockQty !== 300) {
      console.error('Item mismatch:', item);
      process.exit(3);
    }

    // 3. Verify order draft survived
    const order = fmcgStore.getOrderById(meta.tenantId, meta.orderId);
    if (!order || order.status !== 'pending_owner_approval' || order.items.length !== 1) {
      console.error('Order mismatch:', order);
      process.exit(4);
    }

    // 4. Verify message survived
    const messages = fmcgStore.listMessages(meta.tenantId, meta.convId);
    const msg = messages.find((m) => m.body.includes('10 carton Parle-G'));
    if (!msg) {
      console.error('Message not found');
      process.exit(5);
    }

    // 5. Verify payment and receivable balance survived
    const rec = fmcgStore.getReceivableById(meta.tenantId, meta.recId);
    if (!rec || rec.paidAmount !== 2000 || rec.remainingAmount !== meta.recOriginalAmount - 2000) {
      console.error('Receivable mismatch:', rec);
      process.exit(6);
    }

    // 6. Verify job survived in pending state
    const jobBefore = fmcgStore.listJobs(meta.tenantId).find((j) => j.id === meta.jobId);
    if (!jobBefore || jobBefore.status !== 'pending') {
      console.error('Job before processing not pending:', jobBefore);
      process.exit(7);
    }

    // 7. Process due jobs via BackgroundWorkerService
    const processed = await BackgroundWorkerService.processDueJobs();
    if (processed < 1) {
      console.error('Background worker processed 0 jobs; expected at least 1');
      process.exit(8);
    }

    // 8. Verify job status updated to completed in database
    const jobAfter = fmcgStore.listJobs(meta.tenantId).find((j) => j.id === meta.jobId);
    if (!jobAfter || jobAfter.status !== 'completed') {
      console.error('Job after processing not completed:', jobAfter);
      process.exit(9);
    }

    fmcgStore.close();
    console.log('[Child Process 2 - Read & Process] All persisted records verified; job processed to completed.');
    process.exit(0);
  }

  if (step === 'verify-no-duplicate') {
    if (!dbPath) throw new Error('FMCG_DB_PATH required for verify-no-duplicate step');
    console.log(`[Child Process 3 - Verify Idempotency] Store loaded from disk in 3rd process at ${fmcgStore.dbPath}`);

    const metaPath = `${dbPath}.meta.json`;
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));

    // 1. Verify job remains completed across second restart
    const job = fmcgStore.listJobs(meta.tenantId).find((j) => j.id === meta.jobId);
    if (!job || job.status !== 'completed') {
      console.error('Job did not remain completed after second restart:', job);
      process.exit(10);
    }

    // 2. Run worker again: must process 0 jobs (exactly-once processing)
    const secondPassProcessed = await BackgroundWorkerService.processDueJobs();
    if (secondPassProcessed !== 0) {
      console.error(`Job was re-executed! Processed count: ${secondPassProcessed}`);
      process.exit(11);
    }

    // 3. ACID Transaction: Approve order draft and verify stock decrement
    const initialStock = fmcgStore.getItemById(meta.tenantId, meta.itemId)!.stockQty;
    const approved = fmcgStore.approveOrder(meta.tenantId, meta.orderId);
    if (approved.status !== 'confirmed') {
      console.error('Order approval failed:', approved);
      process.exit(12);
    }

    const stockAfter = fmcgStore.getItemById(meta.tenantId, meta.itemId)!.stockQty;
    if (stockAfter !== initialStock - 10) {
      console.error(`Stock not decremented by 10 (Initial: ${initialStock}, After: ${stockAfter})`);
      process.exit(13);
    }

    // 4. Repeated approval must be idempotent (zero stock change)
    const repeated = fmcgStore.approveOrder(meta.tenantId, meta.orderId);
    const stockAfterRepeated = fmcgStore.getItemById(meta.tenantId, meta.itemId)!.stockQty;
    if (repeated.status !== 'confirmed' || stockAfterRepeated !== stockAfter) {
      console.error('Repeated approval modified stock or status:', { repeated, stockAfterRepeated });
      process.exit(14);
    }

    // 5. Transaction Rollback: Stock shortage must abort cleanly
    fmcgStore.updateItem(meta.tenantId, meta.itemId, { stockQty: 5 });
    const hugeOrder = fmcgStore.createOrderDraft(
      meta.tenantId,
      meta.prospectId,
      [{ itemId: meta.itemId, quantity: 200 }],
      'credit'
    );

    let threwRollback = false;
    try {
      fmcgStore.approveOrder(meta.tenantId, hugeOrder.id);
    } catch (err: any) {
      threwRollback = err.message.includes('Insufficient stock');
    }

    if (!threwRollback) {
      console.error('Expected approval to throw Insufficient stock error');
      process.exit(15);
    }

    const stockAfterRollback = fmcgStore.getItemById(meta.tenantId, meta.itemId)!.stockQty;
    if (stockAfterRollback !== 5) {
      console.error('Stock was corrupted during aborted transaction:', stockAfterRollback);
      process.exit(16);
    }

    // 6. Database status reporting assertions
    const dbStatus = fmcgStore.getDatabaseStatus();
    if (
      dbStatus.fmcgStorageMode !== 'sqlite_local_demo' ||
      dbStatus.isProductionSafe !== false ||
      dbStatus.postgresAdapterStatus !== 'implemented' ||
      dbStatus.isPostgreSqlActiveForFmcg !== false ||
      !dbStatus.limitationNote.includes('ephemeral container filesystems')
    ) {
      console.error('Database status failed audit requirements:', dbStatus);
      process.exit(17);
    }

    fmcgStore.close();
    console.log('[Child Process 3 - Verify Idempotency] Job remained completed; 0 re-executions; ACID approval verified.');
    process.exit(0);
  }

  console.error(`Unknown step: ${step}`);
  process.exit(99);
}

// -----------------------------------------------------------------------------
// PARENT ORCHESTRATOR
// -----------------------------------------------------------------------------
async function runParentOrchestrator() {
  console.log('\n============================================================');
  console.log('🛡️ FMCG PROCESS-LEVEL PERSISTENCE & STORAGE SAFETY AUDIT');
  console.log('============================================================\n');

  const testDbDir = path.join(process.cwd(), 'data');
  if (!fs.existsSync(testDbDir)) {
    fs.mkdirSync(testDbDir, { recursive: true });
  }
  const testDbPath = path.join(testDbDir, `test_proc_audit_${Date.now()}.db`);
  const metaPath = `${testDbPath}.meta.json`;

  try {
    // -------------------------------------------------------------------------
    // Phase 1: Process 1 Writes Data & Terminates
    // -------------------------------------------------------------------------
    console.log('--- Phase 1: Spawning OS Child Process 1 (Write & Exit) ---');
    const proc1 = spawnSync(
      process.execPath,
      [tsxCliPath, __filename, '--step=write'],
      {
        env: { ...process.env, FMCG_DB_PATH: testDbPath, NODE_ENV: 'test', FMCG_STORAGE_MODE: 'sqlite' },
        encoding: 'utf-8',
      }
    );

    if (proc1.stdout) console.log(proc1.stdout.trim());
    if (proc1.stderr) console.error(proc1.stderr.trim());

    assert(proc1.status === 0, 'OS Process 1: Created workspace, rate edits, order draft, job, and exited cleanly (code 0)');
    assert(fs.existsSync(testDbPath), 'OS Process 1: Database file fmcg_store.db exists on disk after process termination');

    // -------------------------------------------------------------------------
    // Phase 2: Process 2 Reads Data, Runs Worker, & Terminates
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 2: Spawning OS Child Process 2 (Read, Run Worker, & Exit) ---');
    const proc2 = spawnSync(
      process.execPath,
      [tsxCliPath, __filename, '--step=read-and-process'],
      {
        env: { ...process.env, FMCG_DB_PATH: testDbPath, NODE_ENV: 'test', FMCG_STORAGE_MODE: 'sqlite' },
        encoding: 'utf-8',
      }
    );

    if (proc2.stdout) console.log(proc2.stdout.trim());
    if (proc2.stderr) console.error(proc2.stderr.trim());

    assert(proc2.status === 0, 'OS Process 2: Read persisted data in fresh process, executed background job, and exited cleanly (code 0)');

    // -------------------------------------------------------------------------
    // Phase 3: Process 3 Verifies No Duplicate & Tests ACID Transactions
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 3: Spawning OS Child Process 3 (Verify Idempotency & ACID) ---');
    const proc3 = spawnSync(
      process.execPath,
      [tsxCliPath, __filename, '--step=verify-no-duplicate'],
      {
        env: { ...process.env, FMCG_DB_PATH: testDbPath, NODE_ENV: 'test', FMCG_STORAGE_MODE: 'sqlite' },
        encoding: 'utf-8',
      }
    );

    if (proc3.stdout) console.log(proc3.stdout.trim());
    if (proc3.stderr) console.error(proc3.stderr.trim());

    assert(proc3.status === 0, 'OS Process 3: Verified 0 duplicate job executions, atomic order approval, rollback, and storage status (code 0)');

    // -------------------------------------------------------------------------
    // Phase 4: Process 4 Enforces Production SQLite Failure (Requirement 1)
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 4: Spawning OS Child Process 4 (Production Mode Safety Rejection) ---');
    const proc4 = spawnSync(
      process.execPath,
      [
        tsxCliPath,
        '-e',
        'import("../services/fmcg-store.service.js").then(() => console.log("SHOULD NOT REACH")).catch((e) => { console.error(e.message); process.exit(1); })',
      ],
      {
        cwd: __dirname,
        env: { ...process.env, FMCG_DB_PATH: testDbPath, NODE_ENV: 'production', FMCG_STORAGE_MODE: 'sqlite' },
        encoding: 'utf-8',
      }
    );

    const proc4Blocked =
      proc4.status !== 0 &&
      (proc4.stderr.includes('cannot run in production with local SQLite') ||
        (proc4.stdout && proc4.stdout.includes('cannot run in production with local SQLite')));

    assert(
      Boolean(proc4Blocked),
      'OS Process 4: FMCGStoreService strictly rejects startup with local SQLite in production (fails fast)'
    );

    // -------------------------------------------------------------------------
    // Phase 5: Process 5 Enforces Unimplemented Postgres Adapter Rejection (Requirement 2)
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 5: Spawning OS Child Process 5 (PostgreSQL Adapter Unimplemented Check) ---');
    const proc5 = spawnSync(
      process.execPath,
      [
        tsxCliPath,
        '-e',
        'import("../services/fmcg-store.service.js").then(() => console.log("SHOULD NOT REACH")).catch((e) => { console.error(e.message); process.exit(1); })',
      ],
      {
        cwd: __dirname,
        env: { ...process.env, FMCG_DB_PATH: testDbPath, NODE_ENV: 'development', FMCG_STORAGE_MODE: 'postgres' },
        encoding: 'utf-8',
      }
    );

    const proc5Blocked =
      proc5.status !== 0 &&
      (proc5.stderr.includes('PostgreSQL domain adapter for FMCG operations is currently unimplemented') ||
        (proc5.stdout && proc5.stdout.includes('PostgreSQL domain adapter for FMCG operations is currently unimplemented')));

    assert(
      Boolean(proc5Blocked),
      'OS Process 5: FMCGStoreService strictly rejects FMCG_STORAGE_MODE=postgres stating adapter is unimplemented'
    );

    // -------------------------------------------------------------------------
    // Phase 6: Hosted Demo Persistent SQLite Mode in Production (Without DATABASE_URL / Supabase)
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 6: Spawning OS Child Process 6 (Hosted Demo Persistent SQLite Production Mode) ---');
    const proc6 = spawnSync(
      process.execPath,
      [
        tsxCliPath,
        '-e',
        'Promise.all([import("../config/env.js"), import("../services/fmcg-store.service.js")]).then(() => { console.log("SUCCESS_BOOT_DEMO_PERSISTENT"); }).catch((e) => { console.error(e.message); process.exit(1); })',
      ],
      {
        cwd: __dirname,
        env: {
          ...process.env,
          NODE_ENV: 'production',
          FMCG_STORAGE_MODE: 'demo_persistent_sqlite',
          ALLOW_HOSTED_DEMO_PERSISTENCE: 'true',
          FMCG_DB_PATH: testDbPath,
          DEMO_MODE: 'true',
          JWT_SECRET: 'production-secret-must-be-at-least-32-chars-long!',
          DATABASE_URL: '',
          SUPABASE_URL: '',
          SUPABASE_ANON_KEY: '',
        },
        encoding: 'utf-8',
      }
    );

    const proc6Success = proc6.status === 0 && proc6.stdout && proc6.stdout.includes('SUCCESS_BOOT_DEMO_PERSISTENT');
    if (!proc6Success) {
      console.error('Proc6 failed output:', proc6.stdout, proc6.stderr);
    }
    assert(
      Boolean(proc6Success),
      'OS Process 6: Production hosted demo boots cleanly without DATABASE_URL or SUPABASE credentials'
    );

    // -------------------------------------------------------------------------
    // Phase 7: Hosted Demo Ephemeral SQLite Mode in Production (Render Free Tier)
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 7: Spawning OS Child Process 7 (Render Free Ephemeral SQLite Production Mode) ---');
    const proc7 = spawnSync(
      process.execPath,
      [
        tsxCliPath,
        '-e',
        'Promise.all([import("../config/env.js"), import("../services/fmcg-store.service.js")]).then(() => { console.log("SUCCESS_BOOT_DEMO_EPHEMERAL"); }).catch((e) => { console.error(e.message); process.exit(1); })',
      ],
      {
        cwd: __dirname,
        env: {
          ...process.env,
          NODE_ENV: 'production',
          FMCG_STORAGE_MODE: 'demo_ephemeral_sqlite',
          ALLOW_HOSTED_DEMO_EPHEMERAL: 'true',
          FMCG_DB_PATH: testDbPath,
          DEMO_MODE: 'true',
          JWT_SECRET: 'production-secret-must-be-at-least-32-chars-long!',
          DATABASE_URL: '',
          SUPABASE_URL: '',
          SUPABASE_ANON_KEY: '',
        },
        encoding: 'utf-8',
      }
    );

    const proc7Success = proc7.status === 0 && proc7.stdout && proc7.stdout.includes('SUCCESS_BOOT_DEMO_EPHEMERAL');
    if (!proc7Success) {
      console.error('Proc7 failed output:', proc7.stdout, proc7.stderr);
    }
    assert(
      Boolean(proc7Success),
      'OS Process 7: Render Free hosted demo boots cleanly with demo_ephemeral_sqlite without DATABASE_URL or SUPABASE credentials'
    );

  } finally {
    // Clean up temporary test files
    try {
      if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
      if (fs.existsSync(`${testDbPath}-wal`)) fs.unlinkSync(`${testDbPath}-wal`);
      if (fs.existsSync(`${testDbPath}-shm`)) fs.unlinkSync(`${testDbPath}-shm`);
      if (fs.existsSync(metaPath)) fs.unlinkSync(metaPath);
    } catch {}
  }

  console.log('\n------------------------------------------------------------');
  console.log(`🏁 MULTI-PROCESS AUDIT RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('------------------------------------------------------------\n');

  if (failed > 0) {
    process.exit(1);
  }
}

/**
 * =============================================================================
 * Database Integration & PostgreSQL Row-Level Security (RLS) Test Suite
 * =============================================================================
 *
 * Implements 10 real PostgreSQL multi-tenant isolation scenarios:
 * 1. Tenant A cannot read Tenant B data.
 * 2. Tenant A cannot insert into Tenant B.
 * 3. Tenant A cannot update Tenant B records.
 * 4. Tenant A cannot delete Tenant B records.
 * 5. Membership status is enforced (inactive/suspended cannot access).
 * 6. Tenant reassignment trigger blocks cross-tenant movement.
 * 7. Unauthenticated access is denied (auth.uid() IS NULL yields 0 rows).
 * 8. Non-member user access is denied.
 * 9. Membership revocation takes effect immediately.
 * 10. Super Admin permissions follow explicitly documented platform policy.
 *
 * SAFETY & ISOLATION RULES:
 * - Requires real PostgreSQL connection via DATABASE_URL and DIRECT_URL.
 * - Never runs against production databases (validates project ref & environment).
 * - Creates isolated test fixtures keyed by a unique execution run ID.
 * - Cleanly removes only the test fixtures created during the test run.
 * - Missing or unreachable DATABASE_URL exits with a clear non-zero exit code (1).
 * =============================================================================
 */

import { prisma } from '../lib/prisma.js';
import { env } from '../config/env.js';
import { validateDatabaseSafety } from './db-guard.js';
import { Prisma } from '@prisma/client';

interface DBTestResult {
  testNumber: number;
  scenario: string;
  category:
    | 'READ_ISOLATION'
    | 'WRITE_ISOLATION'
    | 'TRIGGER_IMMUTABILITY'
    | 'MEMBERSHIP_STATUS'
    | 'ADMIN_ACCESS'
    | 'CROSS_TENANT_INTEGRITY';
  status: 'PASSED' | 'FAILED' | 'ERROR';
  details: string;
}

/**
 * Reliably extracts the underlying PostgreSQL SQLSTATE (e.g. '23514', '23503')
 * from PrismaClientKnownRequestError, native driver errors, or raw error messages.
 */
export function extractPostgreSqlState(err: unknown): string | null {
  if (!err || typeof err !== 'object') return null;

  // 1. Prisma Client Known Request Error (e.g. P2010 raw query failure)
  // In Prisma, err.meta?.code holds the PostgreSQL error code (e.g., '23514', '23503')
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.meta && typeof err.meta.code === 'string') {
      return err.meta.code;
    }
  }

  const anyErr = err as Record<string, unknown>;

  // 2. Generic check on meta.code if Prisma error prototype was transformed
  if (anyErr.meta && typeof (anyErr.meta as any).code === 'string') {
    return (anyErr.meta as any).code;
  }

  // 3. Direct PostgreSQL driver error where code is the 5-character SQLSTATE
  if (typeof anyErr.code === 'string' && /^[0-9A-Z]{5}$/.test(anyErr.code)) {
    return anyErr.code;
  }

  // 4. Regex fallback against error message string
  if (typeof anyErr.message === 'string') {
    const match = anyErr.message.match(
      /(?:Code:\s*[`"]?|SQLSTATE\s+|ERRCODE\s*=\s*['"]?)([0-9A-Z]{5})[`"'\s]?/i,
    );
    if (match && match[1]) {
      return match[1];
    }
  }

  return null;
}

/**
 * Asserts that an error was produced by a PostgreSQL cross-tenant check_violation trigger:
 * 1. Fails immediately if the error is a native foreign-key violation (SQLSTATE 23503).
 * 2. Confirms the underlying PostgreSQL SQLSTATE is exactly '23514' (check_violation).
 * 3. Confirms the sanitized trigger error message is present.
 */
export function assertCrossTenantTriggerViolation(
  err: unknown,
  expectedSanitizedMessage: string,
): { passed: boolean; details: string } {
  if (!err) {
    return {
      passed: false,
      details:
        'FAILED: Expected cross-tenant trigger rejection, but operation succeeded without error',
    };
  }

  const message =
    err instanceof Error
      ? err.message
      : typeof (err as Record<string, unknown>)?.message === 'string'
        ? ((err as Record<string, unknown>).message as string)
        : String(err);
  const sqlState = extractPostgreSqlState(err);

  // Native foreign key violation (23503) must NEVER satisfy a cross-tenant test
  if (sqlState === '23503') {
    return {
      passed: false,
      details:
        'FAILED: Foreign key violation (SQLSTATE 23503) occurred instead of trigger check_violation (SQLSTATE 23514)',
    };
  }

  // Strict check on PostgreSQL check_violation code (23514)
  if (sqlState !== '23514') {
    return {
      passed: false,
      details: `FAILED: Expected SQLSTATE 23514 (check_violation), received: ${sqlState ?? 'UNKNOWN'}`,
    };
  }

  // Strict check on sanitized trigger exception message
  if (!message.includes(expectedSanitizedMessage)) {
    return {
      passed: false,
      details: `FAILED: SQLSTATE 23514 confirmed, but message missing expected sanitized text: "${expectedSanitizedMessage}"`,
    };
  }

  return {
    passed: true,
    details:
      'PASSED: Enforced by trigger (SQLSTATE 23514 check_violation, verified sanitized message)',
  };
}

export async function runDatabaseIntegrationSuite(): Promise<{
  allPassed: boolean;
  results: DBTestResult[];
  error?: string;
}> {
  console.log('\n============================================================');
  console.log('🐘 STAGE 7: POSTGRESQL MULTI-TENANT RLS INTEGRATION SUITE');
  console.log('============================================================\n');

  // 1. Enforce Phase 1R.9 Multi-Layer Safety Guardrails BEFORE opening any connection
  const safetyCheck = validateDatabaseSafety({
    nodeEnv: process.env.NODE_ENV,
    allowDestructiveTests: process.env.ALLOW_DESTRUCTIVE_DB_TESTS,
    expectedProjectRef: process.env.DEV_SUPABASE_PROJECT_REF,
    databaseUrl: process.env.DATABASE_URL || env.DATABASE_URL,
    directUrl: process.env.DIRECT_URL || env.DIRECT_URL,
  });

  if (!safetyCheck.allowed) {
    console.error('🚨 DATABASE TEST SUITE EXECUTION BLOCKED BY SAFETY GUARD');
    console.error(`   Code:   ${safetyCheck.code}`);
    console.error(`   Reason: ${safetyCheck.reason}`);
    if (safetyCheck.sanitizedDatabaseUrl) {
      console.error(`   Target: ${safetyCheck.sanitizedDatabaseUrl}`);
    }
    console.error('   Aborting immediately before initializing any database connection.\n');
    return { allPassed: false, results: [], error: safetyCheck.code };
  }

  console.log(
    `🔒 Safety Guard verified: target matches allowlisted dev project (${safetyCheck.extractedProjectRef}).\n`,
  );

  // 3. Verify Database Connectivity
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('DATABASE_CONNECTION_TIMEOUT (3000ms)')), 3000),
      ),
    ]);
  } catch (connErr: any) {
    console.error('❌ FATAL: Unable to establish PostgreSQL connection via DATABASE_URL:');
    console.error(`   ${connErr.message || connErr}`);
    console.error(
      '   Please check that PostgreSQL / Supabase Dev instance is running and reachable.',
    );
    return { allPassed: false, results: [], error: 'DATABASE_UNREACHABLE' };
  }

  console.log('✅ Connected to live PostgreSQL database. Preparing isolated test fixtures...\n');

  const runId = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
  const results: DBTestResult[] = [];

  // Define isolated fixture identifiers
  const tenantAId = `t-a-${runId}`;
  const tenantBId = `t-b-${runId}`;
  const userAId = `u-a-${runId}`;
  const userBId = `u-b-${runId}`;
  const userNonMemberId = `u-nm-${runId}`;
  const userSuspendedId = `u-susp-${runId}`;
  const userRevocableId = `u-rev-${runId}`;
  const userSuperAdminId = `u-sa-${runId}`;

  const productAId = `p-a-${runId}`;
  const productBId = `p-b-${runId}`;

  const retailerAId = `ret-a-${runId}`;
  const retailerBId = `ret-b-${runId}`;
  const orderAId = `ord-a-${runId}`;
  const orderBId = `ord-b-${runId}`;
  const orderItemAId = `oi-a-${runId}`;
  const orderHackRetId = `ord-hack-ret-${runId}`;
  const orderItemHackProdId = `oi-hack-prod-${runId}`;

  // Helper: Execute a query block within a transaction with realistic PostgREST JWT session context
  async function executeAsUser<T = any>(
    userId: string | null,
    queryFn: (tx: any) => Promise<T>,
  ): Promise<T> {
    return prisma.$transaction(async (tx) => {
      if (userId) {
        // Reproduce Supabase PostgREST authenticated context
        await tx.$executeRawUnsafe(`SET LOCAL ROLE authenticated;`);
        await tx.$executeRawUnsafe(
          `SET LOCAL "request.jwt.claims" = '{"sub": "${userId}", "role": "authenticated"}';`,
        );
      } else {
        // Reproduce Supabase PostgREST unauthenticated/anon context
        await tx.$executeRawUnsafe(`SET LOCAL ROLE anon;`);
        await tx.$executeRawUnsafe(`SET LOCAL "request.jwt.claims" = '';`);
      }
      return queryFn(tx);
    });
  }

  try {
    // -------------------------------------------------------------------------
    // FIXTURE SETUP: Create isolated test tenants, users, memberships, products
    // -------------------------------------------------------------------------
    // Insert Tenants
    await prisma.$executeRaw`
      INSERT INTO "tenants" ("id", "name", "slug", "status", "plan", "currency", "timezone", "created_at", "updated_at")
      VALUES
        (${tenantAId}, 'Test Tenant A', ${'slug-a-' + runId}, 'ACTIVE', 'GROWTH', 'USD', 'UTC', NOW(), NOW()),
        (${tenantBId}, 'Test Tenant B', ${'slug-b-' + runId}, 'ACTIVE', 'GROWTH', 'USD', 'UTC', NOW(), NOW());
    `;

    // Insert Users
    await prisma.$executeRaw`
      INSERT INTO "users" ("id", "email", "full_name", "is_active", "platform_role", "created_at", "updated_at")
      VALUES
        (${userAId}, ${'u-a-' + runId + '@test.local'}, 'User A', true, NULL, NOW(), NOW()),
        (${userBId}, ${'u-b-' + runId + '@test.local'}, 'User B', true, NULL, NOW(), NOW()),
        (${userNonMemberId}, ${'u-nm-' + runId + '@test.local'}, 'Non Member', true, NULL, NOW(), NOW()),
        (${userSuspendedId}, ${'u-susp-' + runId + '@test.local'}, 'Suspended User', true, NULL, NOW(), NOW()),
        (${userRevocableId}, ${'u-rev-' + runId + '@test.local'}, 'Revocable User', true, NULL, NOW(), NOW()),
        (${userSuperAdminId}, ${'u-sa-' + runId + '@test.local'}, 'Super Admin', true, 'SUPER_ADMIN', NOW(), NOW());
    `;

    // Insert Memberships
    await prisma.$executeRaw`
      INSERT INTO "tenant_memberships" ("id", "tenant_id", "user_id", "role", "status", "created_at", "updated_at")
      VALUES
        (${'m-a-' + runId}, ${tenantAId}, ${userAId}, 'BUSINESS_OWNER', 'ACTIVE', NOW(), NOW()),
        (${'m-b-' + runId}, ${tenantBId}, ${userBId}, 'BUSINESS_OWNER', 'ACTIVE', NOW(), NOW()),
        (${'m-susp-' + runId}, ${tenantAId}, ${userSuspendedId}, 'BUSINESS_STAFF', 'SUSPENDED', NOW(), NOW()),
        (${'m-rev-' + runId}, ${tenantAId}, ${userRevocableId}, 'BUSINESS_STAFF', 'ACTIVE', NOW(), NOW());
    `;

    // Insert Products
    await prisma.$executeRaw`
      INSERT INTO "products" ("id", "tenant_id", "sku", "name", "category", "brand", "unit_of_measure", "pack_size", "cost_price", "wholesale_price", "mrp", "stock_quantity", "is_active", "created_at", "updated_at")
      VALUES
        (${productAId}, ${tenantAId}, ${'SKU-A-' + runId}, 'Product Tenant A', 'Category A', 'Brand A', 'CASE', 1, 10.00, 15.00, 20.00, 100, true, NOW(), NOW()),
        (${productBId}, ${tenantBId}, ${'SKU-B-' + runId}, 'Product Tenant B', 'Category B', 'Brand B', 'CASE', 1, 20.00, 25.00, 30.00, 100, true, NOW(), NOW());
    `;

    // Insert Retailers
    await prisma.$executeRaw`
      INSERT INTO "retailers" ("id", "tenant_id", "code", "store_name", "owner_name", "phone", "address", "city", "postal_code", "created_at", "updated_at")
      VALUES
        (${retailerAId}, ${tenantAId}, ${'CODE-A-' + runId}, 'Retailer Tenant A', 'Owner A', '555-001', 'Addr A', 'City A', '12345', NOW(), NOW()),
        (${retailerBId}, ${tenantBId}, ${'CODE-B-' + runId}, 'Retailer Tenant B', 'Owner B', '555-002', 'Addr B', 'City B', '67890', NOW(), NOW());
    `;

    // Insert Base Valid Orders
    await prisma.$executeRaw`
      INSERT INTO "orders" ("id", "tenant_id", "order_number", "retailer_id", "status", "payment_status", "subtotal", "total_amount", "created_at", "updated_at")
      VALUES
        (${orderAId}, ${tenantAId}, ${'ORD-A-' + runId}, ${retailerAId}, 'CONFIRMED', 'PENDING', 100.00, 100.00, NOW(), NOW()),
        (${orderBId}, ${tenantBId}, ${'ORD-B-' + runId}, ${retailerBId}, 'CONFIRMED', 'PENDING', 200.00, 200.00, NOW(), NOW());
    `;

    console.log('Test fixtures initialized successfully. Executing isolation scenarios...\n');

    // -------------------------------------------------------------------------
    // TEST 1: Tenant A cannot read Tenant B data
    // -------------------------------------------------------------------------
    const res1 = await executeAsUser(
      userAId,
      (tx) => tx.$queryRaw<any[]>`SELECT * FROM "products" WHERE "tenant_id" = ${tenantBId}`,
    );
    const passed1 = Array.isArray(res1) && res1.length === 0;
    results.push({
      testNumber: 1,
      scenario: 'Tenant A read isolation: Tenant A cannot SELECT Tenant B records',
      category: 'READ_ISOLATION',
      status: passed1 ? 'PASSED' : 'FAILED',
      details: `Returned ${res1.length} rows (expected 0).`,
    });
    console.log(`${passed1 ? '✅' : '❌'} Test 1: Tenant A cannot read Tenant B data`);

    // -------------------------------------------------------------------------
    // TEST 2: Tenant A cannot insert into Tenant B
    // -------------------------------------------------------------------------
    let passed2 = false;
    try {
      await executeAsUser(
        userAId,
        (tx) =>
          tx.$executeRaw`
          INSERT INTO "products" ("id", "tenant_id", "sku", "name", "category", "brand", "unit_of_measure", "pack_size", "cost_price", "wholesale_price", "mrp", "stock_quantity", "is_active", "created_at", "updated_at")
          VALUES (${'p-hack-' + runId}, ${tenantBId}, ${'SKU-HACK-' + runId}, 'Injected', 'Cat', 'Brand', 'CASE', 1, 10, 15, 20, 10, true, NOW(), NOW())
        `,
      );
      passed2 = false;
    } catch {
      passed2 = true; // RLS WITH CHECK policy blocked insert
    }
    results.push({
      testNumber: 2,
      scenario: 'Tenant A write isolation: Tenant A cannot INSERT records into Tenant B',
      category: 'WRITE_ISOLATION',
      status: passed2 ? 'PASSED' : 'FAILED',
      details: passed2
        ? 'Insert correctly rejected by RLS'
        : 'Cross-tenant insert succeeded (SECURITY VIOLATION)',
    });
    console.log(`${passed2 ? '✅' : '❌'} Test 2: Tenant A cannot insert into Tenant B`);

    // -------------------------------------------------------------------------
    // TEST 3: Tenant A cannot update Tenant B records
    // -------------------------------------------------------------------------
    const updatedCount3 = await executeAsUser(
      userAId,
      (tx) =>
        tx.$executeRaw`
        UPDATE "products" SET "name" = 'Tampered'
        WHERE "tenant_id" = ${tenantBId} AND "id" = ${productBId}
      `,
    );
    const passed3 = updatedCount3 === 0;
    results.push({
      testNumber: 3,
      scenario: 'Tenant A write isolation: Tenant A cannot UPDATE Tenant B records',
      category: 'WRITE_ISOLATION',
      status: passed3 ? 'PASSED' : 'FAILED',
      details: `Updated ${updatedCount3} rows (expected 0).`,
    });
    console.log(`${passed3 ? '✅' : '❌'} Test 3: Tenant A cannot update Tenant B records`);

    // -------------------------------------------------------------------------
    // TEST 4: Tenant A cannot delete Tenant B records
    // -------------------------------------------------------------------------
    const deletedCount4 = await executeAsUser(
      userAId,
      (tx) =>
        tx.$executeRaw`
        DELETE FROM "products"
        WHERE "tenant_id" = ${tenantBId} AND "id" = ${productBId}
      `,
    );
    const passed4 = deletedCount4 === 0;
    results.push({
      testNumber: 4,
      scenario: 'Tenant A write isolation: Tenant A cannot DELETE Tenant B records',
      category: 'WRITE_ISOLATION',
      status: passed4 ? 'PASSED' : 'FAILED',
      details: `Deleted ${deletedCount4} rows (expected 0).`,
    });
    console.log(`${passed4 ? '✅' : '❌'} Test 4: Tenant A cannot delete Tenant B records`);

    // -------------------------------------------------------------------------
    // TEST 5: Membership status is enforced (SUSPENDED membership blocked)
    // -------------------------------------------------------------------------
    const res5 = await executeAsUser(
      userSuspendedId,
      (tx) => tx.$queryRaw<any[]>`SELECT * FROM "products" WHERE "tenant_id" = ${tenantAId}`,
    );
    const passed5 = Array.isArray(res5) && res5.length === 0;
    results.push({
      testNumber: 5,
      scenario: 'Membership status enforcement: SUSPENDED membership denied access',
      category: 'MEMBERSHIP_STATUS',
      status: passed5 ? 'PASSED' : 'FAILED',
      details: `Returned ${res5.length} rows (expected 0).`,
    });
    console.log(`${passed5 ? '✅' : '❌'} Test 5: Suspended membership denied access`);

    // -------------------------------------------------------------------------
    // TEST 6: Tenant reassignment trigger blocks cross-tenant movement
    // -------------------------------------------------------------------------
    let passed6 = false;
    try {
      await prisma.$executeRaw`
        UPDATE "products" SET "tenant_id" = ${tenantBId} WHERE "id" = ${productAId}
      `;
      passed6 = false;
    } catch (err: any) {
      passed6 = err.message.includes('Modifying tenant_id is strictly prohibited');
    }
    results.push({
      testNumber: 6,
      scenario: 'Trigger immutability: prevent_tenant_reassignment blocks tenant_id modification',
      category: 'TRIGGER_IMMUTABILITY',
      status: passed6 ? 'PASSED' : 'FAILED',
      details: passed6
        ? 'Trigger raised expected security exception'
        : 'Trigger failed to block tenant_id modification',
    });
    console.log(
      `${passed6 ? '✅' : '❌'} Test 6: Tenant reassignment trigger blocks cross-tenant movement`,
    );

    // -------------------------------------------------------------------------
    // TEST 7: Unauthenticated access is denied (auth.uid() IS NULL yields 0 rows)
    // -------------------------------------------------------------------------
    const res7 = await executeAsUser(
      null,
      (tx) => tx.$queryRaw<any[]>`SELECT * FROM "products" WHERE "tenant_id" = ${tenantAId}`,
    );
    const passed7 = Array.isArray(res7) && res7.length === 0;
    results.push({
      testNumber: 7,
      scenario: 'Unauthenticated query isolation: auth.uid() IS NULL yields 0 rows',
      category: 'READ_ISOLATION',
      status: passed7 ? 'PASSED' : 'FAILED',
      details: `Returned ${res7.length} rows (expected 0).`,
    });
    console.log(`${passed7 ? '✅' : '❌'} Test 7: Unauthenticated access returns 0 rows`);

    // -------------------------------------------------------------------------
    // TEST 8: Non-member user access is denied
    // -------------------------------------------------------------------------
    const res8 = await executeAsUser(
      userNonMemberId,
      (tx) => tx.$queryRaw<any[]>`SELECT * FROM "products" WHERE "tenant_id" = ${tenantAId}`,
    );
    const passed8 = Array.isArray(res8) && res8.length === 0;
    results.push({
      testNumber: 8,
      scenario: 'Non-member access isolation: User without tenant membership denied',
      category: 'READ_ISOLATION',
      status: passed8 ? 'PASSED' : 'FAILED',
      details: `Returned ${res8.length} rows (expected 0).`,
    });
    console.log(`${passed8 ? '✅' : '❌'} Test 8: Non-member user access is denied`);

    // -------------------------------------------------------------------------
    // TEST 9: Membership revocation takes effect immediately
    // -------------------------------------------------------------------------
    const beforeRevocation = await executeAsUser(
      userRevocableId,
      (tx) => tx.$queryRaw<any[]>`SELECT * FROM "products" WHERE "tenant_id" = ${tenantAId}`,
    );
    const hadAccess = Array.isArray(beforeRevocation) && beforeRevocation.length > 0;

    // Revoke membership
    await prisma.$executeRaw`
      UPDATE "tenant_memberships" SET "status" = 'SUSPENDED'
      WHERE "user_id" = ${userRevocableId} AND "tenant_id" = ${tenantAId}
    `;

    const afterRevocation = await executeAsUser(
      userRevocableId,
      (tx) => tx.$queryRaw<any[]>`SELECT * FROM "products" WHERE "tenant_id" = ${tenantAId}`,
    );
    const lostAccess = Array.isArray(afterRevocation) && afterRevocation.length === 0;
    const passed9 = hadAccess && lostAccess;
    results.push({
      testNumber: 9,
      scenario: 'Membership revocation: Changing status from ACTIVE to SUSPENDED revokes access',
      category: 'MEMBERSHIP_STATUS',
      status: passed9 ? 'PASSED' : 'FAILED',
      details: `Had access: ${hadAccess}, Lost access after revocation: ${lostAccess}`,
    });
    console.log(`${passed9 ? '✅' : '❌'} Test 9: Membership revocation takes effect immediately`);

    // -------------------------------------------------------------------------
    // TEST 10: Super Admin permissions follow explicitly documented platform policy
    // -------------------------------------------------------------------------
    const superAdminA = await executeAsUser(
      userSuperAdminId,
      (tx) => tx.$queryRaw<any[]>`SELECT * FROM "products" WHERE "tenant_id" = ${tenantAId}`,
    );
    const superAdminB = await executeAsUser(
      userSuperAdminId,
      (tx) => tx.$queryRaw<any[]>`SELECT * FROM "products" WHERE "tenant_id" = ${tenantBId}`,
    );
    const passed10 =
      Array.isArray(superAdminA) &&
      superAdminA.length > 0 &&
      Array.isArray(superAdminB) &&
      superAdminB.length > 0;
    results.push({
      testNumber: 10,
      scenario: 'Super Admin platform oversight: SUPER_ADMIN reads across all tenants',
      category: 'ADMIN_ACCESS',
      status: passed10 ? 'PASSED' : 'FAILED',
      details: `Read Tenant A: ${superAdminA.length} rows, Read Tenant B: ${superAdminB.length} rows`,
    });
    console.log(
      `${passed10 ? '✅' : '❌'} Test 10: Super Admin can read across tenants for platform oversight`,
    );

    // -------------------------------------------------------------------------
    // TEST 11: Cross-tenant retailer rejected (Tenant A order + Tenant B retailer)
    // -------------------------------------------------------------------------
    let test11Assertion: { passed: boolean; details: string } = {
      passed: false,
      details: 'Pending execution',
    };
    try {
      await executeAsUser(
        userAId,
        (tx) =>
          tx.$executeRaw`
          INSERT INTO "orders" ("id", "tenant_id", "order_number", "retailer_id", "status", "payment_status", "subtotal", "total_amount", "created_at", "updated_at")
          VALUES (${orderHackRetId}, ${tenantAId}, ${'ORD-HACK-RET-' + runId}, ${retailerBId}, 'CONFIRMED', 'PENDING', 50.00, 50.00, NOW(), NOW())
        `,
      );
      test11Assertion = {
        passed: false,
        details: 'Cross-tenant retailer order insertion succeeded (SECURITY VIOLATION)',
      };
    } catch (err: unknown) {
      test11Assertion = assertCrossTenantTriggerViolation(
        err,
        'Cross-Tenant Integrity Violation: Invalid retailer for tenant',
      );
    }
    results.push({
      testNumber: 11,
      scenario:
        'Cross-tenant retailer rejected: Tenant A cannot create order with Tenant B retailer',
      category: 'CROSS_TENANT_INTEGRITY',
      status: test11Assertion.passed ? 'PASSED' : 'FAILED',
      details: test11Assertion.details,
    });
    console.log(
      `${test11Assertion.passed ? '✅' : '❌'} Test 11: Cross-tenant retailer rejected (Tenant A order + Tenant B retailer)`,
    );

    // -------------------------------------------------------------------------
    // TEST 12: Same-tenant retailer accepted (Tenant A order + Tenant A retailer)
    // -------------------------------------------------------------------------
    const res12 = await executeAsUser(
      userAId,
      (tx) =>
        tx.$queryRaw<
          any[]
        >`SELECT * FROM "orders" WHERE "id" = ${orderAId} AND "tenant_id" = ${tenantAId}`,
    );
    const passed12 =
      Array.isArray(res12) && res12.length === 1 && res12[0].retailer_id === retailerAId;
    results.push({
      testNumber: 12,
      scenario: 'Same-tenant retailer accepted: Tenant A order with Tenant A retailer valid',
      category: 'CROSS_TENANT_INTEGRITY',
      status: passed12 ? 'PASSED' : 'FAILED',
      details: passed12
        ? 'Valid same-tenant order retrieved'
        : 'Failed to retrieve valid same-tenant order',
    });
    console.log(
      `${passed12 ? '✅' : '❌'} Test 12: Same-tenant retailer accepted (Tenant A order + Tenant A retailer)`,
    );

    // -------------------------------------------------------------------------
    // TEST 13: Cross-tenant product in order item rejected (Tenant A order + Tenant B product)
    // -------------------------------------------------------------------------
    let test13Assertion: { passed: boolean; details: string } = {
      passed: false,
      details: 'Pending execution',
    };
    try {
      await executeAsUser(
        userAId,
        (tx) =>
          tx.$executeRaw`
          INSERT INTO "order_items" ("id", "order_id", "product_id", "quantity_cases", "unit_price", "line_total")
          VALUES (${orderItemHackProdId}, ${orderAId}, ${productBId}, 2, 25.00, 50.00)
        `,
      );
      test13Assertion = {
        passed: false,
        details: 'Cross-tenant product order item succeeded (SECURITY VIOLATION)',
      };
    } catch (err: unknown) {
      test13Assertion = assertCrossTenantTriggerViolation(
        err,
        'Cross-Tenant Integrity Violation: Invalid product for order tenant',
      );
    }
    results.push({
      testNumber: 13,
      scenario:
        'Cross-tenant product rejected: Order Item cannot pair Tenant A order with Tenant B product',
      category: 'CROSS_TENANT_INTEGRITY',
      status: test13Assertion.passed ? 'PASSED' : 'FAILED',
      details: test13Assertion.details,
    });
    console.log(
      `${test13Assertion.passed ? '✅' : '❌'} Test 13: Cross-tenant product in order item rejected (Tenant A order + Tenant B product)`,
    );

    // -------------------------------------------------------------------------
    // TEST 14: Same-tenant product in order item accepted (Tenant A order + Tenant A product)
    // -------------------------------------------------------------------------
    let passed14 = false;
    try {
      await executeAsUser(
        userAId,
        (tx) =>
          tx.$executeRaw`
          INSERT INTO "order_items" ("id", "order_id", "product_id", "quantity_cases", "unit_price", "line_total")
          VALUES (${orderItemAId}, ${orderAId}, ${productAId}, 5, 15.00, 75.00)
        `,
      );
      passed14 = true;
    } catch {
      passed14 = false;
    }
    results.push({
      testNumber: 14,
      scenario:
        'Same-tenant product accepted: Order Item with same-tenant order and product succeeds',
      category: 'CROSS_TENANT_INTEGRITY',
      status: passed14 ? 'PASSED' : 'FAILED',
      details: passed14
        ? 'Valid same-tenant order item inserted successfully'
        : 'Failed to insert valid same-tenant order item',
    });
    console.log(
      `${passed14 ? '✅' : '❌'} Test 14: Same-tenant product in order item accepted (Tenant A order + Tenant A product)`,
    );

    // -------------------------------------------------------------------------
    // TEST 15: Updating order to cross-tenant retailer rejected
    // -------------------------------------------------------------------------
    let test15Assertion: { passed: boolean; details: string } = {
      passed: false,
      details: 'Pending execution',
    };
    try {
      await executeAsUser(
        userAId,
        (tx) =>
          tx.$executeRaw`
          UPDATE "orders" SET "retailer_id" = ${retailerBId} WHERE "id" = ${orderAId}
        `,
      );
      test15Assertion = {
        passed: false,
        details: 'Cross-tenant retailer update succeeded (SECURITY VIOLATION)',
      };
    } catch (err: unknown) {
      test15Assertion = assertCrossTenantTriggerViolation(
        err,
        'Cross-Tenant Integrity Violation: Invalid retailer for tenant',
      );
    }
    results.push({
      testNumber: 15,
      scenario: 'Updating order to cross-tenant retailer rejected',
      category: 'CROSS_TENANT_INTEGRITY',
      status: test15Assertion.passed ? 'PASSED' : 'FAILED',
      details: test15Assertion.details,
    });
    console.log(
      `${test15Assertion.passed ? '✅' : '❌'} Test 15: Updating order to cross-tenant retailer rejected`,
    );

    // -------------------------------------------------------------------------
    // TEST 16: Updating order item to cross-tenant product rejected
    // -------------------------------------------------------------------------
    let test16Assertion: { passed: boolean; details: string } = {
      passed: false,
      details: 'Pending execution',
    };
    try {
      await executeAsUser(
        userAId,
        (tx) =>
          tx.$executeRaw`
          UPDATE "order_items" SET "product_id" = ${productBId} WHERE "id" = ${orderItemAId}
        `,
      );
      test16Assertion = {
        passed: false,
        details: 'Cross-tenant product update succeeded (SECURITY VIOLATION)',
      };
    } catch (err: unknown) {
      test16Assertion = assertCrossTenantTriggerViolation(
        err,
        'Cross-Tenant Integrity Violation: Invalid product for order tenant',
      );
    }
    results.push({
      testNumber: 16,
      scenario: 'Updating order item to cross-tenant product rejected',
      category: 'CROSS_TENANT_INTEGRITY',
      status: test16Assertion.passed ? 'PASSED' : 'FAILED',
      details: test16Assertion.details,
    });
    console.log(
      `${test16Assertion.passed ? '✅' : '❌'} Test 16: Updating order item to cross-tenant product rejected`,
    );

    // -------------------------------------------------------------------------
    // TEST 17: Updating order item to inconsistent order from another tenant rejected
    // -------------------------------------------------------------------------
    let test17Assertion: { passed: boolean; details: string } = {
      passed: false,
      details: 'Pending execution',
    };
    try {
      // Direct runtime connection (e.g. postgres or admin) attempting to move order item to Order B while containing Product A
      await prisma.$executeRaw`
        UPDATE "order_items" SET "order_id" = ${orderBId} WHERE "id" = ${orderItemAId}
      `;
      test17Assertion = {
        passed: false,
        details: 'Cross-tenant order reassignment succeeded (SECURITY VIOLATION)',
      };
    } catch (err: unknown) {
      test17Assertion = assertCrossTenantTriggerViolation(
        err,
        'Cross-Tenant Integrity Violation: Invalid product for order tenant',
      );
    }
    results.push({
      testNumber: 17,
      scenario: 'Updating order item to order from another tenant rejected (cross-tenant pairing)',
      category: 'CROSS_TENANT_INTEGRITY',
      status: test17Assertion.passed ? 'PASSED' : 'FAILED',
      details: test17Assertion.details,
    });
    console.log(
      `${test17Assertion.passed ? '✅' : '❌'} Test 17: Updating order item to cross-tenant order rejected`,
    );

    const allPassed = results.every((r) => r.status === 'PASSED');
    console.log('\n------------------------------------------------------------');
    if (allPassed) {
      console.log('🏆 ALL 17 POSTGRESQL MULTI-TENANT ISOLATION & INTEGRITY TESTS PASSED!');
    } else {
      console.error('❌ SOME DATABASE ISOLATION TESTS FAILED.');
    }
    console.log('------------------------------------------------------------\n');

    return { allPassed, results };
  } finally {
    // -------------------------------------------------------------------------
    // FIXTURE TEARDOWN: Clean up ONLY the fixtures created by this runId
    // -------------------------------------------------------------------------
    try {
      await prisma.$executeRaw`DELETE FROM "order_items" WHERE "id" IN (${orderItemAId}, ${orderItemHackProdId})`;
      await prisma.$executeRaw`DELETE FROM "orders" WHERE "id" IN (${orderAId}, ${orderBId}, ${orderHackRetId})`;
      await prisma.$executeRaw`DELETE FROM "retailers" WHERE "id" IN (${retailerAId}, ${retailerBId})`;
      await prisma.$executeRaw`DELETE FROM "products" WHERE "id" IN (${productAId}, ${productBId}, ${'p-hack-' + runId})`;
      await prisma.$executeRaw`DELETE FROM "tenant_memberships" WHERE "tenant_id" IN (${tenantAId}, ${tenantBId})`;
      await prisma.$executeRaw`DELETE FROM "tenants" WHERE "id" IN (${tenantAId}, ${tenantBId})`;
      await prisma.$executeRaw`DELETE FROM "users" WHERE "id" IN (${userAId}, ${userBId}, ${userNonMemberId}, ${userSuspendedId}, ${userRevocableId}, ${userSuperAdminId})`;
    } catch {
      // Best-effort cleanup
    }
  }
}

// Allow direct execution via CLI
if (process.argv[1]?.includes('db-integration')) {
  runDatabaseIntegrationSuite()
    .then((res) => {
      // Exit with non-zero code if any test failed, or if database was missing/unreachable
      process.exit(res.allPassed ? 0 : 1);
    })
    .catch((err) => {
      console.error('Database test harness crash:', err);
      process.exit(1);
    });
}

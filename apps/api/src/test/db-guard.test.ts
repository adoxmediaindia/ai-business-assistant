/**
 * =============================================================================
 * Database Safety Guard Unit & Isolation Test Suite (Phase 1R.9)
 * =============================================================================
 *
 * Verifies that the multi-layered database safety guard prevents connections
 * to unauthorized, production, or mismatched databases before any socket
 * or Prisma query is initialized.
 *
 * TEST MATRIX:
 * 1. Missing approval flag (ALLOW_DESTRUCTIVE_DB_TESTS undefined/empty) -> REJECTED
 * 2. Approval flag set to false (ALLOW_DESTRUCTIVE_DB_TESTS='false') -> REJECTED
 * 3. Missing project reference (DEV_SUPABASE_PROJECT_REF undefined/empty) -> REJECTED
 * 4. Malformed project reference (DEV_SUPABASE_PROJECT_REF invalid format) -> REJECTED
 * 5. Incorrect / mismatched project reference (URL ref != allowlisted ref) -> REJECTED
 * 6. Production environment (NODE_ENV='production') -> REJECTED
 * 7. Production-looking URL (hostname/path contains 'prod' or 'production') -> REJECTED
 * 8. Valid explicitly allowlisted dev config (Direct / PgBouncer format) -> ALLOWED
 * 9. Valid explicitly allowlisted dev config (Supavisor pooler format) -> ALLOWED
 * 10. Valid local development config (localhost / 127.0.0.1) -> ALLOWED
 * 11. Mismatched DIRECT_URL -> REJECTED
 * 12. Password & credential sanitization -> VERIFIED (passwords never exposed)
 * 13. Pre-connection abort: rejected configs return early without opening connection -> VERIFIED
 * =============================================================================
 */

import {
  validateDatabaseSafety,
  sanitizeDatabaseUrl,
  extractProjectRefFromUrl,
} from './db-guard.js';
import {
  runDatabaseIntegrationSuite,
  extractPostgreSqlState,
  assertCrossTenantTriggerViolation,
} from './db-integration.test.js';

interface TestCase {
  id: number;
  name: string;
  run: () => boolean | Promise<boolean>;
}

const tests: TestCase[] = [
  // ---------------------------------------------------------------------------
  // 1. Missing approval flag
  // ---------------------------------------------------------------------------
  {
    id: 1,
    name: 'Reject when ALLOW_DESTRUCTIVE_DB_TESTS is missing or undefined',
    run: () => {
      const res = validateDatabaseSafety({
        nodeEnv: 'development',
        allowDestructiveTests: undefined,
        expectedProjectRef: 'abcdefghijklmnopqrst',
        databaseUrl:
          'postgresql://postgres:secretpassword@db.abcdefghijklmnopqrst.supabase.co:6543/postgres',
      });
      return (
        !res.allowed &&
        res.code === 'APPROVAL_FLAG_MISSING_OR_FALSE' &&
        res.reason.includes('ALLOW_DESTRUCTIVE_DB_TESTS')
      );
    },
  },

  // ---------------------------------------------------------------------------
  // 2. Approval flag set to false
  // ---------------------------------------------------------------------------
  {
    id: 2,
    name: 'Reject when ALLOW_DESTRUCTIVE_DB_TESTS is set to "false"',
    run: () => {
      const res = validateDatabaseSafety({
        nodeEnv: 'development',
        allowDestructiveTests: 'false',
        expectedProjectRef: 'abcdefghijklmnopqrst',
        databaseUrl:
          'postgresql://postgres:secretpassword@db.abcdefghijklmnopqrst.supabase.co:6543/postgres',
      });
      return (
        !res.allowed &&
        res.code === 'APPROVAL_FLAG_MISSING_OR_FALSE' &&
        res.reason.includes('ALLOW_DESTRUCTIVE_DB_TESTS')
      );
    },
  },

  // ---------------------------------------------------------------------------
  // 3. Missing project reference
  // ---------------------------------------------------------------------------
  {
    id: 3,
    name: 'Reject when DEV_SUPABASE_PROJECT_REF is missing or empty',
    run: () => {
      const res = validateDatabaseSafety({
        nodeEnv: 'development',
        allowDestructiveTests: 'true',
        expectedProjectRef: undefined,
        databaseUrl:
          'postgresql://postgres:secretpassword@db.abcdefghijklmnopqrst.supabase.co:6543/postgres',
      });
      return (
        !res.allowed &&
        res.code === 'PROJECT_REF_MISSING' &&
        res.reason.includes('DEV_SUPABASE_PROJECT_REF')
      );
    },
  },

  // ---------------------------------------------------------------------------
  // 4. Malformed project reference
  // ---------------------------------------------------------------------------
  {
    id: 4,
    name: 'Reject when DEV_SUPABASE_PROJECT_REF is malformed (special characters or spaces)',
    run: () => {
      const res = validateDatabaseSafety({
        nodeEnv: 'development',
        allowDestructiveTests: 'true',
        expectedProjectRef: 'invalid ref with spaces!',
        databaseUrl:
          'postgresql://postgres:secretpassword@db.abcdefghijklmnopqrst.supabase.co:6543/postgres',
      });
      return !res.allowed && res.code === 'PROJECT_REF_MALFORMED';
    },
  },

  // ---------------------------------------------------------------------------
  // 5. Incorrect / mismatched project reference
  // ---------------------------------------------------------------------------
  {
    id: 5,
    name: 'Reject when database URL targets a project reference different from allowlist',
    run: () => {
      const res = validateDatabaseSafety({
        nodeEnv: 'development',
        allowDestructiveTests: 'true',
        expectedProjectRef: 'expecteddevproj12345',
        databaseUrl:
          'postgresql://postgres:secretpassword@db.differentproject1234.supabase.co:6543/postgres',
      });
      return (
        !res.allowed &&
        res.code === 'PROJECT_REF_MISMATCH' &&
        res.reason.includes('project reference mismatch')
      );
    },
  },

  // ---------------------------------------------------------------------------
  // 6. Production environment
  // ---------------------------------------------------------------------------
  {
    id: 6,
    name: 'Reject when NODE_ENV is set to "production"',
    run: () => {
      const res = validateDatabaseSafety({
        nodeEnv: 'production',
        allowDestructiveTests: 'true',
        expectedProjectRef: 'abcdefghijklmnopqrst',
        databaseUrl:
          'postgresql://postgres:secretpassword@db.abcdefghijklmnopqrst.supabase.co:6543/postgres',
      });
      return (
        !res.allowed &&
        res.code === 'PRODUCTION_ENV_BLOCKED' &&
        res.reason.includes('NODE_ENV is set to "production"')
      );
    },
  },

  // ---------------------------------------------------------------------------
  // 7. Production-looking URL
  // ---------------------------------------------------------------------------
  {
    id: 7,
    name: 'Reject when DATABASE_URL hostname contains production keywords',
    run: () => {
      const res = validateDatabaseSafety({
        nodeEnv: 'development',
        allowDestructiveTests: 'true',
        expectedProjectRef: 'prod-database-12345',
        databaseUrl: 'postgresql://postgres:secretpassword@production-db.supabase.co:6543/postgres',
      });
      return (
        !res.allowed &&
        res.code === 'PRODUCTION_URL_BLOCKED' &&
        res.reason.includes('production keyword')
      );
    },
  },

  // ---------------------------------------------------------------------------
  // 8. Valid explicitly allowlisted development configuration (Direct/PgBouncer)
  // ---------------------------------------------------------------------------
  {
    id: 8,
    name: 'Allow valid explicitly allowlisted Supabase direct/PgBouncer configuration',
    run: () => {
      const res = validateDatabaseSafety({
        nodeEnv: 'development',
        allowDestructiveTests: 'true',
        expectedProjectRef: 'abcdefghijklmnopqrst',
        databaseUrl:
          'postgresql://postgres:secretpassword@db.abcdefghijklmnopqrst.supabase.co:6543/postgres?pgbouncer=true',
        directUrl:
          'postgresql://postgres:secretpassword@db.abcdefghijklmnopqrst.supabase.co:5432/postgres',
      });
      return (
        res.allowed && res.code === 'ALLOWED' && res.extractedProjectRef === 'abcdefghijklmnopqrst'
      );
    },
  },

  // ---------------------------------------------------------------------------
  // 9. Valid Supavisor connection pooler format
  // ---------------------------------------------------------------------------
  {
    id: 9,
    name: 'Allow valid Supavisor pooler URL with postgres.<ref> username',
    run: () => {
      const res = validateDatabaseSafety({
        nodeEnv: 'development',
        allowDestructiveTests: 'true',
        expectedProjectRef: 'abcdefghijklmnopqrst',
        databaseUrl:
          'postgresql://postgres.abcdefghijklmnopqrst:secretpassword@aws-0-us-east-1.pooler.supabase.com:6543/postgres',
      });
      return (
        res.allowed && res.code === 'ALLOWED' && res.extractedProjectRef === 'abcdefghijklmnopqrst'
      );
    },
  },

  // ---------------------------------------------------------------------------
  // 10. Valid Local Development Configuration
  // ---------------------------------------------------------------------------
  {
    id: 10,
    name: 'Allow valid local development URL with localhost/127.0.0.1 allowlist',
    run: () => {
      const res = validateDatabaseSafety({
        nodeEnv: 'development',
        allowDestructiveTests: 'true',
        expectedProjectRef: 'localhost',
        databaseUrl: 'postgresql://postgres:postgres@localhost:54322/postgres',
      });
      return res.allowed && res.code === 'ALLOWED' && res.extractedProjectRef === 'localhost';
    },
  },

  // ---------------------------------------------------------------------------
  // 11. Mismatched DIRECT_URL rejected
  // ---------------------------------------------------------------------------
  {
    id: 11,
    name: 'Reject when DIRECT_URL project ref does not match DEV_SUPABASE_PROJECT_REF',
    run: () => {
      const res = validateDatabaseSafety({
        nodeEnv: 'development',
        allowDestructiveTests: 'true',
        expectedProjectRef: 'abcdefghijklmnopqrst',
        databaseUrl:
          'postgresql://postgres:secretpassword@db.abcdefghijklmnopqrst.supabase.co:6543/postgres',
        directUrl:
          'postgresql://postgres:secretpassword@db.differentproject1234.supabase.co:5432/postgres',
      });
      return !res.allowed && res.code === 'DIRECT_URL_MISMATCH';
    },
  },

  // ---------------------------------------------------------------------------
  // 12. Password and credential sanitization
  // ---------------------------------------------------------------------------
  {
    id: 12,
    name: 'Ensure sanitizeDatabaseUrl strips passwords and never exposes secrets',
    run: () => {
      const raw =
        'postgresql://postgres:super_secret_password_123@db.abcdefghijklmnopqrst.supabase.co:6543/postgres?token=secret123';
      const sanitized = sanitizeDatabaseUrl(raw);
      return (
        !sanitized.includes('super_secret_password_123') &&
        sanitized.includes(':***@') &&
        sanitized.includes('db.abcdefghijklmnopqrst.supabase.co')
      );
    },
  },

  // ---------------------------------------------------------------------------
  // 13. Project reference extraction verification
  // ---------------------------------------------------------------------------
  {
    id: 13,
    name: 'Verify extractProjectRefFromUrl parses direct, pooler, and local formats accurately',
    run: () => {
      const direct = extractProjectRefFromUrl(
        'postgresql://postgres:pass@db.myprojectref1234567.supabase.co:5432/postgres',
      );
      const pooler = extractProjectRefFromUrl(
        'postgresql://postgres.myprojectref1234567:pass@aws-0-us-east-1.pooler.supabase.com:6543/postgres',
      );
      const local = extractProjectRefFromUrl(
        'postgresql://postgres:postgres@localhost:54322/postgres',
      );
      const malformed = extractProjectRefFromUrl('not-a-valid-url');

      return (
        direct === 'myprojectref1234567' &&
        pooler === 'myprojectref1234567' &&
        local === 'localhost' &&
        malformed === null
      );
    },
  },

  // ---------------------------------------------------------------------------
  // 14. Pre-connection abort: rejected configs return early without opening connection
  // ---------------------------------------------------------------------------
  {
    id: 14,
    name: 'Ensure test runner aborts early on unapproved environment without touching database',
    run: async () => {
      // Clear safety approval flag to trigger guardrail
      const prevApproval = process.env.ALLOW_DESTRUCTIVE_DB_TESTS;
      delete process.env.ALLOW_DESTRUCTIVE_DB_TESTS;

      try {
        const suiteRes = await runDatabaseIntegrationSuite();
        return (
          !suiteRes.allPassed &&
          suiteRes.results.length === 0 &&
          suiteRes.error === 'APPROVAL_FLAG_MISSING_OR_FALSE'
        );
      } finally {
        if (prevApproval !== undefined) {
          process.env.ALLOW_DESTRUCTIVE_DB_TESTS = prevApproval;
        }
      }
    },
  },

  // ---------------------------------------------------------------------------
  // 15. SEC-AUD-02: PostgreSQL SQLSTATE extraction helper
  // ---------------------------------------------------------------------------
  {
    id: 15,
    name: 'Reliably extract SQLSTATE from Prisma error metadata and driver codes',
    run: () => {
      const prismaErr = {
        code: 'P2010',
        meta: { code: '23514', message: 'check_violation' },
        message: 'Raw query failed. Code: 23514',
      };
      const driverErr = { code: '23503', message: 'violates foreign key constraint' };
      const messageErr = new Error(
        'Database error: Code: `23514`. Message: Cross-Tenant Integrity Violation',
      );

      const code1 = extractPostgreSqlState(prismaErr);
      const code2 = extractPostgreSqlState(driverErr);
      const code3 = extractPostgreSqlState(messageErr);
      const code4 = extractPostgreSqlState(new Error('Unknown generic network error'));

      return code1 === '23514' && code2 === '23503' && code3 === '23514' && code4 === null;
    },
  },

  // ---------------------------------------------------------------------------
  // 16. SEC-AUD-02: Strict trigger rejection assertion and rejection of 23503
  // ---------------------------------------------------------------------------
  {
    id: 16,
    name: 'Strictly enforce SQLSTATE 23514 and reject foreign key errors (23503)',
    run: () => {
      const sanitizedMsg = 'Cross-Tenant Integrity Violation: Invalid retailer for tenant';

      // 1. Valid trigger violation with SQLSTATE 23514 and sanitized message -> MUST PASS
      const validTriggerErr = {
        code: 'P2010',
        meta: { code: '23514' },
        message: `Raw query failed. Code: 23514. Message: ${sanitizedMsg}`,
      };
      const resPass = assertCrossTenantTriggerViolation(validTriggerErr, sanitizedMsg);

      // 2. Foreign-key violation (23503) -> MUST FAIL (cannot satisfy cross-tenant test)
      const foreignKeyErr = {
        code: 'P2010',
        meta: { code: '23503' },
        message: 'violates foreign key constraint "orders_retailer_id_fkey"',
      };
      const resFkFail = assertCrossTenantTriggerViolation(foreignKeyErr, sanitizedMsg);

      // 3. Different SQLSTATE (e.g. 23505 unique violation) -> MUST FAIL
      const uniqueErr = {
        code: 'P2010',
        meta: { code: '23505' },
        message: 'duplicate key value violates unique constraint',
      };
      const resUniqueFail = assertCrossTenantTriggerViolation(uniqueErr, sanitizedMsg);

      // 4. SQLSTATE 23514 but missing sanitized message -> MUST FAIL
      const wrongMsgErr = {
        code: 'P2010',
        meta: { code: '23514' },
        message: 'check_violation: some other random check failed',
      };
      const resMsgFail = assertCrossTenantTriggerViolation(wrongMsgErr, sanitizedMsg);

      return (
        resPass.passed === true &&
        resFkFail.passed === false &&
        resUniqueFail.passed === false &&
        resMsgFail.passed === false
      );
    },
  },
];

export async function runDbGuardSuite(): Promise<{ allPassed: boolean }> {
  console.log('\n============================================================');
  console.log('🛡️  PHASE 1R.9 DATABASE SAFETY GUARD VERIFICATION SUITE');
  console.log('============================================================\n');

  let passedCount = 0;
  for (const t of tests) {
    try {
      const passed = await t.run();
      if (passed) {
        passedCount++;
        console.log(`✅ Test ${t.id}: ${t.name}`);
      } else {
        console.error(`❌ Test ${t.id}: ${t.name} (FAILED)`);
      }
    } catch (err: any) {
      console.error(`💥 Test ${t.id}: ${t.name} (CRASHED: ${err.message || err})`);
    }
  }

  const allPassed = passedCount === tests.length;
  console.log('\n------------------------------------------------------------');
  console.log(
    `${allPassed ? '🏆 ALL' : '❌'} ${passedCount}/${tests.length} DATABASE SAFETY GUARD TESTS PASSED`,
  );
  console.log('------------------------------------------------------------\n');

  return { allPassed };
}

// CLI execution
if (process.argv[1]?.includes('db-guard')) {
  runDbGuardSuite()
    .then((res) => {
      process.exit(res.allPassed ? 0 : 1);
    })
    .catch((err) => {
      console.error('Fatal test error:', err);
      process.exit(1);
    });
}

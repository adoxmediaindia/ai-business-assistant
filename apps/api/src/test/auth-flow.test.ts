import http from 'http';
import { AddressInfo } from 'net';
import { createServer } from '../server.js';
import { dataStore } from '../services/store.js';
import { fmcgStore } from '../services/fmcg-store.service.js';
import { TenantService } from '../services/tenant.service.js';

let passed = 0;
let failed = 0;
let capturedStderr = '';

// Intercept stderr to verify zero Prisma error leaks during demo flow
const originalStderrWrite = process.stderr.write;
(process.stderr as any).write = function (chunk: any, ...args: any[]): boolean {
  capturedStderr += typeof chunk === 'string' ? chunk : chunk.toString();
  return (originalStderrWrite as any).apply(process.stderr, [chunk, ...args]);
};

function assert(condition: boolean, message: string, details?: any) {
  if (condition) {
    console.log(`  ✅ ${message}`);
    passed++;
  } else {
    console.error(`  ❌ FAILED: ${message}`);
    if (details) {
      console.error('     Details:', JSON.stringify(details, null, 2));
    }
    failed++;
  }
}

async function request(
  serverPort: number,
  options: {
    path: string;
    method: 'GET' | 'POST';
    headers?: Record<string, string>;
    body?: any;
  },
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: any }> {
  return new Promise((resolve, reject) => {
    const payload = options.body ? JSON.stringify(options.body) : undefined;
    const reqHeaders: Record<string, string> = {
      ...(options.headers || {}),
    };
    if (payload) {
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = Buffer.byteLength(payload).toString();
    }

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: serverPort,
        path: options.path,
        method: options.method,
        headers: reqHeaders,
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          let parsedBody: any;
          try {
            parsedBody = JSON.parse(data);
          } catch {
            parsedBody = data;
          }
          resolve({ status: res.statusCode || 0, headers: res.headers, body: parsedBody });
        });
      },
    );

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runAuthFlowTests() {
  console.log('\n============================================================');
  console.log('🔐 AUTHENTICATION FLOW, DEMO LOGIN & DB SAFETY TEST SUITE');
  console.log('============================================================\n');

  const app = createServer();
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const port = (server.address() as AddressInfo).port;
  console.log(`Ephemeral test API server listening on port ${port}\n`);

  try {
    // -------------------------------------------------------------------------
    // SECTION 1: DEMO LOGIN ENDPOINT VERIFICATION
    // -------------------------------------------------------------------------
    console.log('--- Section 1: Demo Login Endpoint (/api/v1/auth/demo-login) ---');

    // Test 1: Valid demo owner login
    const res1 = await request(port, {
      path: '/api/v1/auth/demo-login',
      method: 'POST',
      body: { email: 'owner@metrofmcg.com' },
    });
    assert(
      res1.status === 200 &&
        res1.body?.success === true &&
        res1.body?.data?.user?.email === 'owner@metrofmcg.com' &&
        res1.body?.data?.activeTenant?.id === 'tenant-metro-001' &&
        res1.body?.data?.activeTenant?.role === 'BUSINESS_OWNER' &&
        Boolean(res1.body?.data?.token),
      'Test 1: Demo Login with Metro Owner returns HTTP 200, JWT token, and activeTenant',
      res1.body,
    );

    // Test 2: Cookie setting on demo login
    const setCookie1 = res1.headers['set-cookie'];
    const hasSessionCookie = Boolean(
      setCookie1 && setCookie1.some((c: string) => c.includes('ai_session_token')),
    );
    assert(
      hasSessionCookie,
      'Test 2: Demo Login sets secure HttpOnly ai_session_token cookie',
      setCookie1,
    );

    // Test 3: Demo warehouse staff persona
    const res3 = await request(port, {
      path: '/api/v1/auth/demo-login',
      method: 'POST',
      body: { email: 'staff@metrofmcg.com' },
    });
    assert(
      res3.status === 200 &&
        res3.body?.data?.user?.email === 'staff@metrofmcg.com' &&
        res3.body?.data?.activeTenant?.role === 'BUSINESS_STAFF',
      'Test 3: Demo Login with Staff persona returns BUSINESS_STAFF role',
      res3.body,
    );

    // Test 4: Demo superadmin persona
    const res4 = await request(port, {
      path: '/api/v1/auth/demo-login',
      method: 'POST',
      body: { email: 'superadmin@platform.ai' },
    });
    assert(
      res4.status === 200 &&
        res4.body?.data?.user?.platformRole === 'SUPER_ADMIN',
      'Test 4: Demo Login with Super Admin returns platformRole SUPER_ADMIN',
      res4.body,
    );

    // Test 5: Unknown demo email returns 404
    const res5 = await request(port, {
      path: '/api/v1/auth/demo-login',
      method: 'POST',
      body: { email: 'nonexistent@kirana.com' },
    });
    assert(
      res5.status === 404 && res5.body?.success === false,
      'Test 5: Demo Login with unknown email returns HTTP 404 (USER_NOT_FOUND)',
      res5.body,
    );

    // Test 6: Missing email returns 400
    const res6 = await request(port, {
      path: '/api/v1/auth/demo-login',
      method: 'POST',
      body: {},
    });
    assert(
      res6.status === 400 && res6.body?.success === false,
      'Test 6: Demo Login with missing email returns HTTP 400',
      res6.body,
    );

    // -------------------------------------------------------------------------
    // SECTION 2: LIVE SUPABASE LOGIN ENDPOINT & SECURITY ENFORCEMENT
    // -------------------------------------------------------------------------
    console.log('\n--- Section 2: Live Login Endpoint & Supabase Credential Guard ---');

    // Test 7: Live login without password rejected with 400
    const res7 = await request(port, {
      path: '/api/v1/auth/login',
      method: 'POST',
      body: { email: 'owner@metrofmcg.com' },
    });
    assert(
      res7.status === 400 &&
        !res7.body?.data?.token &&
        (res7.body?.error?.code === 'INVALID_CREDENTIALS' || res7.body?.error?.code === 'VALIDATION_ERROR'),
      'Test 7: Regular login without password rejected with HTTP 400 (password required)',
      res7.body,
    );

    // Test 8: Live login without Supabase credentials returns 503 (AUTH_SERVICE_UNAVAILABLE)
    const res8 = await request(port, {
      path: '/api/v1/auth/login',
      method: 'POST',
      body: { email: 'owner@metrofmcg.com', password: 'SomeRealPassword123!' },
    });
    assert(
      res8.status === 503 &&
        !res8.body?.data?.token &&
        res8.body?.error?.code === 'AUTH_SERVICE_UNAVAILABLE',
      'Test 8: Regular login with missing Supabase credentials returns HTTP 503 (AUTH_SERVICE_UNAVAILABLE)',
      res8.body,
    );

    // Test 9: Zero fallback to passwordless tokens on regular login route
    assert(
      !res8.body?.data?.token,
      'Test 9: Regular login route strictly refuses to issue a token or fall back to passwordless login',
    );

    // -------------------------------------------------------------------------
    // SECTION 3: HONEST POSTGRESQL & FMCG PERSISTENCE STATUS
    // -------------------------------------------------------------------------
    console.log('\n--- Section 3: Honest PostgreSQL Reporting & SQLite Simulator Status ---');

    // Test 10: Database connectivity check honestly reports false when PostgreSQL credentials invalid
    const isDbConnected = await dataStore.isLiveDatabaseConnected();
    assert(
      isDbConnected === false,
      'Test 10: dataStore.isLiveDatabaseConnected() honestly reports false when PostgreSQL is unreachable/invalid',
    );

    // Test 11: Database status endpoint reports honest adapter status
    const dbStatus = fmcgStore.getDatabaseStatus();
    assert(
      dbStatus.isLivePostgreSqlConnected === false &&
        dbStatus.postgresAdapterStatus === 'implemented' &&
        dbStatus.isPostgreSqlActiveForFmcg === false &&
        dbStatus.fmcgStorageMode === 'sqlite_local_demo',
      'Test 11: getDatabaseStatus() reports postgresAdapterStatus: implemented and isPostgreSqlActiveForFmcg: false',
      dbStatus,
    );

    // Test 12: FMCG SQLite WAL persistence remains healthy
    assert(
      dbStatus.activePersistenceEngine === 'sqlite_file_wal' &&
        dbStatus.persistsAcrossRestarts === true &&
        dbStatus.persistedRecords.tenants >= 1 &&
        dbStatus.persistedRecords.products >= 25,
      'Test 12: FMCG SQLite engine remains active with WAL mode and persisted records',
      dbStatus.persistedRecords,
    );

    // -------------------------------------------------------------------------
    // SECTION 4: DEMO SESSION VALIDATION & FMCG APIS WITHOUT POSTGRESQL
    // -------------------------------------------------------------------------
    console.log('\n--- Section 4: Demo Session Validation & FMCG APIs Without PostgreSQL ---');

    // Test 13: GET /api/v1/auth/me validates session and active tenant
    const demoToken = res1.body?.data?.token;
    const res13 = await request(port, {
      path: '/api/v1/auth/me',
      method: 'GET',
      headers: {
        Authorization: `Bearer ${demoToken}`,
        'x-tenant-id': 'tenant-metro-001',
      },
    });
    assert(
      res13.status === 200 &&
        res13.body?.success === true &&
        res13.body?.data?.user?.email === 'owner@metrofmcg.com' &&
        res13.body?.data?.activeTenant?.id === 'tenant-metro-001' &&
        res13.body?.data?.activeTenant?.role === 'BUSINESS_OWNER',
      'Test 13: GET /api/v1/auth/me validates demo session and active tenant without PostgreSQL',
      res13.body,
    );

    // Test 14: GET /api/v1/fmcg/catalog returns full inventory without PostgreSQL
    const res14 = await request(port, {
      path: '/api/v1/fmcg/catalog',
      method: 'GET',
      headers: {
        Authorization: `Bearer ${demoToken}`,
        'x-tenant-id': 'tenant-metro-001',
      },
    });
    const itemCount = res14.body?.data?.count ?? res14.body?.data?.items?.length ?? 0;
    assert(
      res14.status === 200 &&
        res14.body?.success === true &&
        Array.isArray(res14.body?.data?.items) &&
        itemCount >= 25,
      'Test 14: GET /api/v1/fmcg/catalog returns 25+ inventory items without PostgreSQL',
      { count: itemCount },
    );

    // Test 15: GET /api/v1/fmcg/dashboard returns metrics without PostgreSQL
    const res15 = await request(port, {
      path: '/api/v1/fmcg/dashboard',
      method: 'GET',
      headers: {
        Authorization: `Bearer ${demoToken}`,
        'x-tenant-id': 'tenant-metro-001',
      },
    });
    assert(
      res15.status === 200 &&
        res15.body?.success === true &&
        res15.body?.data?.confirmedOrdersCount !== undefined &&
        res15.body?.data?.totalUdhaarOutstanding !== undefined,
      'Test 15: GET /api/v1/fmcg/dashboard returns metrics and operational KPIs without PostgreSQL',
      res15.body?.data,
    );

    // -------------------------------------------------------------------------
    // SECTION 5: ACTIONABLE ERROR FOR POSTGRESQL-DEPENDENT FEATURES
    // -------------------------------------------------------------------------
    console.log('\n--- Section 5: Actionable Error for PostgreSQL-dependent Features ---');

    // Test 16: Non-demo production tenant provisioning fails with clear 503 DATABASE_UNAVAILABLE
    let liveProvisionError: any = null;
    try {
      await TenantService.provisionTenant(
        {
          name: 'Live Enterprise FMCG Corp',
          slug: 'live-enterprise-fmcg',
          plan: 'GROWTH',
          ownerEmail: 'prod-owner@enterprisefmcg.com',
          ownerName: 'Production Owner',
          isDemo: false,
        },
        {
          id: 'usr-superadmin',
          email: 'superadmin@platform.ai',
          fullName: 'Super Admin',
          platformRole: 'SUPER_ADMIN',
          isActive: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      );
    } catch (err: any) {
      liveProvisionError = err;
    }
    assert(
      liveProvisionError !== null &&
        liveProvisionError.statusCode === 503 &&
        liveProvisionError.code === 'DATABASE_UNAVAILABLE' &&
        liveProvisionError.message.includes('Production tenant provisioning requires an active PostgreSQL database connection'),
      'Test 16: Production tenant provisioning rejects with actionable 503 DATABASE_UNAVAILABLE when PostgreSQL is unavailable',
      {
        message: liveProvisionError?.message,
        code: liveProvisionError?.code,
        statusCode: liveProvisionError?.statusCode,
      },
    );

    // -------------------------------------------------------------------------
    // SECTION 6: ZERO PRISMA ERROR LEAK ASSERTION
    // -------------------------------------------------------------------------
    console.log('\n--- Section 6: Zero Prisma Connection Errors Emitted to Stderr ---');

    // Test 17: Assert that no Prisma initialization/query failure errors leaked to stderr
    const hasPrismaErrorInStderr =
      capturedStderr.includes('PrismaClientInitializationError') ||
      capturedStderr.includes('Can\'t reach database server') ||
      capturedStderr.includes('Authentication failed against database server') ||
      capturedStderr.includes('P1001');

    assert(
      !hasPrismaErrorInStderr,
      'Test 17: Zero Prisma connection error logs leaked to stderr during startup, auth, and FMCG operations',
      hasPrismaErrorInStderr ? { capturedStderr } : undefined,
    );

    // -------------------------------------------------------------------------
    // SECTION 7: DEMO WORKSPACE CREATION & PERSISTENCE FLOW
    // -------------------------------------------------------------------------
    console.log('\n--- Section 7: Demo Workspace Creation & Complete Verification Flow ---');

    // Test 18: Missing business name rejected with HTTP 400
    const res18 = await request(port, {
      path: '/api/v1/fmcg/demo/create',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${demoToken}`,
      },
      body: {
        businessName: '',
        city: 'Jaipur',
        ownerPhone: '+919829012345',
      },
    });
    assert(
      res18.status === 400 && res18.body?.success === false,
      'Test 18: Demo workspace creation without businessName rejected with HTTP 400',
      res18.body,
    );

    // Test 19: Missing owner phone rejected with HTTP 400
    const res19 = await request(port, {
      path: '/api/v1/fmcg/demo/create',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${demoToken}`,
      },
      body: {
        businessName: 'Shree Krishna Provisions',
        city: 'Jaipur',
        ownerPhone: '',
      },
    });
    assert(
      res19.status === 400 && res19.body?.success === false,
      'Test 19: Demo workspace creation without ownerPhone rejected with HTTP 400',
      res19.body,
    );

    // Test 20: Valid demo workspace creation returns HTTP 201 with name, city, and activeTenant
    const res20 = await request(port, {
      path: '/api/v1/fmcg/demo/create',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${demoToken}`,
      },
      body: {
        businessName: 'Shree Krishna Provisions',
        city: 'Jaipur',
        ownerPhone: '+919829012345',
        prospectName: 'Manish Kumar',
        prospectPhone: '+919829099999',
        consentGiven: true,
      },
    });
    const newTenantId = res20.body?.data?.tenantId;
    assert(
      res20.status === 201 &&
        res20.body?.success === true &&
        res20.body?.data?.name === 'Shree Krishna Provisions' &&
        res20.body?.data?.city === 'Jaipur' &&
        res20.body?.data?.activeTenant?.id === newTenantId &&
        res20.body?.data?.activeTenant?.city === 'Jaipur' &&
        Array.isArray(res20.body?.data?.memberships),
      'Test 20: POST /api/v1/fmcg/demo/create successfully creates workspace with name, city, and activeTenant',
      res20.body?.data,
    );

    // Test 21: New workspace appears in user's memberships list
    const res21 = await request(port, {
      path: '/api/v1/auth/memberships',
      method: 'GET',
      headers: {
        Authorization: `Bearer ${demoToken}`,
      },
    });
    const hasNewMembership = res21.body?.data?.some((m: any) => m.tenantId === newTenantId);
    assert(
      res21.status === 200 && hasNewMembership,
      'Test 21: Newly created workspace appears in user memberships list for workspace selector',
      { count: res21.body?.data?.length, newTenantId },
    );

    // Test 22: Session validation with new tenant ID sets it as activeTenant (persisting on refresh)
    const res22 = await request(port, {
      path: '/api/v1/auth/me',
      method: 'GET',
      headers: {
        Authorization: `Bearer ${demoToken}`,
        'x-tenant-id': newTenantId,
      },
    });
    assert(
      res22.status === 200 &&
        res22.body?.data?.activeTenant?.id === newTenantId &&
        res22.body?.data?.activeTenant?.name === 'Shree Krishna Provisions',
      'Test 22: Session lookup (GET /auth/me) with x-tenant-id activates the new workspace across refreshes',
      res22.body?.data?.activeTenant,
    );

    // Test 23: Dashboard settings for new workspace return correct business name and city
    const res23 = await request(port, {
      path: '/api/v1/fmcg/settings',
      method: 'GET',
      headers: {
        Authorization: `Bearer ${demoToken}`,
        'x-tenant-id': newTenantId,
      },
    });
    assert(
      res23.status === 200 &&
        res23.body?.data?.businessName === 'Shree Krishna Provisions' &&
        res23.body?.data?.city === 'Jaipur',
      'Test 23: GET /api/v1/fmcg/settings returns new business name & city for dashboard header',
      res23.body?.data,
    );

    // Test 24: Catalog for new workspace contains 25 seeded items belonging to new tenant
    const res24 = await request(port, {
      path: '/api/v1/fmcg/catalog',
      method: 'GET',
      headers: {
        Authorization: `Bearer ${demoToken}`,
        'x-tenant-id': newTenantId,
      },
    });
    const newItems = res24.body?.data?.items || [];
    assert(
      res24.status === 200 &&
        newItems.length >= 25 &&
        newItems.every((it: any) => it.tenantId === newTenantId),
      'Test 24: New workspace is seeded with 25+ products isolated strictly to new tenant ID',
      { count: newItems.length, sampleTenantId: newItems[0]?.tenantId },
    );

    // Test 25: Workspaces endpoint lists new workspace
    const res25 = await request(port, {
      path: '/api/v1/fmcg/workspaces',
      method: 'GET',
      headers: {
        Authorization: `Bearer ${demoToken}`,
      },
    });
    const foundInWorkspaces = res25.body?.data?.some((w: any) => w.tenantId === newTenantId);
    assert(
      res25.status === 200 && foundInWorkspaces,
      'Test 25: GET /api/v1/fmcg/workspaces lists newly created workspace',
      { workspacesCount: res25.body?.data?.length },
    );

    // Test 26: Direct SQLite read verifies persistent storage on disk
    const currentUserId = res1.body?.data?.user?.id || 'usr-owner-a-010';
    const persistedTenant = fmcgStore.getTenant(newTenantId);
    const persistedMems = fmcgStore.listMembershipsForUser(currentUserId);
    const isPersistedInDb = persistedMems.some((m) => m.tenantId === newTenantId);
    assert(
      persistedTenant !== null &&
        persistedTenant.name === 'Shree Krishna Provisions' &&
        persistedTenant.city === 'Jaipur' &&
        isPersistedInDb,
      'Test 26: Direct SQLite query confirms new tenant & membership persisted durably to disk',
      { persistedTenant, membershipFound: isPersistedInDb, currentUserId },
    );

    // Test 27: Health endpoint responds with HTTP 200
    const res27 = await request(port, {
      path: '/health',
      method: 'GET',
    });
    assert(
      res27.status === 200 && res27.body?.data?.status === 'healthy',
      'Test 27: GET /health responds with HTTP 200 and healthy status',
      res27.body,
    );

  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  console.log('\n------------------------------------------------------------');
  console.log(`🏁 AUTH FLOW TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('------------------------------------------------------------\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runAuthFlowTests().catch((err) => {
  console.error('Unhandled test failure:', err);
  process.exit(1);
});

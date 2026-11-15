import http from 'node:http';
import { AddressInfo } from 'node:net';
import { createServer } from '../server.js';
import { AuthService } from '../services/auth.service.js';

interface TestResult {
  testNumber: number;
  name: string;
  passed: boolean;
  status: number;
  expectedStatus: number;
  errorCode?: string;
  expectedCode?: string;
  details?: string;
}

const results: TestResult[] = [];

function assertTest(
  testNumber: number,
  name: string,
  res: { status: number; body: any },
  expectedStatus: number,
  expectedCode?: string,
): void {
  const passedStatus = res.status === expectedStatus;
  const passedCode = expectedCode ? res.body?.error?.code === expectedCode : true;
  const passed = passedStatus && passedCode;

  results.push({
    testNumber,
    name,
    passed,
    status: res.status,
    expectedStatus,
    errorCode: res.body?.error?.code,
    expectedCode,
    details: passed ? 'PASSED' : `FAILED: Got status ${res.status}, code ${res.body?.error?.code}`,
  });

  const icon = passed ? '✅' : '❌';
  console.log(`${icon} Test ${testNumber}: ${name}`);
  if (!passed) {
    console.error(`   Expected status: ${expectedStatus}, Got: ${res.status}`);
    if (expectedCode) {
      console.error(`   Expected code: ${expectedCode}, Got: ${res.body?.error?.code}`);
    }
    console.error(`   Body:`, JSON.stringify(res.body, null, 2));
  }
}

async function request(
  serverPort: number,
  options: {
    path: string;
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    headers?: Record<string, string>;
    body?: any;
  },
): Promise<{ status: number; body: any }> {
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
          resolve({ status: res.statusCode || 0, body: parsedBody });
        });
      },
    );

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

export async function runSecuritySuite(): Promise<boolean> {
  console.log('\n============================================================');
  console.log('🛡️  PHASE 1: AUTOMATED SECURITY & TENANT ISOLATION TEST SUITE');
  console.log('============================================================\n');

  const app = createServer();
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const port = (server.address() as AddressInfo).port;
  console.log(`Ephemeral test server listening on port ${port}\n`);

  try {
    // Generate test tokens using AuthService
    const tokenOwnerA = AuthService.signToken({
      sub: 'usr-owner-a-010',
      email: 'owner@metrofmcg.com',
      platformRole: null,
    });

    const tokenStaffA = AuthService.signToken({
      sub: 'usr-staff-a-011',
      email: 'staff@metrofmcg.com',
      platformRole: null,
    });

    const tokenOwnerB = AuthService.signToken({
      sub: 'usr-owner-b-020',
      email: 'owner@apexwholesale.com',
      platformRole: null,
    });

    const tokenUnassigned = AuthService.signToken({
      sub: 'usr-unassigned-099',
      email: 'unassigned@external.com',
      platformRole: null,
    });

    const tokenDemoOperator = AuthService.signToken({
      sub: 'usr-demo-operator-002',
      email: 'operator@platform.ai',
      platformRole: 'DEMO_OPERATOR',
    });

    const tokenSuperAdmin = AuthService.signToken({
      sub: 'usr-super-admin-001',
      email: 'superadmin@platform.ai',
      platformRole: 'SUPER_ADMIN',
    });

    const expiredToken = AuthService.signToken(
      { sub: 'usr-owner-a-010', email: 'owner@metrofmcg.com' },
      '-10s' as any,
    );

    // -------------------------------------------------------------------------
    // TEST 1: Unauthenticated API request
    // -------------------------------------------------------------------------
    const res1 = await request(port, {
      path: '/api/v1/fmcg/catalog',
      method: 'GET',
    });
    assertTest(1, 'Unauthenticated request rejected with 401', res1, 401, 'UNAUTHORIZED');

    // -------------------------------------------------------------------------
    // TEST 2: Invalid JWT
    // -------------------------------------------------------------------------
    const res2 = await request(port, {
      path: '/api/v1/fmcg/catalog',
      method: 'GET',
      headers: { Authorization: 'Bearer this.is.an.invalid.jwt.token' },
    });
    assertTest(2, 'Invalid JWT token rejected with 401', res2, 401, 'INVALID_TOKEN');

    // -------------------------------------------------------------------------
    // TEST 3: Expired JWT
    // -------------------------------------------------------------------------
    const res3 = await request(port, {
      path: '/api/v1/fmcg/catalog',
      method: 'GET',
      headers: { Authorization: `Bearer ${expiredToken}` },
    });
    assertTest(3, 'Expired JWT rejected with 401', res3, 401, 'TOKEN_EXPIRED');

    // -------------------------------------------------------------------------
    // TEST 4: Authenticated user without tenant membership
    // -------------------------------------------------------------------------
    const res4 = await request(port, {
      path: '/api/v1/fmcg/catalog',
      method: 'GET',
      headers: { Authorization: `Bearer ${tokenUnassigned}` },
    });
    assertTest(
      4,
      'Authenticated user without tenant membership rejected with 403',
      res4,
      403,
      'NO_TENANT_MEMBERSHIP',
    );

    // -------------------------------------------------------------------------
    // TEST 5: Tenant A attempting to access Tenant B (Read Isolation)
    // CRITICAL: Changing x-tenant-id must NEVER grant access to Tenant B!
    // -------------------------------------------------------------------------
    const res5 = await request(port, {
      path: '/api/v1/fmcg/catalog',
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenOwnerA}`,
        'x-tenant-id': 'tenant-apex-002', // Tenant B
      },
    });
    assertTest(
      5,
      'Cross-tenant access attempt (Tenant A accessing Tenant B) rejected with 403',
      res5,
      403,
      'FORBIDDEN_CROSS_TENANT_ACCESS',
    );

    // -------------------------------------------------------------------------
    // TEST 6: Tenant A attempting to modify Tenant B (Write Isolation)
    // -------------------------------------------------------------------------
    const res6 = await request(port, {
      path: '/api/v1/fmcg/orders',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenOwnerA}`,
        'x-tenant-id': 'tenant-apex-002', // Tenant B
      },
      body: {
        retailerId: 'ret-999',
        items: [{ sku: 'SNK-LAYS-CL50G', quantity: 10 }],
      },
    });
    assertTest(
      6,
      'Cross-tenant modification (Tenant A writing to Tenant B) rejected with 403',
      res6,
      403,
      'FORBIDDEN_CROSS_TENANT_ACCESS',
    );

    // -------------------------------------------------------------------------
    // TEST 7: Staff attempting owner-only operations (Tenant RBAC)
    // -------------------------------------------------------------------------
    const res7 = await request(port, {
      path: '/api/v1/fmcg/catalog/pricing',
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${tokenStaffA}`,
        'x-tenant-id': 'tenant-metro-001',
      },
      body: {
        sku: 'BEV-COCA-330ML',
        newPrice: 19.99,
      },
    });
    assertTest(
      7,
      'Staff member attempting owner-only pricing update rejected with 403',
      res7,
      403,
      'INSUFFICIENT_ROLE',
    );

    // -------------------------------------------------------------------------
    // TEST 8: Demo operator attempting super-admin operations (Platform RBAC)
    // -------------------------------------------------------------------------
    const res8 = await request(port, {
      path: '/api/v1/tenants',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenDemoOperator}`,
      },
      body: {
        name: 'Unauthorized Production Tenant',
        slug: 'prod-tenant-unauth',
        plan: 'ENTERPRISE',
        ownerEmail: 'prod_owner@test.com',
        ownerName: 'Prod Owner',
        isDemo: false, // Disallowed for DEMO_OPERATOR
      },
    });
    assertTest(
      8,
      'Demo operator attempting production tenant provisioning rejected with 403',
      res8,
      403,
      'FORBIDDEN_PRODUCTION_TENANT',
    );

    // -------------------------------------------------------------------------
    // TEST 9: Unauthorized tenant provisioning (Non-admin User)
    // -------------------------------------------------------------------------
    const res9 = await request(port, {
      path: '/api/v1/tenants',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenOwnerA}`, // Regular business owner, has no platform role
      },
      body: {
        name: 'Hacked Tenant',
        slug: 'hacked-tenant',
        plan: 'TRIAL',
        ownerEmail: 'hacker@test.com',
        ownerName: 'Hacker',
        isDemo: true,
      },
    });
    assertTest(
      9,
      'Standard business user attempting tenant provisioning rejected with 403',
      res9,
      403,
      'INSUFFICIENT_PLATFORM_ROLE',
    );

    // -------------------------------------------------------------------------
    // TEST 10: Valid authorized tenant access
    // -------------------------------------------------------------------------
    // 10a: Tenant A Owner reading Tenant A catalog
    const res10a = await request(port, {
      path: '/api/v1/fmcg/catalog',
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenOwnerA}`,
        'x-tenant-id': 'tenant-metro-001',
      },
    });
    const catalogA = res10a.body?.data?.items || [];
    const hasBeverage = catalogA.some((i: any) => i.sku === 'BEV-COCA-330ML');
    const noApexGoods = !catalogA.some((i: any) => i.sku === 'CL-TIDE-PWD-2KG');

    // 10b: Tenant B Owner reading Tenant B catalog
    const res10b = await request(port, {
      path: '/api/v1/fmcg/catalog',
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenOwnerB}`,
        'x-tenant-id': 'tenant-apex-002',
      },
    });
    const catalogB = res10b.body?.data?.items || [];
    const hasTide = catalogB.some((i: any) => i.sku === 'CL-TIDE-PWD-2KG');
    const noMetroGoods = !catalogB.some((i: any) => i.sku === 'BEV-COCA-330ML');

    // 10c: Super Admin creating a demo tenant
    const res10c = await request(port, {
      path: '/api/v1/tenants',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenSuperAdmin}`,
      },
      body: {
        name: 'Authorized Demo Hub',
        slug: `demo-hub-${Date.now().toString().slice(-4)}`,
        plan: 'TRIAL',
        ownerEmail: 'demo_owner@hub.com',
        ownerName: 'Demo Hub Lead',
        isDemo: true,
      },
    });

    const passed10 =
      res10a.status === 200 &&
      hasBeverage &&
      noApexGoods &&
      res10b.status === 200 &&
      hasTide &&
      noMetroGoods &&
      res10c.status === 201;

    assertTest(
      10,
      'Valid authorized access and strictly partitioned tenant data verified (200 OK & 201 Created)',
      { status: passed10 ? 200 : 500, body: res10a.body },
      200,
    );

    console.log('\n------------------------------------------------------------');
    const allPassed = results.every((r) => r.passed);
    if (allPassed) {
      console.log('🏆 ALL 10 SECURITY & TENANT ISOLATION TESTS PASSED PERFECTLY!');
    } else {
      console.error('❌ SOME TESTS FAILED.');
    }
    console.log('------------------------------------------------------------\n');

    return allPassed;
  } finally {
    server.close();
  }
}

// Allow direct execution
if (process.argv[1]?.includes('security-suite')) {
  runSecuritySuite()
    .then((success) => process.exit(success ? 0 : 1))
    .catch((err) => {
      console.error('Test suite runner crashed:', err);
      process.exit(1);
    });
}

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeOrigin, parseAllowedOrigins, validateOriginHeader } from '@ai-assistant/shared';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const tsxCliPath = path.resolve(__dirname, '../../node_modules/tsx/dist/cli.mjs');

const VERCEL_ORIGIN_1 = 'https://ai-business-assistant-5kz7-adoxmediaindias-projects.vercel.app';
const VERCEL_ORIGIN_2 = 'https://ai-business-assistant-5kz7.vercel.app';
const UNRELATED_ORIGIN = 'https://unrelated-demo-site.vercel.app';

async function httpRequest(
  port: number,
  options: {
    path: string;
    method: 'GET' | 'POST' | 'OPTIONS';
    headers?: Record<string, string>;
    body?: any;
  },
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: any }> {
  return new Promise((resolve, reject) => {
    const payload = options.body ? JSON.stringify(options.body) : undefined;
    const reqHeaders: Record<string, string> = { ...(options.headers || {}) };
    if (payload) {
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = Buffer.byteLength(payload).toString();
    }
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: options.path,
        method: options.method,
        headers: reqHeaders,
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          let parsed: any = data;
          try {
            parsed = data ? JSON.parse(data) : null;
          } catch {}
          resolve({ status: res.statusCode || 0, headers: res.headers, body: parsed });
        });
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runChildApiServerTest() {
  const { createServer } = await import('../server.js');
  const app = createServer();
  const server = http.createServer(app);

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as AddressInfo).port;

  try {
    // 1. Both exact Vercel origins pass CORS preflight & demo-login in production demo_ephemeral_sqlite
    for (const allowedOrigin of [VERCEL_ORIGIN_1, VERCEL_ORIGIN_2]) {
      const optRes = await httpRequest(port, {
        path: '/api/v1/auth/demo-login',
        method: 'OPTIONS',
        headers: {
          Origin: allowedOrigin,
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'Content-Type,x-demo-pin',
        },
      });
      assert.equal(optRes.status, 204, `OPTIONS preflight 204 for ${allowedOrigin}`);
      assert.equal(
        optRes.headers['access-control-allow-origin'],
        allowedOrigin,
        `CORS Allow-Origin matches ${allowedOrigin}`,
      );

      const loginRes = await httpRequest(port, {
        path: '/api/v1/auth/demo-login',
        method: 'POST',
        headers: { Origin: allowedOrigin },
        body: {
          email: 'owner@metrofmcg.com',
          tenantId: 'tenant-metro-001',
        },
      });
      assert.equal(loginRes.status, 200, `demo-login returns 200 for ${allowedOrigin}`);
      assert.equal(
        loginRes.headers['access-control-allow-origin'],
        allowedOrigin,
        `demo-login CORS header matches ${allowedOrigin}`,
      );
      assert.equal(loginRes.body?.success, true);
      assert.ok(loginRes.body?.data?.token, 'demo-login issued JWT');

      const setCookie = loginRes.headers['set-cookie'];
      const sessionCookie = Array.isArray(setCookie)
        ? setCookie.find((c) => c.startsWith('ai_session_token='))?.split(';')[0]
        : undefined;
      assert.ok(sessionCookie, 'demo-login set ai_session_token cookie');

      // Cookie-authenticated mutation must pass CSRF when Origin matches normalized CORS_ORIGIN
      const orderRes = await httpRequest(port, {
        path: '/api/v1/fmcg/orders',
        method: 'POST',
        headers: {
          Cookie: sessionCookie!,
          Origin: allowedOrigin,
          'x-tenant-id': 'tenant-metro-001',
        },
        body: {
          retailerId: 'ret-001',
          items: [{ sku: 'BEV-COCA-330ML', quantity: 2 }],
        },
      });
      assert.equal(
        orderRes.status,
        201,
        `Cookie mutation accepted for ${allowedOrigin} (got ${orderRes.status}: ${JSON.stringify(orderRes.body)})`,
      );

      // Verify cross-origin dashboard GET works with CORS
      const dashRes = await httpRequest(port, {
        path: '/api/v1/fmcg/dashboard',
        method: 'GET',
        headers: {
          Authorization: `Bearer ${loginRes.body.data.token}`,
          Origin: allowedOrigin,
          'x-tenant-id': 'tenant-metro-001',
        },
      });
      assert.equal(dashRes.status, 200);
      assert.equal(dashRes.headers['access-control-allow-origin'], allowedOrigin);
    }

    // 2. Unrelated origin rejected by both CORS & Express CSRF
    const badOptRes = await httpRequest(port, {
      path: '/api/v1/auth/demo-login',
      method: 'OPTIONS',
      headers: {
        Origin: UNRELATED_ORIGIN,
        'Access-Control-Request-Method': 'POST',
      },
    });
    assert.equal(
      badOptRes.headers['access-control-allow-origin'],
      undefined,
      'Unrelated origin receives no Access-Control-Allow-Origin',
    );

    const validLogin = await httpRequest(port, {
      path: '/api/v1/auth/demo-login',
      method: 'POST',
      headers: { Origin: VERCEL_ORIGIN_1 },
      body: { email: 'owner@metrofmcg.com' },
    });
    const validCookie = ((validLogin.headers['set-cookie'] || [])
      .find((c) => c.startsWith('ai_session_token=')) || '')
      .split(';')[0];
    assert.ok(validCookie, 'Received valid session cookie');

    const rejectedMutation = await httpRequest(port, {
      path: '/api/v1/fmcg/orders',
      method: 'POST',
      headers: {
        Cookie: validCookie,
        Origin: UNRELATED_ORIGIN,
        Host: 'ai-business-assistant-5kz7.vercel.app', // spoofed Host must be ignored
        'x-tenant-id': 'tenant-metro-001',
      },
      body: {
        retailerId: 'ret-001',
        items: [{ sku: 'BEV-COCA-330ML', quantity: 1 }],
      },
    });
    assert.equal(rejectedMutation.status, 403, 'Unrelated origin cookie mutation rejected 403');
    assert.equal(rejectedMutation.body?.error?.code, 'CSRF_FORBIDDEN_ORIGIN');

    console.log('CHILD_CSRF_REGRESSION_OK');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function runParentSuite() {
  console.log('\n============================================================');
  console.log('🛡️  CORS & CSRF CONSISTENT ORIGIN REGRESSION SUITE');
  console.log('============================================================\n');

  let passed = 0;
  const check = (cond: boolean, msg: string) => {
    assert.ok(cond, msg);
    console.log(`  ✅ ${msg}`);
    passed++;
  };

  // 1. Shared origin normalization checks
  check(
    normalizeOrigin(`${VERCEL_ORIGIN_1}/login`) === VERCEL_ORIGIN_1,
    'normalizeOrigin strips /login path consistently',
  );
  check(
    normalizeOrigin(`${VERCEL_ORIGIN_2}/`) === VERCEL_ORIGIN_2,
    'normalizeOrigin strips trailing slash consistently',
  );
  check(normalizeOrigin('*') === null, 'normalizeOrigin rejects wildcard *');
  check(
    normalizeOrigin('https://*.vercel.app') === null,
    'normalizeOrigin rejects wildcard subdomain pattern https://*.vercel.app',
  );
  check(normalizeOrigin('null') === null, 'normalizeOrigin rejects null origin');

  const parsedSet = parseAllowedOrigins(
    ` ${VERCEL_ORIGIN_1}/login , *, https://*.vercel.app, ${VERCEL_ORIGIN_2.toUpperCase()}/ `,
  );
  check(
    parsedSet.size === 2 && parsedSet.has(VERCEL_ORIGIN_1) && parsedSet.has(VERCEL_ORIGIN_2),
    'parseAllowedOrigins extracts only exact valid normalized origins and drops wildcards',
  );
  check(
    validateOriginHeader(`${VERCEL_ORIGIN_1}/login`, parsedSet).origin === VERCEL_ORIGIN_1,
    'validateOriginHeader returns normalized origin on success',
  );
  check(
    validateOriginHeader(UNRELATED_ORIGIN, parsedSet).code === 'CSRF_FORBIDDEN_ORIGIN',
    'validateOriginHeader rejects unrelated origin',
  );

  // 2. Child process Express server in production demo_ephemeral_sqlite mode with isolated temp DB
  const tempDbPath = path.join(os.tmpdir(), `fmcg_csrf_regression_${Date.now()}.db`);
  try {
    const child = spawnSync(process.execPath, [tsxCliPath, __filename, '--child'], {
      cwd: __dirname,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        FMCG_STORAGE_MODE: 'demo_ephemeral_sqlite',
        ALLOW_HOSTED_DEMO_EPHEMERAL: 'true',
        FMCG_DB_PATH: tempDbPath,
        DEMO_MODE: 'true',
        DEMO_ACCESS_PIN: '',
        JWT_SECRET: 'csrf-regression-isolated-jwt-secret-min-32-chars!',
        // Deliberately include path/trailing slash to prove consistent normalization in both CORS and CSRF
        CORS_ORIGIN: `${VERCEL_ORIGIN_1}/,${VERCEL_ORIGIN_2}/login`,
        DATABASE_URL: '',
        SUPABASE_URL: '',
        SUPABASE_ANON_KEY: '',
      },
      encoding: 'utf-8',
    });

    if (child.status !== 0 || !child.stdout.includes('CHILD_CSRF_REGRESSION_OK')) {
      console.error('Child stdout:', child.stdout);
      console.error('Child stderr:', child.stderr);
      throw new Error(`Child process failed with status ${child.status}`);
    }

    check(
      true,
      'Production demo_ephemeral_sqlite Express server allows both exact Vercel origins for CORS, demo-login, and CSRF cookie mutations, and rejects unrelated origins',
    );
  } finally {
    for (const suffix of ['', '-wal', '-shm']) {
      try {
        if (fs.existsSync(`${tempDbPath}${suffix}`)) fs.unlinkSync(`${tempDbPath}${suffix}`);
      } catch {}
    }
  }

  console.log(`\n🏁 CSRF ORIGIN REGRESSION SUMMARY: ${passed} PASSED, 0 FAILED\n`);
}

if (process.argv.includes('--child')) {
  runChildApiServerTest().catch((err) => {
    console.error('Child CSRF test failed:', err);
    process.exit(1);
  });
} else {
  runParentSuite().catch((err) => {
    console.error('CSRF origin regression test failed:', err);
    process.exit(1);
  });
}

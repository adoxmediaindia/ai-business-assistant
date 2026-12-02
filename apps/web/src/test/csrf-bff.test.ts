import assert from 'node:assert/strict';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import {
  buildProxyHeaders,
  getBackendApiUrl,
  getWebTrustedOrigins,
  HOSTED_VERCEL_PRODUCTION_ORIGINS,
  validateCsrfOrigin,
} from '../lib/csrf';

function makeMockNextRequest(headersObj: Record<string, string>) {
  return {
    headers: new Headers(headersObj),
  } as any;
}

async function runWebBffCsrfTests() {
  console.log('\n============================================================');
  console.log('🌐 NEXT.JS BFF ORIGIN & PROXY REGRESSION TEST SUITE');
  console.log('============================================================\n');

  const prevNodeEnv = process.env.NODE_ENV;
  const prevAppUrl = process.env.APP_URL;
  const prevPublicAppUrl = process.env.NEXT_PUBLIC_APP_URL;
  const prevInternalApiUrl = process.env.INTERNAL_API_URL;
  const prevPublicApiUrl = process.env.NEXT_PUBLIC_API_URL;

  let passed = 0;
  function check(condition: boolean, label: string) {
    assert.ok(condition, label);
    console.log(`  ✅ ${label}`);
    passed++;
  }

  try {
    // Simulate Vercel production deployment with no APP_URL / NEXT_PUBLIC_APP_URL override
    (process.env as any).NODE_ENV = 'production';
    delete process.env.APP_URL;
    delete process.env.NEXT_PUBLIC_APP_URL;

    const trusted = getWebTrustedOrigins();
    check(
      HOSTED_VERCEL_PRODUCTION_ORIGINS.every((o) => trusted.has(o)),
      'Trusted origins include both exact Vercel production domains in production',
    );
    check(
      !trusted.has('http://localhost:3000') && !trusted.has('*'),
      'Production trusted origins exclude localhost fallback and wildcards',
    );

    // 1. Listed Vercel production domain 1 (current /login origin)
    const resProd1 = validateCsrfOrigin(
      makeMockNextRequest({
        origin: 'https://ai-business-assistant-5kz7-adoxmediaindias-projects.vercel.app',
      }),
    );
    check(
      resProd1.valid === true &&
        resProd1.origin === 'https://ai-business-assistant-5kz7-adoxmediaindias-projects.vercel.app',
      'Exact Vercel domain 1 passes BFF CSRF validation and returns normalized origin',
    );

    // 2. Listed Vercel production domain 2
    const resProd2 = validateCsrfOrigin(
      makeMockNextRequest({
        origin: 'https://ai-business-assistant-5kz7.vercel.app',
      }),
    );
    check(
      resProd2.valid === true && resProd2.origin === 'https://ai-business-assistant-5kz7.vercel.app',
      'Exact Vercel domain 2 passes BFF CSRF validation and returns normalized origin',
    );

    // 3. Referer fallback when Origin header is omitted by browser
    const resReferer = validateCsrfOrigin(
      makeMockNextRequest({
        referer: 'https://ai-business-assistant-5kz7-adoxmediaindias-projects.vercel.app/login',
      }),
    );
    check(
      resReferer.valid === true &&
        resReferer.origin ===
          'https://ai-business-assistant-5kz7-adoxmediaindias-projects.vercel.app',
      'Referer from exact Vercel login page passes and strips path to canonical origin',
    );

    // 4. Unrelated origins rejected with exact error message
    for (const badOrigin of [
      'https://unrelated-app.vercel.app',
      'https://ai-business-assistant-5kz7.vercel.app.evil.com',
      'https://evil.com',
      'null',
      'javascript:alert(1)',
    ]) {
      const badRes = validateCsrfOrigin(makeMockNextRequest({ origin: badOrigin }));
      check(
        badRes.valid === false &&
          badRes.message === 'Cross-Site Request Forgery violation: Untrusted or missing origin.',
        `Untrusted/invalid origin rejected: ${badOrigin}`,
      );
    }

    // 5. Arbitrary Host / X-Forwarded-Host headers NEVER bypass CSRF check
    const spoofedRes = validateCsrfOrigin(
      makeMockNextRequest({
        host: 'ai-business-assistant-5kz7.vercel.app',
        'x-forwarded-host': 'ai-business-assistant-5kz7.vercel.app',
        forwarded: 'host=ai-business-assistant-5kz7.vercel.app',
      }),
    );
    check(
      spoofedRes.valid === false && spoofedRes.code === 'CSRF_MISSING_ORIGIN',
      'Spoofed Host / X-Forwarded-Host / Forwarded headers without Origin/Referer are rejected',
    );

    const spoofedWithBadOrigin = validateCsrfOrigin(
      makeMockNextRequest({
        origin: 'https://attacker.com',
        'x-forwarded-host': 'ai-business-assistant-5kz7.vercel.app',
      }),
    );
    check(
      spoofedWithBadOrigin.valid === false && spoofedWithBadOrigin.code === 'CSRF_FORBIDDEN_ORIGIN',
      'Spoofed X-Forwarded-Host with untrusted Origin is rejected (CSRF_FORBIDDEN_ORIGIN)',
    );

    // 6. Proxy header forwarding + NEXT_PUBLIC_API_URL trailing-slash normalization
    process.env.NEXT_PUBLIC_API_URL = 'https://ai-business-assistant-mmgp.onrender.com/// ';
    delete process.env.INTERNAL_API_URL;
    check(
      getBackendApiUrl() === 'https://ai-business-assistant-mmgp.onrender.com',
      'getBackendApiUrl trims whitespace and trailing slashes from NEXT_PUBLIC_API_URL',
    );

    const forwardedHeaders = buildProxyHeaders(resProd1.origin, {
      'Content-Type': 'application/json',
    });
    check(
      forwardedHeaders['Origin'] ===
        'https://ai-business-assistant-5kz7-adoxmediaindias-projects.vercel.app' &&
        !('x-forwarded-host' in forwardedHeaders),
      'buildProxyHeaders forwards only validated Origin header without arbitrary forwarded headers',
    );

    // 7. Verify proxy fetch actually sends validated Origin header to upstream server
    let receivedOrigin: string | undefined;
    const mockUpstream = http.createServer((req, res) => {
      receivedOrigin = req.headers.origin;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true }));
    });
    await new Promise<void>((resolve) => mockUpstream.listen(0, '127.0.0.1', () => resolve()));
    try {
      const port = (mockUpstream.address() as AddressInfo).port;
      await fetch(`http://127.0.0.1:${port}/api/v1/auth/demo-login`, {
        method: 'POST',
        headers: buildProxyHeaders(resProd2.origin, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ email: 'owner@metrofmcg.com' }),
      });
      check(
        receivedOrigin === 'https://ai-business-assistant-5kz7.vercel.app',
        'Upstream proxy request delivers exact validated Origin header',
      );
    } finally {
      await new Promise<void>((resolve) => mockUpstream.close(() => resolve()));
    }

    console.log(`\n🏁 NEXT.JS BFF CSRF REGRESSION RESULTS: ${passed} PASSED, 0 FAILED\n`);
  } finally {
    (process.env as any).NODE_ENV = prevNodeEnv;
    if (prevAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = prevAppUrl;
    if (prevPublicAppUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = prevPublicAppUrl;
    if (prevInternalApiUrl === undefined) delete process.env.INTERNAL_API_URL;
    else process.env.INTERNAL_API_URL = prevInternalApiUrl;
    if (prevPublicApiUrl === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = prevPublicApiUrl;
  }
}

runWebBffCsrfTests().catch((err) => {
  console.error('❌ Next.js BFF CSRF test failed:', err);
  process.exit(1);
});

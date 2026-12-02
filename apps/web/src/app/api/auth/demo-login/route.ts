import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  buildProxyHeaders,
  getBackendApiUrl,
  readJsonSafe,
  validateCsrfOrigin,
} from '@/lib/csrf';

export async function POST(req: NextRequest) {
  try {
    // SEC-AUD-03: Mandatory CSRF origin validation against trusted origins
    const csrf = validateCsrfOrigin(req);
    if (!csrf.valid) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: csrf.code || 'CSRF_FORBIDDEN_ORIGIN',
            message:
              csrf.message || 'Cross-Site Request Forgery violation: Untrusted or missing origin.',
          },
        },
        { status: 403 },
      );
    }

    const body = await req.json();
    const { email, tenantId, pin } = body;
    const headerPin = req.headers.get('x-demo-pin');
    const effectivePin = pin || headerPin;

    if (!email) {
      return NextResponse.json(
        { success: false, error: { message: 'Demo email is required.' } },
        { status: 400 },
      );
    }

    const apiUrl = getBackendApiUrl();

    const extraHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
    if (effectivePin) {
      extraHeaders['x-demo-pin'] = effectivePin;
    }

    const res = await fetch(`${apiUrl}/api/v1/auth/demo-login`, {
      method: 'POST',
      headers: buildProxyHeaders(csrf.origin, extraHeaders),
      body: JSON.stringify({ email, tenantId, pin: effectivePin }),
    });

    const data = await readJsonSafe(res);

    if (!res.ok || !data?.success) {
      return NextResponse.json(
        { success: false, error: data?.error || { message: 'Demo login failed' } },
        { status: res.status || 401 },
      );
    }

    const { token, user, memberships, activeTenant } = data.data;

    // Set secure HttpOnly cookie for session management
    const cookieStore = cookies();
    cookieStore.set('ai_session_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 24 * 60 * 60, // 24 hours
    });

    if (activeTenant?.id) {
      cookieStore.set('ai_active_tenant_id', activeTenant.id, {
        httpOnly: false,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 365 * 24 * 60 * 60,
      });
    }

    return NextResponse.json({
      success: true,
      data: {
        user,
        token,
        memberships,
        activeTenant,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: { message: error.message || 'Internal server error' } },
      { status: 500 },
    );
  }
}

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
    const { email, password, tenantId } = body;

    const apiUrl = getBackendApiUrl();
    const res = await fetch(`${apiUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: buildProxyHeaders(csrf.origin, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ email, password, tenantId }),
    });

    const data = await readJsonSafe(res);

    if (!res.ok || !data?.success) {
      return NextResponse.json(
        { success: false, error: data?.error || { message: 'Authentication failed' } },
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

    // Return session data WITHOUT exposing raw token to client-side JavaScript (SEC-06 remediation)
    return NextResponse.json({
      success: true,
      data: {
        user,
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

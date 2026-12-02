import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { buildProxyHeaders, getBackendApiUrl, validateCsrfOrigin } from '@/lib/csrf';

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

    const cookieStore = cookies();
    const sessionCookie = cookieStore.get('ai_session_token');

    if (sessionCookie?.value) {
      const apiUrl = getBackendApiUrl();
      try {
        await fetch(`${apiUrl}/api/v1/auth/logout`, {
          method: 'POST',
          headers: buildProxyHeaders(csrf.origin, {
            Authorization: `Bearer ${sessionCookie.value}`,
          }),
        });
      } catch {
        // Backend unreachable should not prevent client session cleanup
      }
    }

    // Always clear session cookie
    cookieStore.delete('ai_session_token');
    cookieStore.delete('ai_active_tenant_id');

    return NextResponse.json({
      success: true,
      data: { message: 'Successfully logged out.' },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: { message: error.message || 'Logout failed' } },
      { status: 500 },
    );
  }
}

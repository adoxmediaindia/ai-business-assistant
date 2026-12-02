import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getBackendApiUrl, readJsonSafe } from '@/lib/csrf';

export async function GET(req: NextRequest) {
  try {
    const cookieStore = cookies();
    const sessionCookie = cookieStore.get('ai_session_token');

    if (!sessionCookie?.value) {
      return NextResponse.json(
        {
          success: false,
          data: null,
          error: { code: 'UNAUTHORIZED', message: 'No active session' },
        },
        { status: 401 },
      );
    }

    const requestedTenantId =
      req.headers.get('x-tenant-id') || cookieStore.get('ai_active_tenant_id')?.value;
    const apiUrl = getBackendApiUrl();

    const headers: Record<string, string> = {
      Authorization: `Bearer ${sessionCookie.value}`,
    };
    if (requestedTenantId) {
      headers['x-tenant-id'] = requestedTenantId;
    }

    const res = await fetch(`${apiUrl}/api/v1/auth/me`, {
      method: 'GET',
      headers,
    });

    if (!res.ok) {
      // Clear invalid or expired cookie
      cookieStore.delete('ai_session_token');
      return NextResponse.json(
        {
          success: false,
          data: null,
          error: { code: 'UNAUTHORIZED', message: 'Session expired or invalid' },
        },
        { status: 401 },
      );
    }

    const json = await readJsonSafe(res);
    const response = NextResponse.json({
      success: true,
      data: json?.data ?? null,
    });

    if (json?.data?.activeTenant?.id) {
      response.cookies.set('ai_active_tenant_id', json.data.activeTenant.id, {
        path: '/',
        httpOnly: false,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 365 * 24 * 60 * 60,
      });
    }

    return response;
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: { message: error.message || 'Session lookup failed' } },
      { status: 500 },
    );
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';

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
    const apiUrl =
      process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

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

    const json = await res.json();
    const response = NextResponse.json({
      success: true,
      data: json.data,
    });

    if (json.data?.activeTenant?.id) {
      response.cookies.set('ai_active_tenant_id', json.data.activeTenant.id, {
        path: '/',
        httpOnly: false,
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

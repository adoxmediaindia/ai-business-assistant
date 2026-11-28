import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * =============================================================================
 * NEXT.JS EDGE MIDDLEWARE SPECIFICATION (SEC-REM-04)
 * =============================================================================
 * ARCHITECTURAL ROLE:
 * This Edge middleware acts strictly as an OPTIMISTIC ROUTING CONVENIENCE HELPER.
 * Its purpose is to improve client-side UX by redirecting unauthenticated users
 * to /login before page hydration.
 *
 * CRITICAL SECURITY PRINCIPLE:
 * Cookie presence or structural validity at the Edge is NEVER treated as proof
 * of authentication. The browser client cannot be trusted.
 *
 * 1. ACTUAL SECURITY BOUNDARY:
 *    All sensitive data fetching, mutation endpoints, and server state
 *    MUST undergo strict cryptographic verification on the backend API
 *    via AuthService.verifyToken() using HMAC-SHA256 and verified database records.
 *
 * 2. ZERO CLIENT-SIDE EXPOSURE:
 *    The JWT token is stored strictly in an HttpOnly, Secure, SameSite=Lax cookie.
 *    No cryptographic secrets or private keys are exposed to this Edge layer
 *    or client-side JavaScript bundles.
 *
 * 3. FABRICATED COOKIE MITIGATION:
 *    The middleware performs structural and expiration sanity checks on the
 *    cookie. If a fabricated or expired token is detected:
 *    - Access to protected routes is denied (redirected to /login).
 *    - The corrupted cookie is explicitly deleted from the response.
 *    - Even if a fabricated token passes structural format checks, subsequent
 *      backend calls via /api/auth/session immediately fail signature verification
 *      and clear the session.
 * =============================================================================
 */

function isTokenStructurallyValidAndActive(token: string): boolean {
  if (!token || typeof token !== 'string') return false;

  const parts = token.split('.');
  if (parts.length !== 3) return false;

  try {
    // Decode base64url payload segment to inspect expiration
    const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
    const payload = JSON.parse(payloadJson);

    if (!payload.sub || typeof payload.sub !== 'string') {
      return false;
    }

    // Check expiration timestamp if present
    if (payload.exp && typeof payload.exp === 'number') {
      const now = Math.floor(Date.now() / 1000);
      if (payload.exp <= now) {
        return false; // Token is expired
      }
    }

    return true;
  } catch {
    return false;
  }
}

export function middleware(request: NextRequest) {
  const sessionToken = request.cookies.get('ai_session_token')?.value;
  const { pathname } = request.nextUrl;
  const isLoginPage = pathname === '/login';

  const hasActiveSessionStructure = sessionToken
    ? isTokenStructurallyValidAndActive(sessionToken)
    : false;

  // 1. Unauthenticated or invalid token trying to access protected route
  if (!hasActiveSessionStructure && !isLoginPage) {
    const loginUrl = new URL('/login', request.url);
    if (pathname !== '/') {
      loginUrl.searchParams.set('from', pathname);
    }
    const response = NextResponse.redirect(loginUrl);
    // Purge corrupted/expired cookie if present
    if (sessionToken) {
      response.cookies.delete('ai_session_token');
    }
    return response;
  }

  // 2. Structurally valid session navigating to /login -> redirect to dashboard
  if (hasActiveSessionStructure && isLoginPage) {
    return NextResponse.redirect(new URL('/', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};

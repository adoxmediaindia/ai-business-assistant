import { Request, Response, NextFunction } from 'express';
import {
  ApiErrorResponse,
  normalizeOrigin,
  parseAllowedOrigins,
  validateOriginHeader,
} from '@ai-assistant/shared';
import { env } from '../config/env.js';

function sendCsrfError(res: Response, statusCode: number, code: string, message: string): void {
  const errorResponse: ApiErrorResponse = {
    success: false,
    error: {
      code,
      message,
    },
    meta: {
      timestamp: new Date().toISOString(),
    },
  };
  res.status(statusCode).json(errorResponse);
}

/**
 * =============================================================================
 * CSRF DEFENSE-IN-DEPTH MIDDLEWARE (SEC-REM-05 / SEC-AUD-02)
 * =============================================================================
 * Protects state-changing endpoints from Cross-Site Request Forgery (CSRF).
 *
 * THREAT MODEL & APPLICABILITY:
 * - Safe HTTP methods (GET, HEAD, OPTIONS) do not modify server state per RFC 7231.
 * - Programmatic requests using explicit 'Authorization: Bearer' headers are immune
 *   to browser CSRF because browsers never attach custom authorization headers
 *   automatically across origins.
 * - CSRF specifically threatens ambient-credential requests (HttpOnly cookies).
 *
 * ENFORCEMENT RULES FOR COOKIE-AUTHENTICATED MUTATIONS (POST, PUT, PATCH, DELETE):
 * 1. Must contain an 'Origin' or 'Referer' header.
 * 2. Origin protocol and host must match the explicit trusted origins allowlist:
 *    a) The configured frontend CORS_ORIGIN(s) (e.g., http://localhost:3000)
 *    b) Configured API origin(s)
 * 3. Incoming 'Host' or 'X-Forwarded-Host' headers from the request are NEVER trusted.
 * 4. Cross-origin requests from untrusted origins are strictly rejected with HTTP 403.
 * =============================================================================
 */

/**
 * Parses configured CORS_ORIGIN entries into normalized origins (no wildcards).
 * Used identically by Express CORS middleware and CSRF middleware.
 */
export function getConfiguredCorsOrigins(): Set<string> {
  return parseAllowedOrigins(env.CORS_ORIGIN);
}

/**
 * Resolves the set of normalized trusted origins from configuration.
 * SEC-AUD-02: Never trusts incoming Host or X-Forwarded-Host headers.
 */
export function getTrustedOrigins(): Set<string> {
  const trusted = getConfiguredCorsOrigins();

  // Add local API host origins if configured (for legitimate same-host API browser calls)
  if (env.PORT) {
    trusted.add(`http://localhost:${env.PORT}`.toLowerCase());
    trusted.add(`http://127.0.0.1:${env.PORT}`.toLowerCase());
  }
  if (env.API_HOST && env.API_HOST !== '0.0.0.0' && env.PORT) {
    const apiOrigin = normalizeOrigin(`http://${env.API_HOST}:${env.PORT}`);
    if (apiOrigin) {
      trusted.add(apiOrigin);
    }
  }

  return trusted;
}

export function csrfProtection(req: Request, res: Response, next: NextFunction): void {
  // 1. Safe methods are idempotent/read-only per RFC 7231
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  // 2. Determine authentication mechanism
  const hasAuthHeader = Boolean(req.headers.authorization);
  const hasSessionCookie = Boolean(req.cookies && req.cookies['ai_session_token']);

  // CSRF verification is strictly required whenever cookies are used without an explicit Authorization header
  if (hasSessionCookie && !hasAuthHeader) {
    const rawOrigin = req.headers['origin'];
    const rawReferer = req.headers['referer'];
    const candidate =
      typeof rawOrigin === 'string'
        ? rawOrigin
        : typeof rawReferer === 'string'
          ? rawReferer
          : undefined;

    const trustedOrigins = getTrustedOrigins();
    const result = validateOriginHeader(candidate, trustedOrigins);

    if (!result.valid) {
      sendCsrfError(
        res,
        403,
        result.code || 'CSRF_FORBIDDEN_ORIGIN',
        result.message || 'Cross-Site Request Forgery violation: Untrusted origin.',
      );
      return;
    }
  }

  next();
}

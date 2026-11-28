import { NextRequest } from 'next/server';
import { validateOriginHeader, CsrfValidationResult } from '@ai-assistant/shared';

export type { CsrfValidationResult };

/**
 * Validates incoming state-changing requests against trusted application origins.
 * SEC-AUD-03: Never bypasses checks when Origin is missing or null, and never trusts
 * an arbitrary unvalidated Host header from the request.
 */
export function validateCsrfOrigin(req: NextRequest): CsrfValidationResult {
  const origin = req.headers.get('origin');
  const referer = req.headers.get('referer');
  const candidate = origin || referer;

  // Build trusted origin allowlist
  const trustedOrigins = new Set<string>();

  const configuredAppUrl =
    process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  for (const item of configuredAppUrl
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)) {
    try {
      trustedOrigins.add(new URL(item).origin.toLowerCase());
    } catch {
      // ignore malformed config
    }
  }

  // Development & local testing origins
  if (process.env.NODE_ENV !== 'production') {
    trustedOrigins.add('http://localhost:3000');
    trustedOrigins.add('http://127.0.0.1:3000');
  }

  return validateOriginHeader(candidate, trustedOrigins);
}

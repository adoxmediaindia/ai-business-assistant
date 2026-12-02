import type { NextRequest } from 'next/server';
import {
  validateOriginHeader,
  parseAllowedOrigins,
  CsrfValidationResult,
} from '@ai-assistant/shared';

export type { CsrfValidationResult };

/**
 * Exact Vercel production origins for the hosted deployment.
 * Explicitly enumerated (no wildcards) so all project production aliases work
 * securely alongside any origins configured via APP_URL / NEXT_PUBLIC_APP_URL.
 */
export const HOSTED_VERCEL_PRODUCTION_ORIGINS = [
  'https://ai-business-assistant-5kz7-adoxmediaindias-projects.vercel.app',
  'https://ai-business-assistant-5kz7.vercel.app',
] as const;

export function getWebTrustedOrigins(): Set<string> {
  const trustedOrigins = parseAllowedOrigins(
    process.env.APP_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    ...HOSTED_VERCEL_PRODUCTION_ORIGINS,
  );

  // Development & local testing origins
  if (process.env.NODE_ENV !== 'production') {
    trustedOrigins.add('http://localhost:3000');
    trustedOrigins.add('http://127.0.0.1:3000');
  }

  return trustedOrigins;
}

/**
 * Validates incoming state-changing requests against trusted application origins.
 * SEC-AUD-03: Never bypasses checks when Origin is missing or null, and never trusts
 * arbitrary Host, X-Forwarded-Host, or Forwarded headers from the request.
 */
export function validateCsrfOrigin(req: NextRequest): CsrfValidationResult {
  const origin = req.headers.get('origin');
  const referer = req.headers.get('referer');
  const candidate = origin || referer;

  return validateOriginHeader(candidate, getWebTrustedOrigins());
}

/**
 * Resolves the upstream Express API base URL without trailing slashes.
 */
export function getBackendApiUrl(): string {
  const raw =
    process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
  return raw.trim().replace(/\/+$/, '');
}

/**
 * Builds upstream headers for BFF proxy requests, forwarding only the
 * validated browser origin (never raw/arbitrary forwarded headers).
 */
export function buildProxyHeaders(
  validatedOrigin?: string,
  extraHeaders: Record<string, string> = {},
): Record<string, string> {
  const headers: Record<string, string> = { ...extraHeaders };
  if (validatedOrigin) {
    headers['Origin'] = validatedOrigin;
  }
  return headers;
}

/**
 * Safely parses upstream JSON responses so non-JSON errors (e.g. cold-start HTML)
 * return clean error handling instead of throwing SyntaxError.
 */
export async function readJsonSafe(res: Response): Promise<any> {
  const rawText = await res.text();
  if (!rawText) return null;
  try {
    return JSON.parse(rawText);
  } catch {
    return null;
  }
}

export interface CsrfValidationResult {
  valid: boolean;
  /** Normalized HTTP(S) origin when valid is true (e.g., https://example.com) */
  origin?: string;
  code?: 'CSRF_MISSING_ORIGIN' | 'CSRF_FORBIDDEN_ORIGIN' | 'CSRF_INVALID_ORIGIN';
  message?: string;
}

/**
 * Normalizes a single configured or incoming HTTP(S) origin string.
 * Rejects wildcards ('*'), non-HTTP(S) schemes, 'null', and unparseable values.
 * Consistently strips paths, queries, and trailing slashes via URL.origin.
 */
export function normalizeOrigin(value: string | null | undefined): string | null {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed === '*' || trimmed.includes('*') || trimmed.toLowerCase() === 'null') {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return null;
    }
    const hostnameLower = parsed.hostname.toLowerCase();
    if (!hostnameLower || hostnameLower.includes('*') || hostnameLower.includes('%2a')) {
      return null;
    }
    if (parsed.origin === 'null') {
      return null;
    }
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Parses one or more comma-delimited origin configuration strings into a
 * normalized Set<string> of trusted origins. Wildcards and malformed entries are rejected.
 */
export function parseAllowedOrigins(...sources: Array<string | null | undefined>): Set<string> {
  const allowed = new Set<string>();
  for (const source of sources) {
    if (!source || typeof source !== 'string') continue;
    for (const part of source.split(',')) {
      const normalized = normalizeOrigin(part);
      if (normalized) {
        allowed.add(normalized);
      }
    }
  }
  return allowed;
}

/**
 * SEC-AUD-02 / SEC-AUD-03: Validates an Origin or Referer header against a trusted origins allowlist.
 * Rejects missing, null, malformed, or untrusted origins.
 * Never relies on dynamic unvalidated Host or X-Forwarded-* headers from the request.
 */
export function validateOriginHeader(
  originOrReferer: string | null | undefined,
  trustedOrigins: Set<string> | string[],
): CsrfValidationResult {
  if (!originOrReferer || typeof originOrReferer !== 'string' || originOrReferer.trim() === '') {
    return {
      valid: false,
      code: 'CSRF_MISSING_ORIGIN',
      message: 'Cross-Site Request Forgery violation: Untrusted or missing origin.',
    };
  }

  const candidateOrigin = normalizeOrigin(originOrReferer);
  if (!candidateOrigin) {
    return {
      valid: false,
      code: 'CSRF_INVALID_ORIGIN',
      message: 'Cross-Site Request Forgery violation: Untrusted or missing origin.',
    };
  }

  const trustedSet =
    trustedOrigins instanceof Set ? trustedOrigins : parseAllowedOrigins(...trustedOrigins);

  if (!trustedSet.has(candidateOrigin)) {
    return {
      valid: false,
      code: 'CSRF_FORBIDDEN_ORIGIN',
      message: 'Cross-Site Request Forgery violation: Untrusted or missing origin.',
    };
  }

  return { valid: true, origin: candidateOrigin };
}

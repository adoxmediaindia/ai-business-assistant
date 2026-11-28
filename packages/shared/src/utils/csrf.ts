export interface CsrfValidationResult {
  valid: boolean;
  code?: 'CSRF_MISSING_ORIGIN' | 'CSRF_FORBIDDEN_ORIGIN' | 'CSRF_INVALID_ORIGIN';
  message?: string;
}

/**
 * SEC-AUD-02 / SEC-AUD-03: Validates an Origin or Referer header against a trusted origins allowlist.
 * Rejects missing, null, malformed, or untrusted origins.
 * Never relies on dynamic unvalidated Host headers from the request.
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

  const trimmed = originOrReferer.trim();
  if (trimmed === 'null') {
    return {
      valid: false,
      code: 'CSRF_INVALID_ORIGIN',
      message: 'Cross-Site Request Forgery violation: Untrusted or missing origin.',
    };
  }

  let candidateOrigin: string;
  try {
    const parsed = new URL(trimmed);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return {
        valid: false,
        code: 'CSRF_INVALID_ORIGIN',
        message: 'Cross-Site Request Forgery violation: Untrusted or missing origin.',
      };
    }
    candidateOrigin = parsed.origin.toLowerCase();
  } catch {
    return {
      valid: false,
      code: 'CSRF_INVALID_ORIGIN',
      message: 'Cross-Site Request Forgery violation: Untrusted or missing origin.',
    };
  }

  const trustedSet =
    trustedOrigins instanceof Set
      ? trustedOrigins
      : new Set(trustedOrigins.map((o) => o.toLowerCase()));

  if (!trustedSet.has(candidateOrigin)) {
    return {
      valid: false,
      code: 'CSRF_FORBIDDEN_ORIGIN',
      message: 'Cross-Site Request Forgery violation: Untrusted or missing origin.',
    };
  }

  return { valid: true };
}

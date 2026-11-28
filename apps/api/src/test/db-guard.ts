/**
 * =============================================================================
 * Database Integration Safety Guard (Phase 1R.9)
 * =============================================================================
 *
 * Enforces strict multi-layered safety guardrails before any test harness can
 * connect to or execute destructive operations against a database:
 *
 * 1. Mandatory Execution Approval:
 *    Requires ALLOW_DESTRUCTIVE_DB_TESTS === 'true'.
 *
 * 2. Explicit Development Project Allowlist:
 *    Requires DEV_SUPABASE_PROJECT_REF and extracts the actual project reference
 *    from the database connection string. Mismatched, missing, or malformed
 *    project references are strictly rejected.
 *
 * 3. Production Protection:
 *    Rejects NODE_ENV === 'production' and any production-looking database URLs.
 *
 * 4. Safe Logging & Failure Behavior:
 *    Sanitizes database URLs (masks passwords, usernames, and sensitive tokens)
 *    and prints clear diagnostic reasons without leaking credentials.
 * =============================================================================
 */

export interface DatabaseSafetyConfig {
  nodeEnv?: string;
  allowDestructiveTests?: string;
  expectedProjectRef?: string;
  databaseUrl?: string;
  directUrl?: string;
}

export type SafetyErrorCode =
  | 'ALLOWED'
  | 'MISSING_DATABASE_URL'
  | 'INVALID_DATABASE_URL'
  | 'APPROVAL_FLAG_MISSING_OR_FALSE'
  | 'PROJECT_REF_MISSING'
  | 'PROJECT_REF_MALFORMED'
  | 'PROJECT_REF_MISMATCH'
  | 'PRODUCTION_ENV_BLOCKED'
  | 'PRODUCTION_URL_BLOCKED'
  | 'DIRECT_URL_MISMATCH'
  | 'DIRECT_URL_PRODUCTION_BLOCKED';

export interface SafetyCheckResult {
  allowed: boolean;
  code: SafetyErrorCode;
  reason: string;
  extractedProjectRef?: string;
  sanitizedDatabaseUrl?: string;
}

/**
 * Sanitizes a PostgreSQL connection URL to prevent credential leakage in logs.
 * Masks passwords, tokens, and formats sensitive host identifiers.
 */
export function sanitizeDatabaseUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return '[EMPTY_OR_UNSET]';
  }

  try {
    const parsed = new URL(rawUrl);
    const maskedUser = parsed.username
      ? parsed.username.includes('.')
        ? `${parsed.username.split('.')[0]}.***`
        : parsed.username
      : '***';

    const auth = parsed.password ? `${maskedUser}:***@` : `${maskedUser}@`;
    return `${parsed.protocol}//${auth}${parsed.host}${parsed.pathname}`;
  } catch {
    return '[MALFORMED_URL_MASKED]';
  }
}

/**
 * Extracts the Supabase project reference from a PostgreSQL connection string.
 * Supports:
 * - Direct / PgBouncer: db.<project-ref>.supabase.co
 * - Supavisor pooler: postgres.<project-ref>@*.pooler.supabase.com
 * - Local development: localhost / 127.0.0.1
 */
export function extractProjectRefFromUrl(connectionUrl: string): string | null {
  try {
    const parsed = new URL(connectionUrl);
    const hostname = parsed.hostname.toLowerCase();
    const username = parsed.username.toLowerCase();

    // 1. Direct / PgBouncer cloud hostname format: db.<ref>.supabase.co
    const directMatch = hostname.match(/^db\.([a-z0-9_-]+)\.supabase\.co$/);
    if (directMatch && directMatch[1]) {
      return directMatch[1];
    }

    // 2. Supavisor connection pooler format: username = postgres.<ref>
    if (
      hostname.endsWith('.pooler.supabase.com') ||
      hostname.endsWith('.supabase.com') ||
      hostname.endsWith('.supabase.co')
    ) {
      const poolerMatch = username.match(/^postgres\.([a-z0-9_-]+)$/);
      if (poolerMatch && poolerMatch[1]) {
        return poolerMatch[1];
      }
    }

    // 3. Localhost / local development
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return hostname;
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Validates the safety of the database configuration before any connection is opened.
 */
export function validateDatabaseSafety(config: DatabaseSafetyConfig): SafetyCheckResult {
  const nodeEnv = (config.nodeEnv || '').trim().toLowerCase();
  const allowFlag = (config.allowDestructiveTests || '').trim().toLowerCase();
  const expectedRef = (config.expectedProjectRef || '').trim().toLowerCase();
  const dbUrl = (config.databaseUrl || '').trim();
  const sanitized = sanitizeDatabaseUrl(dbUrl);

  // 1. Database URL presence check
  if (!dbUrl) {
    return {
      allowed: false,
      code: 'MISSING_DATABASE_URL',
      reason: 'DATABASE_URL is not set or empty.',
      sanitizedDatabaseUrl: sanitized,
    };
  }

  // 2. Protocol validation
  if (!dbUrl.startsWith('postgresql://') && !dbUrl.startsWith('postgres://')) {
    return {
      allowed: false,
      code: 'INVALID_DATABASE_URL',
      reason: 'DATABASE_URL must be a valid PostgreSQL connection string.',
      sanitizedDatabaseUrl: sanitized,
    };
  }

  // 3. Production Environment check
  if (nodeEnv === 'production') {
    return {
      allowed: false,
      code: 'PRODUCTION_ENV_BLOCKED',
      reason: 'Execution blocked: NODE_ENV is set to "production".',
      sanitizedDatabaseUrl: sanitized,
    };
  }

  // 4. Mandatory Execution Approval Flag check
  if (allowFlag !== 'true') {
    return {
      allowed: false,
      code: 'APPROVAL_FLAG_MISSING_OR_FALSE',
      reason:
        'Execution blocked: ALLOW_DESTRUCTIVE_DB_TESTS must be explicitly set to "true" to run database integration tests.',
      sanitizedDatabaseUrl: sanitized,
    };
  }

  // 5. Expected Development Project Reference presence check
  if (!expectedRef) {
    return {
      allowed: false,
      code: 'PROJECT_REF_MISSING',
      reason:
        'Execution blocked: DEV_SUPABASE_PROJECT_REF is missing or empty. An explicit development project reference must be configured.',
      sanitizedDatabaseUrl: sanitized,
    };
  }

  // 6. Expected Project Reference format check
  const validRefPattern = /^[a-z0-9_-]{3,64}$/;
  if (!validRefPattern.test(expectedRef)) {
    return {
      allowed: false,
      code: 'PROJECT_REF_MALFORMED',
      reason: `Execution blocked: DEV_SUPABASE_PROJECT_REF ("${expectedRef}") is malformed. Expected an alphanumeric identifier (3-64 chars).`,
      sanitizedDatabaseUrl: sanitized,
    };
  }

  // 7. Production-looking URL Heuristics
  const prodPattern = /(^|[.-_])(prod|production|live|prd)([.-_]|$)/i;
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(dbUrl);
  } catch {
    return {
      allowed: false,
      code: 'INVALID_DATABASE_URL',
      reason: 'DATABASE_URL could not be parsed as a valid URL.',
      sanitizedDatabaseUrl: sanitized,
    };
  }

  if (prodPattern.test(parsedUrl.hostname) || prodPattern.test(parsedUrl.pathname)) {
    return {
      allowed: false,
      code: 'PRODUCTION_URL_BLOCKED',
      reason: `Execution blocked: DATABASE_URL host ("${parsedUrl.hostname}") contains a production keyword.`,
      sanitizedDatabaseUrl: sanitized,
    };
  }

  // 8. Project Reference extraction & matching
  const extractedRef = extractProjectRefFromUrl(dbUrl);
  if (!extractedRef) {
    return {
      allowed: false,
      code: 'PROJECT_REF_MISMATCH',
      reason: `Execution blocked: DATABASE_URL cannot be positively identified as the allowlisted development project. Expected "${expectedRef}".`,
      sanitizedDatabaseUrl: sanitized,
    };
  }

  if (extractedRef !== expectedRef) {
    return {
      allowed: false,
      code: 'PROJECT_REF_MISMATCH',
      reason: `Execution blocked: DATABASE_URL project reference mismatch. Expected "${expectedRef}", but connection targets "${extractedRef}".`,
      extractedProjectRef: extractedRef,
      sanitizedDatabaseUrl: sanitized,
    };
  }

  // 9. DIRECT_URL validation (if provided)
  const directUrl = (config.directUrl || '').trim();
  if (directUrl) {
    try {
      const parsedDirect = new URL(directUrl);
      if (prodPattern.test(parsedDirect.hostname) || prodPattern.test(parsedDirect.pathname)) {
        return {
          allowed: false,
          code: 'DIRECT_URL_PRODUCTION_BLOCKED',
          reason: `Execution blocked: DIRECT_URL host ("${parsedDirect.hostname}") contains a production keyword.`,
          sanitizedDatabaseUrl: sanitized,
        };
      }

      const extractedDirectRef = extractProjectRefFromUrl(directUrl);
      if (extractedDirectRef && extractedDirectRef !== expectedRef) {
        return {
          allowed: false,
          code: 'DIRECT_URL_MISMATCH',
          reason: `Execution blocked: DIRECT_URL project reference mismatch. Expected "${expectedRef}", but direct connection targets "${extractedDirectRef}".`,
          extractedProjectRef: extractedDirectRef,
          sanitizedDatabaseUrl: sanitized,
        };
      }
    } catch {
      return {
        allowed: false,
        code: 'INVALID_DATABASE_URL',
        reason: 'DIRECT_URL could not be parsed as a valid URL.',
        sanitizedDatabaseUrl: sanitized,
      };
    }
  }

  // All safety checks passed
  return {
    allowed: true,
    code: 'ALLOWED',
    reason: 'Safety guardrails verified. Target matches allowlisted development project reference.',
    extractedProjectRef: extractedRef,
    sanitizedDatabaseUrl: sanitized,
  };
}

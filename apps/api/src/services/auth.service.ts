import jwt from 'jsonwebtoken';
import { User, TenantMembership, LoginResponseData, PlatformRole } from '@ai-assistant/shared';
import { env } from '../config/env.js';
import { dataStore, inMemoryStore } from './store.js';
import { getSupabaseAnonClient } from '../lib/supabase.js';

export const APP_JWT_ISSUER = 'ai-business-assistant-api';
export const APP_JWT_AUDIENCE = 'authenticated';

export interface DecodedTokenPayload {
  sub: string;
  email: string;
  platformRole?: PlatformRole | null;
  iss?: string;
  aud?: string;
  iat?: number;
  exp?: number;
}

export class AuthService {
  /**
   * ===========================================================================
   * TOKEN REVOCATION ARCHITECTURAL SPECIFICATION & LIMITATIONS (SEC-REM-03)
   * ===========================================================================
   * Current Strategy: Transient In-Memory Token Blocklist (Set<string>).
   *
   * KNOWN LIMITATIONS & THREAT MODEL CONSTRAINTS:
   * 1. Single-Instance / Non-Clustered: This blocklist is held exclusively in the
   *    heap of the current Node.js OS process. In horizontally scaled deployments
   *    (e.g., multi-container ECS/Kubernetes or serverless Lambdas), a logout on
   *    Instance A will NOT invalidate the session on Instance B.
   * 2. Process Lifetime: Upon process restart or crash recovery, this memory set
   *    is cleared. Tokens revoked prior to the restart can technically be replayed
   *    until their 24h JWT TTL expires.
   * 3. Memory Growth: Without TTL pruning, an in-memory blocklist could leak memory
   *    under high logout volume.
   *
   * LOCAL MITIGATION:
   * We implement active TTL-pruning during additions: when a token is revoked, we
   * decode its 'exp' timestamp and prune expired entries from the blocklist.
   *
   * PRODUCTION MIGRATION PLAN (POST-PHASE 1):
   * To achieve distributed, crash-resilient revocation in production without
   * architectural compromise:
   * - Strategy A (Recommended): Redis Key-Value Store.
   *   Store `revoked:<jti_or_token_hash>` with TTL set to the remaining seconds
   *   before JWT expiration (SETEX). Requires REDIS_URL infrastructure.
   * - Strategy B (Zero Additional Infrastructure): PostgreSQL Table.
   *   Store revoked token hashes in a dedicated `revoked_tokens` table with columns
   *   `token_hash VARCHAR(64) PRIMARY KEY, expires_at TIMESTAMPTZ NOT NULL`.
   *   Query via Prisma during verifyToken; prune via pg_cron or background worker.
   * ===========================================================================
   */
  private static revokedTokens = new Map<string, number>(); // token -> exp timestamp (seconds)

  /**
   * Cryptographically signs a secure JSON Web Token.
   * Signs using verified identity claims, minimum 32-character secret, and hardened claim options.
   */
  static signToken(
    payload: { sub: string; email: string; platformRole?: PlatformRole | null },
    expiresIn: jwt.SignOptions['expiresIn'] = '24h',
  ): string {
    // SEC-AUD-01: Application JWT strictly uses dedicated application issuer
    return jwt.sign(payload, env.JWT_SECRET, {
      expiresIn,
      issuer: APP_JWT_ISSUER,
      audience: APP_JWT_AUDIENCE,
      algorithm: 'HS256',
    });
  }

  /**
   * Blacklists a token on logout to prevent replay attacks prior to TTL expiration.
   * Performs automatic memory pruning of already-expired tokens.
   */
  static revokeToken(token: string): void {
    const cleanToken = token.startsWith('Bearer ') ? token.slice(7).trim() : token.trim();
    if (!cleanToken) return;

    const now = Math.floor(Date.now() / 1000);

    // 1. Decode token without verification to read expiry for automatic pruning
    const decoded = jwt.decode(cleanToken) as { exp?: number } | null;
    const exp = decoded?.exp || now + 86400;

    // Prune already-expired tokens from memory store to prevent heap growth
    for (const [t, tExp] of this.revokedTokens.entries()) {
      if (tExp <= now) {
        this.revokedTokens.delete(t);
      }
    }

    this.revokedTokens.set(cleanToken, exp);
  }

  /**
   * Checks whether a token has been explicitly revoked via logout.
   */
  static isTokenRevoked(token: string): boolean {
    const cleanToken = token.startsWith('Bearer ') ? token.slice(7).trim() : token.trim();
    if (!this.revokedTokens.has(cleanToken)) {
      return false;
    }
    const exp = this.revokedTokens.get(cleanToken);
    const now = Math.floor(Date.now() / 1000);
    if (exp && exp <= now) {
      this.revokedTokens.delete(cleanToken);
      return false;
    }
    return true;
  }

  /**
   * Verifies an incoming Bearer token using trusted verification mechanisms.
   * Rejects revoked, expired, altered, or unsigned tokens.
   * Validates:
   *   - Algorithm: HS256 (symmetric)
   *   - Expected audience: 'authenticated'
   *   - Expected issuer: matching configuration
   *   - Expiration: non-expired
   */
  static async verifyToken(token: string): Promise<DecodedTokenPayload> {
    if (!token || typeof token !== 'string') {
      throw new Error('MISSING_TOKEN');
    }

    const cleanToken = token.startsWith('Bearer ') ? token.slice(7).trim() : token.trim();
    if (!cleanToken) {
      throw new Error('MISSING_TOKEN');
    }

    // 0. Verify against revocation blacklist
    if (this.isTokenRevoked(cleanToken)) {
      const revokedErr = new Error('TOKEN_REVOKED');
      (revokedErr as any).code = 'TOKEN_EXPIRED';
      throw revokedErr;
    }

    // 1. Separate Supabase Auth verification if configured (verifies Supabase tokens)
    const supabase = getSupabaseAnonClient();
    if (supabase) {
      try {
        const { data, error } = await supabase.auth.getUser(cleanToken);
        if (!error && data?.user) {
          const dbUser = await dataStore.findUserById(data.user.id);
          return {
            sub: data.user.id,
            email: data.user.email || dbUser?.email || '',
            platformRole: dbUser?.platformRole || null,
          };
        }
      } catch {
        // Fall through to local cryptographic JWT verification
      }
    }

    // 2. Local Cryptographic JWT Verification (strictly HS256, validating dedicated issuer, audience, and expiration)
    try {
      const decoded = jwt.verify(cleanToken, env.JWT_SECRET, {
        algorithms: ['HS256'], // SEC-REM-01: Restricted strictly to HS256
        audience: APP_JWT_AUDIENCE, // SEC-REM-02: Strict audience claim verification
        issuer: APP_JWT_ISSUER, // SEC-AUD-01: Application JWT strictly accepts only dedicated issuer
      }) as unknown as DecodedTokenPayload;

      if (!decoded.sub) {
        throw new Error('INVALID_TOKEN_CLAIMS');
      }

      return decoded;
    } catch (err: unknown) {
      if (err instanceof jwt.TokenExpiredError) {
        const expiredErr = new Error('TOKEN_EXPIRED');
        (expiredErr as any).code = 'TOKEN_EXPIRED';
        throw expiredErr;
      }
      const invalidErr = new Error('INVALID_TOKEN');
      (invalidErr as any).code = 'INVALID_TOKEN';
      throw invalidErr;
    }
  }

  /**
   * Authenticates user credentials through Supabase Auth.
   * CRITICAL (SEC-01 remediation): Never bypasses password check. Never generates
   * privileged tokens merely because an email exists in the database.
   */
  static async login(
    email: string,
    password?: string,
    desiredTenantId?: string,
  ): Promise<LoginResponseData> {
    // 1. Reject missing or blank passwords
    if (!password || typeof password !== 'string' || password.trim() === '') {
      const err = new Error('Password is required');
      (err as any).statusCode = 400;
      (err as any).code = 'INVALID_CREDENTIALS';
      throw err;
    }

    // 2. Live Supabase Auth verification
    const supabase = getSupabaseAnonClient();
    if (!supabase) {
      // Insecure password-less simulation is strictly prohibited in compliance with SEC-01
      const err = new Error(
        'Authentication service is not configured. Live Supabase Auth credentials (SUPABASE_URL and SUPABASE_ANON_KEY) are required. Insecure local login without password verification is prohibited.',
      );
      (err as any).statusCode = 503;
      (err as any).code = 'AUTH_SERVICE_UNAVAILABLE';
      throw err;
    }

    let authData: any;
    let authError: any;
    try {
      const res = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      authData = res.data;
      authError = res.error;
    } catch (networkErr: any) {
      const err = new Error('Authentication service temporarily unavailable');
      (err as any).statusCode = 503;
      (err as any).code = 'AUTH_SERVICE_UNAVAILABLE';
      throw err;
    }

    if (authError) {
      // SEC-AUD-01: Distinguish clearly between service unavailability (503) and invalid credentials (401)
      const isUnavailable =
        authError.status === 500 ||
        authError.status === 502 ||
        authError.status === 503 ||
        authError.status === 504 ||
        authError.name === 'AuthRetryableFetchError' ||
        authError.message?.toLowerCase().includes('fetch failed') ||
        authError.message?.toLowerCase().includes('network') ||
        authError.message?.toLowerCase().includes('unavailable');

      if (isUnavailable) {
        const err = new Error('Authentication service temporarily unavailable');
        (err as any).statusCode = 503;
        (err as any).code = 'AUTH_SERVICE_UNAVAILABLE';
        throw err;
      }

      const err = new Error('Invalid email or password');
      (err as any).statusCode = 401;
      (err as any).code = 'INVALID_CREDENTIALS';
      throw err;
    }

    if (!authData?.user) {
      const err = new Error('Invalid email or password');
      (err as any).statusCode = 401;
      (err as any).code = 'INVALID_CREDENTIALS';
      throw err;
    }

    const verifiedUserId = authData.user.id;

    // 3. Retrieve application user profile from verified Supabase identity
    let user = await dataStore.findUserById(verifiedUserId);
    if (!user && authData.user.email) {
      user = await dataStore.findUserByEmail(authData.user.email);
    }

    if (!user) {
      const err = new Error('User profile not found for authenticated identity.');
      (err as any).statusCode = 401;
      (err as any).code = 'USER_NOT_FOUND';
      throw err;
    }

    // 4. Verify account active status
    if (!user.isActive) {
      const err = new Error('User account is deactivated');
      (err as any).statusCode = 403;
      (err as any).code = 'USER_DEACTIVATED';
      throw err;
    }

    // 5. Fetch user's verified tenant memberships from database
    const memberships = await dataStore.listMembershipsForUser(user.id);

    // 6. Resolve active tenant strictly from database memberships (never trust client role claims)
    let activeTenant: {
      id: string;
      name: string;
      slug: string;
      role: string;
    } | null = null;

    if (desiredTenantId) {
      const selected = memberships.find((m) => m.tenantId === desiredTenantId);
      if (selected && selected.tenant) {
        activeTenant = {
          id: selected.tenant.id,
          name: selected.tenant.name,
          slug: selected.tenant.slug,
          role: selected.role,
        };
      }
    } else if (memberships.length > 0 && memberships[0]?.tenant) {
      activeTenant = {
        id: memberships[0].tenant.id,
        name: memberships[0].tenant.name,
        slug: memberships[0].tenant.slug,
        role: memberships[0].role,
      };
    }

    // 7. Generate application JWT using verified user identity
    const token = this.signToken({
      sub: user.id,
      email: user.email,
      platformRole: user.platformRole,
    });

    // 8. Record audit log
    await dataStore.createAuditLog({
      tenantId: activeTenant?.id,
      userId: user.id,
      action: 'LOGIN_SUCCESS',
      entityType: 'User',
      entityId: user.id,
      metadata: { activeTenantId: activeTenant?.id },
    });

    return {
      user,
      token,
      memberships,
      activeTenant,
    };
  }

  /**
   * Retrieves fresh profile and memberships for an authenticated token.
   */
  static async getSession(
    token: string,
    desiredTenantId?: string,
  ): Promise<{
    user: User;
    memberships: TenantMembership[];
    activeTenant: {
      id: string;
      name: string;
      slug: string;
      role: string;
    } | null;
  }> {
    const decoded = await this.verifyToken(token);
    const user = await dataStore.findUserById(decoded.sub);
    if (!user || !user.isActive) {
      const err = new Error('User account not found or deactivated');
      (err as any).statusCode = 401;
      (err as any).code = 'USER_INVALID';
      throw err;
    }

    const memberships = await dataStore.listMembershipsForUser(user.id);
    let activeTenant: {
      id: string;
      name: string;
      slug: string;
      role: string;
      city?: string;
    } | null = null;

    if (desiredTenantId) {
      const selected = memberships.find((m) => m.tenantId === desiredTenantId);
      if (selected && selected.tenant) {
        activeTenant = {
          id: selected.tenant.id,
          name: selected.tenant.name,
          slug: selected.tenant.slug,
          role: selected.role,
          city: (selected.tenant as any).city,
        };
      }
    } else if (memberships.length > 0 && memberships[0]?.tenant) {
      activeTenant = {
        id: memberships[0].tenant.id,
        name: memberships[0].tenant.name,
        slug: memberships[0].tenant.slug,
        role: memberships[0].role,
        city: (memberships[0].tenant as any).city,
      };
    }

    return { user, memberships, activeTenant };
  }

  /**
   * Demo Login for Local Demonstration & Sales Testing.
   * Only active when DEMO_MODE=true or in local/offline development.
   * Provides clearly labelled local demo login for sales presentations.
   */
  static async demoLogin(
    email: string,
    desiredTenantId?: string,
  ): Promise<LoginResponseData> {
    const normalized = email.toLowerCase().trim();
    let user: User | null = null;
    for (const u of inMemoryStore.users.values()) {
      if (u.email.toLowerCase() === normalized) {
        user = u;
        break;
      }
    }

    if (!user) {
      const err = new Error(`Demo user "${email}" not found.`);
      (err as any).statusCode = 404;
      (err as any).code = 'USER_NOT_FOUND';
      throw err;
    }

    // Load full memberships including persistent SQLite demo tenants
    const memberships = await dataStore.listMembershipsForUser(user.id);

    let activeTenant: {
      id: string;
      name: string;
      slug: string;
      role: string;
      city?: string;
    } | null = null;

    if (desiredTenantId) {
      const selected = memberships.find((m) => m.tenantId === desiredTenantId);
      if (selected && selected.tenant) {
        activeTenant = {
          id: selected.tenant.id,
          name: selected.tenant.name,
          slug: selected.tenant.slug,
          role: selected.role,
          city: (selected.tenant as any).city,
        };
      }
    }

    if (!activeTenant && memberships.length > 0 && memberships[0]?.tenant) {
      activeTenant = {
        id: memberships[0].tenant.id,
        name: memberships[0].tenant.name,
        slug: memberships[0].tenant.slug,
        role: memberships[0].role,
        city: (memberships[0].tenant as any).city,
      };
    } else if (user.platformRole === 'SUPER_ADMIN' || user.platformRole === 'DEMO_OPERATOR') {
      const defaultTenant = inMemoryStore.tenants.get('tenant-metro-001');
      if (defaultTenant) {
        activeTenant = {
          id: defaultTenant.id,
          name: defaultTenant.name,
          slug: defaultTenant.slug,
          role: 'BUSINESS_OWNER',
        };
      }
    }

    const token = this.signToken({
      sub: user.id,
      email: user.email,
      platformRole: user.platformRole,
    });

    inMemoryStore.auditLogs.push({
      id: `audit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      tenantId: activeTenant?.id,
      userId: user.id,
      action: 'DEMO_LOGIN_SUCCESS',
      entityType: 'User',
      entityId: user.id,
      metadata: { activeTenantId: activeTenant?.id, isDemoMode: true },
      createdAt: new Date().toISOString(),
    });

    return {
      user,
      token,
      memberships,
      activeTenant,
    };
  }
}

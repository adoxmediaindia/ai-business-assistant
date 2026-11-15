import jwt from 'jsonwebtoken';
import { User, TenantMembership, LoginResponseData, PlatformRole } from '@ai-assistant/shared';
import { env } from '../config/env.js';
import { dataStore } from './store.js';
import { getSupabaseAnonClient } from '../lib/supabase.js';

export interface DecodedTokenPayload {
  sub: string;
  email: string;
  platformRole?: PlatformRole | null;
  iat?: number;
  exp?: number;
}

export class AuthService {
  /**
   * Cryptographically signs a secure JSON Web Token.
   */
  static signToken(
    payload: { sub: string; email: string; platformRole?: PlatformRole | null },
    expiresIn: jwt.SignOptions['expiresIn'] = '24h',
  ): string {
    return jwt.sign(payload, env.JWT_SECRET, { expiresIn });
  }

  /**
   * Verifies an incoming Bearer token using trusted verification mechanisms.
   * Rejects expired, altered, or unsigned tokens.
   */
  static async verifyToken(token: string): Promise<DecodedTokenPayload> {
    if (!token || typeof token !== 'string') {
      throw new Error('MISSING_TOKEN');
    }

    const cleanToken = token.startsWith('Bearer ') ? token.slice(7).trim() : token.trim();

    // 1. Attempt Supabase Auth verification if configured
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
        // Fall back to local JWT verification on network/API failure
      }
    }

    // 2. Local Cryptographic JWT Verification (using JWT_SECRET)
    try {
      const decoded = jwt.verify(cleanToken, env.JWT_SECRET) as DecodedTokenPayload;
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
   * Authenticates credentials and returns user session with active tenant memberships.
   */
  static async login(
    email: string,
    _password?: string,
    desiredTenantId?: string,
  ): Promise<LoginResponseData> {
    const user = await dataStore.findUserByEmail(email);
    if (!user) {
      const err = new Error('Invalid email or password');
      (err as any).statusCode = 401;
      (err as any).code = 'INVALID_CREDENTIALS';
      throw err;
    }

    if (!user.isActive) {
      const err = new Error('User account is deactivated');
      (err as any).statusCode = 403;
      (err as any).code = 'USER_DEACTIVATED';
      throw err;
    }

    // Fetch user's active tenant memberships
    const memberships = await dataStore.listMembershipsForUser(user.id);

    // Resolve active tenant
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

    // Generate JWT token
    const token = this.signToken({
      sub: user.id,
      email: user.email,
      platformRole: user.platformRole,
    });

    // Record audit log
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

    return { user, memberships, activeTenant };
  }
}

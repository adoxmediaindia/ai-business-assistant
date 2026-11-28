import { Request, Response, NextFunction } from 'express';
import {
  TenantRole,
  PlatformRole,
  ROLE_PERMISSIONS,
  TenantContext,
  ApiErrorResponse,
} from '@ai-assistant/shared';
import { AuthService } from '../services/auth.service.js';
import { dataStore } from '../services/store.js';

function sendAuthError(res: Response, statusCode: number, code: string, message: string): void {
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
 * Middleware requiring a valid, verified JWT token.
 * Extracts user identity from token claims and loads user profile from DB.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  let token: string | undefined;
  const authHeader = req.headers.authorization;

  if (authHeader !== undefined) {
    if (!authHeader.startsWith('Bearer ')) {
      sendAuthError(
        res,
        401,
        'UNAUTHORIZED',
        'Authentication required. Please provide a valid Bearer token in the Authorization header.',
      );
      return;
    }
    token = authHeader.slice(7).trim();
    if (!token) {
      sendAuthError(res, 401, 'INVALID_TOKEN', 'Malformed or empty Bearer token.');
      return;
    }
  } else if (req.cookies && req.cookies['ai_session_token']) {
    token = req.cookies['ai_session_token'];
  }

  if (!token) {
    sendAuthError(
      res,
      401,
      'UNAUTHORIZED',
      'Authentication required. Please provide a valid Bearer token in the Authorization header or session cookie.',
    );
    return;
  }

  try {
    const payload = await AuthService.verifyToken(token);
    const user = await dataStore.findUserById(payload.sub);

    if (!user) {
      sendAuthError(
        res,
        401,
        'USER_NOT_FOUND',
        'User profile associated with token does not exist.',
      );
      return;
    }

    if (!user.isActive) {
      sendAuthError(res, 403, 'USER_DEACTIVATED', 'This user account has been deactivated.');
      return;
    }

    req.auth = { user, token };
    next();
  } catch (err: any) {
    if (err.code === 'TOKEN_EXPIRED') {
      sendAuthError(
        res,
        401,
        'TOKEN_EXPIRED',
        'Your authentication token has expired. Please sign in again.',
      );
      return;
    }
    sendAuthError(
      res,
      401,
      'INVALID_TOKEN',
      'Token verification failed. Invalid or corrupted credentials.',
    );
  }
}

/**
 * Middleware requiring verified Tenant Context.
 * NEVER trusts an arbitrary x-tenant-id header.
 * Cross-references requested tenant against verified DB memberships.
 */
export async function requireTenant(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  // Ensure user is authenticated first
  if (!req.auth || !req.auth.user) {
    await requireAuth(req, res, async () => {
      await processTenantContext(req, res, next);
    });
    return;
  }

  await processTenantContext(req, res, next);
}

async function processTenantContext(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const user = req.auth!.user;
  const requestedTenantId =
    (req.headers['x-tenant-id'] as string) || req.params.tenantId || (req.query.tenantId as string);

  // 1. If explicit tenant requested via header / param:
  if (requestedTenantId && requestedTenantId.trim().length > 0) {
    const tenantId = requestedTenantId.trim();

    // Query DB for verified membership
    const membership = await dataStore.findMembership(tenantId, user.id);

    if (membership && membership.status === 'ACTIVE') {
      const permissions = ROLE_PERMISSIONS[membership.role] || [];
      const tenantContext: TenantContext = {
        tenantId,
        userId: user.id,
        role: membership.role,
        platformRole: user.platformRole,
        membershipId: membership.id,
        permissions: permissions as any,
      };
      req.tenantContext = tenantContext;
      next();
      return;
    }

    // Platform Super Admin override privilege
    if (user.platformRole === 'SUPER_ADMIN') {
      const tenant = await dataStore.findTenantById(tenantId);
      if (tenant) {
        req.tenantContext = {
          tenantId,
          userId: user.id,
          role: 'BUSINESS_OWNER',
          platformRole: 'SUPER_ADMIN',
          permissions: Object.values(ROLE_PERMISSIONS.SUPER_ADMIN) as any,
        };
        next();
        return;
      }
    }

    // Audit unauthorized cross-tenant attempt
    await dataStore.createAuditLog({
      tenantId,
      userId: user.id,
      action: 'UNAUTHORIZED_CROSS_TENANT_ACCESS_ATTEMPT',
      entityType: 'Tenant',
      entityId: tenantId,
      metadata: { requestedTenantId: tenantId, userEmail: user.email },
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    // REJECT UNAUTHORIZED CROSS-TENANT REQUEST
    sendAuthError(
      res,
      403,
      'FORBIDDEN_CROSS_TENANT_ACCESS',
      `Access Denied: You do not have an active membership in tenant "${tenantId}".`,
    );
    return;
  }

  // 2. If NO tenant requested, resolve user's available memberships
  const memberships = await dataStore.listMembershipsForUser(user.id);

  if (memberships.length === 1 && memberships[0]) {
    const mem = memberships[0];
    const permissions = ROLE_PERMISSIONS[mem.role] || [];
    req.tenantContext = {
      tenantId: mem.tenantId,
      userId: user.id,
      role: mem.role,
      platformRole: user.platformRole,
      membershipId: mem.id,
      permissions: permissions as any,
    };
    next();
    return;
  }

  if (memberships.length > 1) {
    sendAuthError(
      res,
      400,
      'AMBIGUOUS_TENANT_CONTEXT',
      'You are a member of multiple tenants. Please specify the target tenant using the "x-tenant-id" header.',
    );
    return;
  }

  // User has 0 tenant memberships
  if (user.platformRole === 'SUPER_ADMIN') {
    next();
    return;
  }

  sendAuthError(
    res,
    403,
    'NO_TENANT_MEMBERSHIP',
    'Your user account is not associated with any active business tenant.',
  );
}

/**
 * Middleware requiring specific tenant-level role(s).
 * Must be preceded by requireTenant.
 */
export function requireRole(allowedRoles: TenantRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.tenantContext) {
      sendAuthError(
        res,
        403,
        'TENANT_CONTEXT_REQUIRED',
        'Valid tenant context is required before checking roles.',
      );
      return;
    }

    // Super Admin platform role bypasses tenant role restrictions
    if (req.auth?.user.platformRole === 'SUPER_ADMIN') {
      next();
      return;
    }

    if (!allowedRoles.includes(req.tenantContext.role as TenantRole)) {
      sendAuthError(
        res,
        403,
        'INSUFFICIENT_ROLE',
        `Forbidden: This action requires role "${allowedRoles.join(' or ')}". Current role: "${req.tenantContext.role}".`,
      );
      return;
    }

    next();
  };
}

/**
 * Middleware requiring specific platform-level role(s).
 * Must be preceded by requireAuth.
 */
export function requirePlatformRole(allowedRoles: PlatformRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth || !req.auth.user) {
      sendAuthError(res, 401, 'UNAUTHORIZED', 'Authentication required.');
      return;
    }

    const platformRole = req.auth.user.platformRole;
    if (!platformRole || !allowedRoles.includes(platformRole)) {
      sendAuthError(
        res,
        403,
        'INSUFFICIENT_PLATFORM_ROLE',
        `Forbidden: This platform action requires platform role "${allowedRoles.join(' or ')}".`,
      );
      return;
    }

    next();
  };
}

import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services/auth.service.js';
import { dataStore } from '../services/store.js';
import { ROLE_PERMISSIONS, TenantContext } from '@ai-assistant/shared';

export { requireAuth, requireTenant, requireRole, requirePlatformRole } from './auth.js';

/**
 * Optional Tenant Context Middleware for public/semi-public routes.
 * If a valid Bearer token is provided, derives and mounts tenant context.
 * Does not block if unauthenticated.
 */
export async function optionalTenantContextMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next();
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    next();
    return;
  }

  try {
    const payload = await AuthService.verifyToken(token);
    const user = await dataStore.findUserById(payload.sub);
    if (user && user.isActive) {
      req.auth = { user, token };

      const requestedTenantId =
        (req.headers['x-tenant-id'] as string) || (req.query.tenantId as string);

      if (requestedTenantId) {
        const mem = await dataStore.findMembership(requestedTenantId.trim(), user.id);
        if (mem && mem.status === 'ACTIVE') {
          const tenantContext: TenantContext = {
            tenantId: requestedTenantId.trim(),
            userId: user.id,
            role: mem.role,
            platformRole: user.platformRole,
            membershipId: mem.id,
            permissions: (ROLE_PERMISSIONS[mem.role] || []) as any,
          };
          req.tenantContext = tenantContext;
        }
      }
    }
  } catch {
    // Non-blocking for optional middleware
  }

  next();
}

import { Request, Response, NextFunction } from 'express';
import { TenantContext } from '@ai-assistant/shared';

/**
 * Tenant Context Middleware
 * Enforces multi-tenant isolation by extracting tenant identification from
 * headers or authorization context and mounting it on the Express request.
 */
export function tenantContextMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const headerTenantId = req.headers['x-tenant-id'];

  if (typeof headerTenantId === 'string' && headerTenantId.trim().length > 0) {
    const tenantContext: TenantContext = {
      tenantId: headerTenantId.trim(),
      userId: (req.headers['x-user-id'] as string) || 'anonymous',
      role: (req.headers['x-user-role'] as string) || 'OPERATIONS_MANAGER',
    };
    req.tenantContext = tenantContext;
  }

  next();
}

/**
 * Guard middleware requiring tenant context for protected multi-tenant endpoints.
 */
export function requireTenant(req: Request, res: Response, next: NextFunction): void {
  if (!req.tenantContext || !req.tenantContext.tenantId) {
    res.status(403).json({
      success: false,
      error: {
        code: 'TENANT_CONTEXT_REQUIRED',
        message: 'A valid Tenant context (x-tenant-id) is required to access this resource.',
      },
      meta: {
        timestamp: new Date().toISOString(),
      },
    });
    return;
  }
  next();
}

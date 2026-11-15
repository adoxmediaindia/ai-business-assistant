import { Router, Request, Response } from 'express';
import {
  ProvisionTenantSchema,
  InviteMemberSchema,
  ApiSuccessResponse,
} from '@ai-assistant/shared';
import {
  requireAuth,
  requireTenant,
  requireRole,
  requirePlatformRole,
} from '../middleware/auth.js';
import { TenantService } from '../services/tenant.service.js';
import { dataStore } from '../services/store.js';

export const tenantsRouter = Router();

// POST /api/v1/tenants (Provisioning — Restricted to Platform Roles)
tenantsRouter.post(
  '/',
  requireAuth,
  requirePlatformRole(['SUPER_ADMIN', 'DEMO_OPERATOR']),
  async (req: Request, res: Response, next) => {
    try {
      const validated = ProvisionTenantSchema.parse(req.body);
      const creator = req.auth!.user;

      const result = await TenantService.provisionTenant(
        validated,
        creator,
        req.ip,
        req.get('user-agent'),
      );

      const response: ApiSuccessResponse<typeof result> = {
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      };
      res.status(201).json(response);
    } catch (err) {
      next(err);
    }
  },
);

// GET /api/v1/tenants/current
tenantsRouter.get(
  '/current',
  requireAuth,
  requireTenant,
  async (req: Request, res: Response, next) => {
    try {
      const tenantId = req.tenantContext!.tenantId;
      const tenant = await TenantService.getTenantById(tenantId);

      if (!tenant) {
        res.status(404).json({
          success: false,
          error: { code: 'TENANT_NOT_FOUND', message: 'Tenant record not found.' },
          meta: { timestamp: new Date().toISOString() },
        });
        return;
      }

      res.status(200).json({
        success: true,
        data: {
          tenant,
          context: req.tenantContext,
        },
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  },
);

// GET /api/v1/tenants/current/members
tenantsRouter.get(
  '/current/members',
  requireAuth,
  requireTenant,
  async (req: Request, res: Response, next) => {
    try {
      const tenantId = req.tenantContext!.tenantId;
      const members = await TenantService.getTenantMembers(tenantId);

      res.status(200).json({
        success: true,
        data: members,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  },
);

// POST /api/v1/tenants/current/members/invite (Owner-only staff invitation)
tenantsRouter.post(
  '/current/members/invite',
  requireAuth,
  requireTenant,
  requireRole(['BUSINESS_OWNER']),
  async (req: Request, res: Response, next) => {
    try {
      const validated = InviteMemberSchema.parse(req.body);
      const tenantId = req.tenantContext!.tenantId;
      const actor = req.auth!.user;

      const result = await TenantService.inviteMember(
        tenantId,
        validated.email,
        validated.role,
        actor,
      );

      res.status(201).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  },
);

// GET /api/v1/tenants/current/audit-logs (Owner-only audit log inspection)
tenantsRouter.get(
  '/current/audit-logs',
  requireAuth,
  requireTenant,
  requireRole(['BUSINESS_OWNER']),
  async (req: Request, res: Response, next) => {
    try {
      const tenantId = req.tenantContext!.tenantId;
      const logs = await dataStore.listAuditLogs(tenantId);

      res.status(200).json({
        success: true,
        data: logs,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  },
);

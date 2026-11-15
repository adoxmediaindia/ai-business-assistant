import { Router, Request, Response } from 'express';
import { LoginSchema, ApiSuccessResponse } from '@ai-assistant/shared';
import { AuthService } from '../services/auth.service.js';
import { requireAuth } from '../middleware/auth.js';
import { dataStore } from '../services/store.js';

export const authRouter = Router();

// POST /api/v1/auth/login
authRouter.post('/login', async (req: Request, res: Response, next) => {
  try {
    const validated = LoginSchema.parse(req.body);
    const result = await AuthService.login(validated.email, validated.password, validated.tenantId);

    const response: ApiSuccessResponse<typeof result> = {
      success: true,
      data: result,
      meta: {
        timestamp: new Date().toISOString(),
      },
    };
    res.status(200).json(response);
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/auth/logout
authRouter.post('/logout', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const user = req.auth!.user;
    await dataStore.createAuditLog({
      userId: user.id,
      tenantId: req.tenantContext?.tenantId,
      action: 'LOGOUT',
      entityType: 'User',
      entityId: user.id,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    res.status(200).json({
      success: true,
      data: { message: 'Successfully logged out.' },
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/auth/me
authRouter.get('/me', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const user = req.auth!.user;
    const requestedTenantId = req.headers['x-tenant-id'] as string | undefined;
    const session = await AuthService.getSession(req.auth!.token, requestedTenantId);

    res.status(200).json({
      success: true,
      data: {
        user,
        memberships: session.memberships,
        activeTenant: session.activeTenant,
      },
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/auth/memberships
authRouter.get('/memberships', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const user = req.auth!.user;
    const memberships = await dataStore.listMembershipsForUser(user.id);

    res.status(200).json({
      success: true,
      data: memberships,
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (err) {
    next(err);
  }
});

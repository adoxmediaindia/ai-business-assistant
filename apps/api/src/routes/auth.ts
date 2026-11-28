import { Router, Request, Response } from 'express';
import { LoginSchema, ApiSuccessResponse } from '@ai-assistant/shared';
import { AuthService } from '../services/auth.service.js';
import { requireAuth } from '../middleware/auth.js';
import { dataStore } from '../services/store.js';
import { env } from '../config/env.js';

export const authRouter = Router();

// POST /api/v1/auth/login
authRouter.post('/login', async (req: Request, res: Response, next) => {
  try {
    const validated = LoginSchema.parse(req.body);
    const result = await AuthService.login(validated.email, validated.password, validated.tenantId);

    // Set secure HttpOnly session cookie
    res.cookie('ai_session_token', result.token, {
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000,
      path: '/',
    });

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

// POST /api/v1/auth/demo-login
authRouter.post('/demo-login', async (req: Request, res: Response, next) => {
  try {
    // Only allow demo login when DEMO_MODE is true, in non-production environments,
    // or when explicitly running in hosted demo (persistent or ephemeral) storage mode.
    const isHostedDemo =
      (env.FMCG_STORAGE_MODE === 'demo_persistent_sqlite' && env.ALLOW_HOSTED_DEMO_PERSISTENCE === 'true') ||
      (env.FMCG_STORAGE_MODE === 'demo_ephemeral_sqlite' && env.ALLOW_HOSTED_DEMO_EPHEMERAL === 'true');
    const isDemoAllowed = env.DEMO_MODE || env.NODE_ENV !== 'production' || isHostedDemo;
    if (!isDemoAllowed) {
      res.status(403).json({
        success: false,
        error: {
          code: 'DEMO_MODE_DISABLED',
          message: 'Demo login is disabled in this environment. Live Supabase credentials required.',
        },
      });
      return;
    }

    const { email, tenantId, pin } = req.body;
    const headerPin = req.headers['x-demo-pin'] as string | undefined;
    const providedPin = (typeof pin === 'string' && pin.trim()) ? pin.trim() : (typeof headerPin === 'string' ? headerPin.trim() : undefined);

    // Presentation Access PIN Gate: Protects preview deployments from public unauthorized use
    if (env.DEMO_ACCESS_PIN && env.DEMO_ACCESS_PIN.trim().length > 0) {
      if (!providedPin || providedPin !== env.DEMO_ACCESS_PIN.trim()) {
        res.status(401).json({
          success: false,
          error: {
            code: 'INVALID_DEMO_PIN',
            message: 'Presentation demo access requires a valid access PIN.',
          },
        });
        return;
      }
    }

    if (!email) {
      res.status(400).json({ success: false, error: { message: 'Demo email is required' } });
      return;
    }
    const result = await AuthService.demoLogin(email, tenantId);

    // Set secure HttpOnly session cookie
    res.cookie('ai_session_token', result.token, {
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000,
      path: '/',
    });

    res.status(200).json({
      success: true,
      data: result,
      meta: { timestamp: new Date().toISOString(), isDemoLogin: true },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/auth/demo-pin-status
authRouter.get('/demo-pin-status', (_req: Request, res: Response) => {
  res.json({
    success: true,
    data: {
      pinRequired: Boolean(env.DEMO_ACCESS_PIN && env.DEMO_ACCESS_PIN.trim().length > 0),
    },
  });
});

// POST /api/v1/auth/logout
authRouter.post('/logout', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const user = req.auth!.user;

    // Invalidate/blacklist token immediately
    if (req.auth?.token) {
      AuthService.revokeToken(req.auth.token);
    }

    // Clear session cookie
    res.clearCookie('ai_session_token', {
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
    });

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
        token: req.auth!.token,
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

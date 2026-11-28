import { Router } from 'express';
import { healthRouter } from './health.js';
import { authRouter } from './auth.js';
import { tenantsRouter } from './tenants.js';
import { fmcgRouter } from './fmcg.js';
import { webhooksRouter } from './webhooks.js';

export const apiRouter = Router();

// Mount health check at root /health and /api/v1/health
apiRouter.use(healthRouter);

// API v1 routes prefix
const v1Router = Router();
v1Router.use(healthRouter);
v1Router.use('/auth', authRouter);
v1Router.use('/tenants', tenantsRouter);
v1Router.use('/fmcg/webhooks', webhooksRouter);
v1Router.use('/fmcg', fmcgRouter);

apiRouter.use('/api/v1', v1Router);

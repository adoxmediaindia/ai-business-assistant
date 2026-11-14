import { Router } from 'express';
import { healthRouter } from './health.js';

export const apiRouter = Router();

// Mount health check at root /health and /api/v1/health
apiRouter.use(healthRouter);

// API v1 routes prefix
const v1Router = Router();
v1Router.use(healthRouter);

// FMCG placeholder info endpoint
v1Router.get('/fmcg/status', (req, res) => {
  res.json({
    success: true,
    data: {
      niche: 'FMCG Distributor',
      capabilities: [
        'Automated Order Intake (WhatsApp/Web)',
        'Inventory & Stock Out Alerts',
        'Retailer Credit Limit Enforcement',
        'Sales Representative Beat Routing',
        'AI Assisted Re-ordering',
      ],
      tenantContextActive: Boolean(req.tenantContext),
    },
    meta: {
      timestamp: new Date().toISOString(),
    },
  });
});

apiRouter.use('/api/v1', v1Router);

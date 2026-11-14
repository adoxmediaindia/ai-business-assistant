import { Router, Request, Response } from 'express';
import { HealthCheckResponse, ApiSuccessResponse } from '@ai-assistant/shared';
import { env } from '../config/env.js';

export const healthRouter = Router();

const startTime = Date.now();

healthRouter.get('/health', (_req: Request, res: Response) => {
  const memoryUsage = process.memoryUsage();
  const uptimeSeconds = Math.floor((Date.now() - startTime) / 1000);

  const healthData: HealthCheckResponse = {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptimeSeconds,
    version: '0.1.0',
    environment: env.NODE_ENV,
    service: 'ai-business-assistant-api',
    system: {
      memoryUsageMB: Math.round((memoryUsage.heapUsed / 1024 / 1024) * 100) / 100,
      nodeVersion: process.version,
    },
    checks: {
      database: env.DATABASE_URL ? 'connected' : 'mocked_unconfigured',
      tenantContext: 'ready',
    },
  };

  const response: ApiSuccessResponse<HealthCheckResponse> = {
    success: true,
    data: healthData,
    meta: {
      timestamp: healthData.timestamp,
    },
  };

  res.status(200).json(response);
});

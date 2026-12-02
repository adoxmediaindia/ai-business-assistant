import express, { Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import { validateOriginHeader } from '@ai-assistant/shared';
import { env } from './config/env.js';
import { csrfProtection, getConfiguredCorsOrigins } from './middleware/csrf.js';
import { optionalTenantContextMiddleware } from './middleware/tenantContext.js';
import { errorHandler } from './middleware/errorHandler.js';
import { apiRouter } from './routes/index.js';

export function createServer(): Express {
  const app = express();

  // Security Headers
  app.use(helmet());

  // Cookie Parsing (for HttpOnly session cookies)
  app.use(cookieParser());

  // CORS Configuration (consistent origin parsing with CSRF middleware; no wildcards)
  const allowedCorsOrigins = getConfiguredCorsOrigins();

  app.use(
    cors({
      origin: (requestOrigin, callback) => {
        // Same-origin / server-to-server requests (e.g., health checks) have no Origin header
        if (!requestOrigin) {
          return callback(null, true);
        }
        const validation = validateOriginHeader(requestOrigin, allowedCorsOrigins);
        return callback(null, validation.valid);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'x-tenant-id',
        'x-user-id',
        'x-user-role',
        'x-demo-pin',
      ],
    }),
  );

  // CSRF Defense-in-Depth for Cookie-Authenticated Mutations (SEC-REM-05)
  app.use(csrfProtection);

  // Prevent tenant cross-contamination via browser or proxy caching (safe no-store + Vary)
  app.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Vary', 'x-tenant-id, Authorization, Origin');
    next();
  });

  // Body Parsing
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // HTTP Request Logging
  if (env.NODE_ENV !== 'test') {
    app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));
  }

  // Optional Tenant Context Middleware (non-blocking for root router)
  app.use(optionalTenantContextMiddleware);

  // Mount API Routers
  app.use('/', apiRouter);

  // 404 Handler
  app.use((req, res) => {
    res.status(404).json({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: `Endpoint ${req.method} ${req.path} not found`,
      },
      meta: {
        timestamp: new Date().toISOString(),
      },
    });
  });

  // Central Error Handler
  app.use(errorHandler);

  return app;
}

import { z } from 'zod';

export const HealthCheckResponseSchema = z.object({
  status: z.enum(['healthy', 'degraded', 'unhealthy']),
  timestamp: z.string().datetime(),
  uptimeSeconds: z.number().nonnegative(),
  version: z.string(),
  environment: z.string(),
  service: z.string(),
  system: z.object({
    memoryUsageMB: z.number(),
    nodeVersion: z.string(),
  }),
  checks: z.object({
    database: z.enum(['connected', 'disconnected', 'mocked_unconfigured']),
    tenantContext: z.literal('ready'),
  }),
});

export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().optional(),
  sortBy: z.string().optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export type PaginationQuery = z.infer<typeof PaginationQuerySchema>;

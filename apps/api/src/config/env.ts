import { z } from 'zod';
import dotenv from 'dotenv';
import crypto from 'node:crypto';

// Load .env file if present
dotenv.config();

// Ephemeral fallback secret generated uniquely per runtime process in test/dev if unset
const ephemeralDevSecret = crypto.randomBytes(32).toString('hex');

const emptyStringToUndefined = (val: unknown) =>
  typeof val === 'string' && val.trim() === '' ? undefined : val;

export const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    API_HOST: z.string().default('0.0.0.0'),
    CORS_ORIGIN: z.string().default('http://localhost:3000'),
    LOG_LEVEL: z.enum(['error', 'warn', 'info', 'http', 'debug']).default('info'),
    DATABASE_URL: z.preprocess(emptyStringToUndefined, z.string().optional()),
    DIRECT_URL: z.preprocess(emptyStringToUndefined, z.string().optional()),
    SUPABASE_URL: z.preprocess(emptyStringToUndefined, z.string().url().optional()),
    SUPABASE_ANON_KEY: z.preprocess(emptyStringToUndefined, z.string().optional()),
    SUPABASE_SERVICE_ROLE_KEY: z.preprocess(emptyStringToUndefined, z.string().optional()),
    SUPABASE_JWT_SECRET: z.preprocess(
      emptyStringToUndefined,
      z.string().min(32, 'SUPABASE_JWT_SECRET must be at least 32 characters').optional(),
    ),
    JWT_SECRET: z.preprocess(
      emptyStringToUndefined,
      z.string().min(32, 'JWT_SECRET must be at least 32 characters').optional(),
    ),
    COOKIE_SECRET: z.preprocess(
      emptyStringToUndefined,
      z.string().min(32, 'COOKIE_SECRET must be at least 32 characters').optional(),
    ),
    DEV_SUPABASE_PROJECT_REF: z.string().optional(),
    ALLOW_DESTRUCTIVE_DB_TESTS: z.string().optional(),
    FMCG_STORAGE_MODE: z
      .enum(['sqlite', 'postgres', 'demo_persistent_sqlite', 'demo_ephemeral_sqlite'])
      .default('sqlite'),
    ALLOW_HOSTED_DEMO_PERSISTENCE: z.string().optional(),
    ALLOW_HOSTED_DEMO_EPHEMERAL: z.string().optional(),
    DEMO_ACCESS_PIN: z.string().optional(),
    FMCG_DB_PATH: z.string().optional(),
    DEMO_MODE: z.coerce.boolean().default(true),
    WHATSAPP_LIVE_ENABLED: z.string().optional(),
    EXOTEL_LIVE_ENABLED: z.string().optional(),
    RAZORPAY_LIVE_ENABLED: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    // SEC-AUD-01: Reject identical JWT_SECRET and SUPABASE_JWT_SECRET to prevent cross-issuer confusion
    if (
      data.JWT_SECRET &&
      data.SUPABASE_JWT_SECRET &&
      data.JWT_SECRET === data.SUPABASE_JWT_SECRET
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_SECRET'],
        message:
          'JWT_SECRET and SUPABASE_JWT_SECRET must be distinct dedicated secrets to prevent cross-issuer token confusion.',
      });
    }

    // Explicit FMCG Storage Mode Safety Audit Checks
    if (data.NODE_ENV === 'production') {
      if (data.FMCG_STORAGE_MODE === 'sqlite') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['FMCG_STORAGE_MODE'],
          message:
            'FMCG_STORAGE_MODE=sqlite is permitted for local demo only. Production deployment requires a multi-tenant persistent database adapter (e.g., PostgreSQL). Silent fallback to local SQLite in production is prohibited.',
        });
      }

      if (data.FMCG_STORAGE_MODE === 'postgres') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['FMCG_STORAGE_MODE'],
          message:
            'PostgreSQL domain adapter for FMCG operations is currently unimplemented. FMCG operations cannot run in production until the PostgreSQL FMCG adapter is implemented.',
        });
      }

      // Hosted Demo Persistent SQLite Mode (Simulator-Only Hosted Demo on Persistent Disk)
      if (data.FMCG_STORAGE_MODE === 'demo_persistent_sqlite') {
        if (data.ALLOW_HOSTED_DEMO_PERSISTENCE !== 'true') {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['ALLOW_HOSTED_DEMO_PERSISTENCE'],
            message:
              'ALLOW_HOSTED_DEMO_PERSISTENCE must be set to "true" when running FMCG_STORAGE_MODE=demo_persistent_sqlite in production.',
          });
        }

        if (!data.FMCG_DB_PATH || data.FMCG_DB_PATH.trim() === '') {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['FMCG_DB_PATH'],
            message:
              'FMCG_DB_PATH is required when running FMCG_STORAGE_MODE=demo_persistent_sqlite in production. Mount a persistent disk and specify FMCG_DB_PATH (e.g., /var/data/fmcg_store.db). Ephemeral container filesystems will lose data.',
          });
        }

        if (!data.DEMO_MODE) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['DEMO_MODE'],
            message:
              'DEMO_MODE must be enabled (true) when running FMCG_STORAGE_MODE=demo_persistent_sqlite.',
          });
        }

        if (
          data.WHATSAPP_LIVE_ENABLED === 'true' ||
          data.EXOTEL_LIVE_ENABLED === 'true' ||
          data.RAZORPAY_LIVE_ENABLED === 'true'
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['FMCG_STORAGE_MODE'],
            message:
              'FATAL SECURITY VIOLATION: FMCG_STORAGE_MODE="demo_persistent_sqlite" cannot run with live messaging or payment providers. All external providers must remain simulated.',
          });
        }
      } else if (data.FMCG_STORAGE_MODE === 'demo_ephemeral_sqlite') {
        // Hosted Demo Ephemeral SQLite Mode (Render Free Temporary Disk e.g. /tmp/fmcg_store.db)
        if (data.ALLOW_HOSTED_DEMO_EPHEMERAL !== 'true') {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['ALLOW_HOSTED_DEMO_EPHEMERAL'],
            message:
              'ALLOW_HOSTED_DEMO_EPHEMERAL must be set to "true" when running FMCG_STORAGE_MODE=demo_ephemeral_sqlite on Render Free tier.',
          });
        }

        if (!data.DEMO_MODE) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['DEMO_MODE'],
            message:
              'DEMO_MODE must be enabled (true) when running FMCG_STORAGE_MODE=demo_ephemeral_sqlite.',
          });
        }

        if (
          data.WHATSAPP_LIVE_ENABLED === 'true' ||
          data.EXOTEL_LIVE_ENABLED === 'true' ||
          data.RAZORPAY_LIVE_ENABLED === 'true'
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['FMCG_STORAGE_MODE'],
            message:
              'FATAL SECURITY VIOLATION: FMCG_STORAGE_MODE="demo_ephemeral_sqlite" cannot run with live messaging or payment providers. All external providers must remain simulated.',
          });
        }
      } else {
        // Standard production mode: require strict PostgreSQL and Supabase credentials
        if (!data.DATABASE_URL) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['DATABASE_URL'],
            message: 'DATABASE_URL is required in production environment.',
          });
        }

        if (!data.SUPABASE_URL || !data.SUPABASE_ANON_KEY) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['SUPABASE_URL'],
            message:
              'SUPABASE_URL and SUPABASE_ANON_KEY are required in production for Supabase Auth.',
          });
        }
      }

      // In ALL production modes (both hosted demo and standard), require a secure dedicated JWT_SECRET
      if (!data.JWT_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_SECRET'],
          message: 'An explicit JWT_SECRET of at least 32 characters is required in production.',
        });
      } else if (
        data.JWT_SECRET.toLowerCase().includes('default') ||
        data.JWT_SECRET.toLowerCase().includes('change-in-production')
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_SECRET'],
          message:
            'Insecure default secret detected. A cryptographically secure secret must be configured.',
        });
      }
    }
  });

export type EnvConfig = Omit<z.infer<typeof EnvSchema>, 'JWT_SECRET'> & {
  JWT_SECRET: string;
  RESOLVED_JWT_SECRET: string;
};

export function validateEnvConfig(raw: Record<string, unknown>) {
  return EnvSchema.safeParse(raw);
}

function parseEnv(): EnvConfig {
  const result = EnvSchema.safeParse(process.env);
  if (!result.success) {
    const formatted = result.error.format();
    console.error('❌ Environment configuration error:', JSON.stringify(formatted, null, 2));
    throw new Error('Invalid environment configuration');
  }

  const rawConfig = result.data;
  // SEC-AUD-01: Dedicated JWT secret only. Do NOT silently fall back to SUPABASE_JWT_SECRET.
  const resolvedSecret = rawConfig.JWT_SECRET || ephemeralDevSecret;

  return {
    ...rawConfig,
    JWT_SECRET: resolvedSecret,
    RESOLVED_JWT_SECRET: resolvedSecret,
  };
}

export const env = parseEnv();

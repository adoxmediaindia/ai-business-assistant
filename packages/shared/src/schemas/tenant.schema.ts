import { z } from 'zod';
import { TENANT_STATUSES, SUBSCRIPTION_PLANS } from '../constants/roles.js';

export const TenantSettingsSchema = z.object({
  currency: z.string().min(3).max(3).default('USD'),
  timezone: z.string().default('UTC'),
  defaultTaxRatePercent: z.number().min(0).max(100).default(0),
  lowStockThresholdDefault: z.number().int().nonnegative().default(10),
  enableWhatsAppNotifications: z.boolean().default(false),
  enableAIAssistant: z.boolean().default(true),
  businessRegistrationNumber: z.string().optional(),
});

export const CreateTenantSchema = z.object({
  name: z.string().min(2, 'Tenant name must be at least 2 characters').max(100),
  slug: z
    .string()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/, 'Slug must contain only lowercase alphanumeric characters and hyphens'),
  plan: z.nativeEnum(SUBSCRIPTION_PLANS).default(SUBSCRIPTION_PLANS.TRIAL),
  settings: TenantSettingsSchema.optional(),
});

export const ProvisionTenantSchema = CreateTenantSchema.extend({
  ownerEmail: z.string().email('Owner email is required'),
  ownerName: z.string().min(2, 'Owner full name is required').max(100),
  isDemo: z.boolean().default(false),
});

export const UpdateTenantSchema = CreateTenantSchema.partial().extend({
  status: z.nativeEnum(TENANT_STATUSES).optional(),
});

export type CreateTenantInput = z.infer<typeof CreateTenantSchema>;
export type ProvisionTenantInput = z.infer<typeof ProvisionTenantSchema>;
export type UpdateTenantInput = z.infer<typeof UpdateTenantSchema>;

import { TenantStatus, SubscriptionPlan, TenantRole, PlatformRole } from '../constants/roles.js';

export interface TenantSettings {
  currency: string;
  timezone: string;
  defaultTaxRatePercent: number;
  lowStockThresholdDefault: number;
  enableWhatsAppNotifications: boolean;
  enableAIAssistant: boolean;
  businessRegistrationNumber?: string;
}

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  city?: string;
  status: TenantStatus;
  plan: SubscriptionPlan;
  currency?: string;
  timezone?: string;
  settings?: TenantSettings;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface TenantContext {
  tenantId: string;
  userId: string;
  role: TenantRole | string;
  platformRole?: PlatformRole | null;
  membershipId?: string;
  permissions: string[];
}

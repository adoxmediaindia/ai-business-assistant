import { TenantStatus, SubscriptionPlan } from '../constants/roles.js';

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
  status: TenantStatus;
  plan: SubscriptionPlan;
  settings: TenantSettings;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface TenantContext {
  tenantId: string;
  userId: string;
  role: string;
  permissions?: string[];
}

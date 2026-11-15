import { User, TenantMembership } from './user.js';
import { Tenant } from './tenant.js';

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: {
    timestamp: string;
    requestId?: string;
    page?: number;
    limit?: number;
    total?: number;
  };
}

export interface ApiErrorDetail {
  field?: string;
  message: string;
  code?: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
  };
  meta: {
    timestamp: string;
    requestId?: string;
  };
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export interface HealthCheckResponse {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  uptimeSeconds: number;
  version: string;
  environment: string;
  service: string;
  system: {
    memoryUsageMB: number;
    nodeVersion: string;
  };
  checks: {
    database: 'connected' | 'disconnected' | 'mocked_unconfigured';
    tenantContext: 'ready';
  };
}

// Authentication DTOs
export interface LoginResponseData {
  user: User;
  token: string;
  memberships: TenantMembership[];
  activeTenant: {
    id: string;
    name: string;
    slug: string;
    role: string;
  } | null;
}

export interface TenantProvisionResponseData {
  tenant: Tenant;
  membership: TenantMembership;
  owner: User;
}

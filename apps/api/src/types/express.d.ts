import { TenantContext } from '@ai-assistant/shared';

declare global {
  namespace Express {
    interface Request {
      tenantContext?: TenantContext;
      requestId?: string;
    }
  }
}

export {};

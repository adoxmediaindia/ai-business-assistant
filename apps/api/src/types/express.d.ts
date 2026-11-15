import { TenantContext, User } from '@ai-assistant/shared';

export interface AuthenticatedUserContext {
  user: User;
  token: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedUserContext;
      tenantContext?: TenantContext;
      requestId?: string;
    }
  }
}

export {};

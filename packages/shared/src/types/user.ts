import {
  PlatformRole,
  TenantRole,
  MembershipStatus,
  InvitationStatus,
  UserRole,
} from '../constants/roles.js';

export interface User {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  avatarUrl?: string | null;
  isActive: boolean;
  platformRole?: PlatformRole | null;
  // Legacy field for backward compatibility
  tenantId?: string;
  role?: UserRole | TenantRole;
  memberships?: TenantMembership[];
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface TenantMembership {
  id: string;
  tenantId: string;
  userId: string;
  role: TenantRole;
  status: MembershipStatus;
  createdAt: Date | string;
  updatedAt: Date | string;
  tenant?: {
    id: string;
    name: string;
    slug: string;
    status: string;
    plan: string;
    city?: string;
  };
}

export interface Invitation {
  id: string;
  tenantId: string;
  email: string;
  role: TenantRole;
  token: string;
  invitedById: string;
  status: InvitationStatus;
  expiresAt: Date | string;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface AuditLog {
  id: string;
  tenantId?: string | null;
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  createdAt: Date | string;
}

export interface AuthSession {
  user: User;
  token: string;
  refreshToken?: string;
  expiresAt: number;
  activeTenant?: {
    id: string;
    name: string;
    slug: string;
    role: TenantRole;
  } | null;
}

export interface UserSession extends AuthSession {
  tenantId: string;
  accessToken: string;
}

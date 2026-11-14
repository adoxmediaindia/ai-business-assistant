import { UserRole } from '../constants/roles.js';

export interface User {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  tenantId: string;
  role: UserRole;
  isActive: boolean;
  avatarUrl?: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface UserSession {
  user: User;
  tenantId: string;
  accessToken: string;
  expiresAt: number;
}

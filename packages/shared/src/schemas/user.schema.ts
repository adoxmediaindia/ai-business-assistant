import { z } from 'zod';
import { USER_ROLES, TENANT_ROLES, PLATFORM_ROLES } from '../constants/roles.js';

export const LoginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  tenantId: z.string().uuid().optional(),
});

export const CreateUserSchema = z.object({
  email: z.string().email('Invalid email address'),
  fullName: z.string().min(2, 'Full name must be at least 2 characters').max(100),
  phone: z.string().optional(),
  tenantId: z.string().uuid('Invalid tenant identifier').optional(),
  role: z.nativeEnum(USER_ROLES).default(USER_ROLES.SALES_REP).optional(),
  platformRole: z.nativeEnum(PLATFORM_ROLES).optional().nullable(),
  password: z.string().min(8, 'Password must be at least 8 characters').optional(),
});

export const InviteMemberSchema = z.object({
  email: z.string().email('Invalid email address to invite'),
  role: z.nativeEnum(TENANT_ROLES).default(TENANT_ROLES.BUSINESS_STAFF),
});

export const UpdateMemberRoleSchema = z.object({
  role: z.nativeEnum(TENANT_ROLES),
});

export const UpdateUserSchema = CreateUserSchema.partial().omit({ tenantId: true });

export type LoginInput = z.infer<typeof LoginSchema>;
export type CreateUserInput = z.infer<typeof CreateUserSchema>;
export type InviteMemberInput = z.infer<typeof InviteMemberSchema>;
export type UpdateMemberRoleInput = z.infer<typeof UpdateMemberRoleSchema>;
export type UpdateUserInput = z.infer<typeof UpdateUserSchema>;

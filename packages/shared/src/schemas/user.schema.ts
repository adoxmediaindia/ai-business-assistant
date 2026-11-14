import { z } from 'zod';
import { USER_ROLES } from '../constants/roles.js';

export const CreateUserSchema = z.object({
  email: z.string().email('Invalid email address'),
  fullName: z.string().min(2, 'Full name must be at least 2 characters').max(100),
  phone: z.string().optional(),
  tenantId: z.string().uuid('Invalid tenant identifier'),
  role: z.nativeEnum(USER_ROLES).default(USER_ROLES.SALES_REP),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
    .regex(/[0-9]/, 'Password must contain at least one number')
    .optional(),
});

export const UpdateUserSchema = CreateUserSchema.partial().omit({ tenantId: true });

export type CreateUserInput = z.infer<typeof CreateUserSchema>;
export type UpdateUserInput = z.infer<typeof UpdateUserSchema>;

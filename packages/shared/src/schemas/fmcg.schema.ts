import { z } from 'zod';
import { FMCG_ORDER_STATUSES, PAYMENT_STATUSES, AI_CHANNEL_TYPES } from '../constants/roles.js';

export const CreateProductSchema = z.object({
  tenantId: z.string().uuid(),
  sku: z.string().min(2).max(50).toUpperCase(),
  barcode: z.string().optional(),
  name: z.string().min(2).max(150),
  category: z.string().min(2).max(50),
  brand: z.string().min(1).max(50),
  unitOfMeasure: z.string().default('CASE'),
  packSize: z.number().int().positive().default(1),
  costPrice: z.number().nonnegative(),
  wholesalePrice: z.number().positive(),
  mrp: z.number().positive(),
  stockQuantity: z.number().int().default(0),
  lowStockThreshold: z.number().int().default(10),
});

export const CreateRetailerSchema = z.object({
  tenantId: z.string().uuid(),
  code: z.string().min(2).max(30).toUpperCase(),
  storeName: z.string().min(2).max(150),
  ownerName: z.string().min(2).max(100),
  phone: z.string().min(7).max(20),
  email: z.string().email().optional(),
  whatsappNumber: z.string().optional(),
  address: z.string().min(5).max(250),
  city: z.string().min(2).max(100),
  postalCode: z.string().min(3).max(20),
  creditLimit: z.number().nonnegative().default(0),
  paymentTermsDays: z.number().int().nonnegative().default(14),
  assignedSalesRepId: z.string().uuid().optional(),
});

export const OrderItemInputSchema = z.object({
  productId: z.string().uuid(),
  quantityCases: z.number().int().positive(),
  unitPrice: z.number().positive(),
});

export const CreateOrderSchema = z.object({
  tenantId: z.string().uuid(),
  retailerId: z.string().uuid(),
  salesRepId: z.string().uuid().optional(),
  channel: z.nativeEnum(AI_CHANNEL_TYPES).default(AI_CHANNEL_TYPES.WEB_PORTAL),
  items: z.array(OrderItemInputSchema).min(1, 'Order must contain at least one item'),
  notes: z.string().max(500).optional(),
});

export const UpdateOrderStatusSchema = z.object({
  status: z.nativeEnum(FMCG_ORDER_STATUSES),
  paymentStatus: z.nativeEnum(PAYMENT_STATUSES).optional(),
  notes: z.string().max(500).optional(),
});

export type CreateProductInput = z.infer<typeof CreateProductSchema>;
export type CreateRetailerInput = z.infer<typeof CreateRetailerSchema>;
export type CreateOrderInput = z.infer<typeof CreateOrderSchema>;
export type UpdateOrderStatusInput = z.infer<typeof UpdateOrderStatusSchema>;

import { FMCGOrderStatus, PaymentStatus, AIChannelType } from '../constants/roles.js';

export interface FMCGProduct {
  id: string;
  tenantId: string;
  sku: string;
  barcode?: string | null;
  name: string;
  category: string;
  brand: string;
  unitOfMeasure: string; // e.g. 'CASE', 'CARTON', 'UNIT'
  packSize: number; // units per case
  costPrice: number;
  wholesalePrice: number;
  mrp: number; // Maximum Retail Price
  stockQuantity: number;
  lowStockThreshold: number;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface FMCGRetailer {
  id: string;
  tenantId: string;
  code: string;
  storeName: string;
  ownerName: string;
  phone: string;
  email?: string | null;
  whatsappNumber?: string | null;
  address: string;
  city: string;
  postalCode: string;
  creditLimit: number;
  outstandingBalance: number;
  paymentTermsDays: number;
  assignedSalesRepId?: string | null;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface FMCGOrderItem {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  sku: string;
  quantityCases: number;
  unitPrice: number;
  lineTotal: number;
}

export interface FMCGOrder {
  id: string;
  tenantId: string;
  orderNumber: string;
  retailerId: string;
  retailerName?: string;
  salesRepId?: string | null;
  status: FMCGOrderStatus;
  paymentStatus: PaymentStatus;
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  channel: AIChannelType;
  aiAssisted: boolean;
  notes?: string | null;
  items?: FMCGOrderItem[];
  createdAt: Date | string;
  updatedAt: Date | string;
}

export type CustomerType = 'lead' | 'customer' | 'test' | 'prospect';

export type SpecOrderStatus =
  | 'draft'
  | 'pending_owner_approval'
  | 'confirmed'
  | 'rejected'
  | 'dispatched'
  | 'delivered';

export type OrderPaymentType = 'cash' | 'credit';

export type ReceivableStatus =
  | 'open'
  | 'due_soon'
  | 'overdue'
  | 'contacted'
  | 'promised'
  | 'paid'
  | 'broken_promise'
  | 'escalated';

export type JobStatus = 'pending' | 'running' | 'completed' | 'cancelled' | 'failed';

export type JobActionType =
  | 'send_whatsapp_reminder'
  | 'owner_approval_reminder'
  | 'followup_message'
  | 'simulate_ai_call';

export type CallOutcome = 'promised' | 'no_answer' | 'refused' | 'dispute' | 'callback';

export interface FMCGItem {
  id: string;
  tenantId: string;
  name: string;
  sku: string;
  barcode?: string | null;
  unit: string; // 'carton', 'box', 'piece', 'case'
  rate: number; // Wholesale selling price (excl. GST)
  mrp: number;
  gstPct: number; // e.g. 5, 12, 18
  stockQty: number;
  category: string;
  brand: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FMCGCustomer {
  id: string;
  tenantId: string;
  name: string;
  storeName: string;
  phone: string;
  type: CustomerType;
  creditLimit: number;
  outstandingAmount: number;
  birthday?: string | null;
  optedOut: boolean;
  tags: string[];
  consentGiven: boolean;
  isProspect?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FMCGCustomerRate {
  id: string;
  tenantId: string;
  customerId: string;
  itemId: string;
  specialRate: number;
}

export interface FMCGOrderItemDetail {
  id: string;
  orderId: string;
  itemId: string;
  itemName: string;
  sku: string;
  unit: string;
  quantity: number;
  rateSnapshot: number;
  gstPctSnapshot: number;
  lineTotal: number;
}

export interface FMCGOrderDetail {
  id: string;
  tenantId: string;
  orderNumber: string;
  customerId: string;
  customerName?: string;
  customerPhone?: string;
  customerStore?: string;
  status: SpecOrderStatus;
  paymentType: OrderPaymentType;
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  creditLimitExceeded: boolean;
  approvedBy?: string | null;
  approvedAt?: string | null;
  rejectedReason?: string | null;
  notes?: string | null;
  items: FMCGOrderItemDetail[];
  createdAt: string;
  updatedAt: string;
}

export interface FMCGReceivable {
  id: string;
  tenantId: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerStore: string;
  orderId?: string | null;
  invoiceNo: string;
  amount: number;
  paidAmount: number;
  remainingAmount: number;
  dueDate: string;
  promiseAt?: string | null;
  status: ReceivableStatus;
  createdAt: string;
  updatedAt: string;
}

export interface FMCGPayment {
  id: string;
  tenantId: string;
  receivableId: string;
  customerId: string;
  amount: number;
  method: 'UPI' | 'CASH' | 'BANK_TRANSFER' | 'CHEQUE';
  reference: string;
  notes?: string | null;
  paidAt: string;
}

export interface FMCGConversation {
  id: string;
  tenantId: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  channel: 'whatsapp' | 'web' | 'voice';
  status: 'bot' | 'human';
  assignedTo?: string | null;
  lastMessage?: string;
  lastMessageAt: string;
  unreadCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface FMCGMessage {
  id: string;
  tenantId: string;
  conversationId: string;
  direction: 'inbound' | 'outbound';
  type: 'text' | 'order_summary' | 'payment_link' | 'quick_reply';
  body: string;
  metadata?: Record<string, unknown> | null;
  isSimulated: boolean;
  createdAt: string;
}

export interface FMCGMissedCall {
  id: string;
  tenantId: string;
  phone: string;
  customerId?: string | null;
  customerName?: string | null;
  calledAt: string;
  messageSent: boolean;
  createdAt: string;
}

export interface FMCGCallLog {
  id: string;
  tenantId: string;
  customerId: string;
  customerName: string;
  phone: string;
  direction: 'inbound' | 'outbound';
  transcript: string;
  summary: string;
  outcome: CallOutcome;
  promiseAt?: string | null;
  recordingUrl?: string | null;
  durationSeconds: number;
  isSimulated: boolean;
  createdAt: string;
}

export interface FMCGJob {
  id: string;
  tenantId: string;
  customerId: string;
  customerName?: string;
  customerPhone?: string;
  ruleId?: string | null;
  action: JobActionType;
  runAt: string;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  stopReason?: string | null;
  idempotencyKey: string;
  payload: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface FMCGRule {
  id: string;
  tenantId: string;
  name: string;
  triggerType: string;
  actionType: string;
  actionParams: Record<string, unknown>;
  stopCondition: string;
  active: boolean;
  description: string;
  createdAt: string;
}

export interface FMCGKnowledgeBaseEntry {
  id: string;
  tenantId: string;
  question: string;
  answer: string;
  category: string;
  tags: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FMCGDistributorSettings {
  timeScale: number; // 60 means 1 virtual hour runs in 1 real minute
  demoSpeedEnabled: boolean;
  workingHours: { start: string; end: string };
  quietHours: { start: string; end: string; enabled: boolean };
  killSwitch: boolean;
  ownerPhone: string;
  businessName: string;
  niche: string;
  city: string;
  botTone: 'polite' | 'formal' | 'friendly';
  botLanguage: 'hinglish' | 'hindi' | 'english';
  upiId: string;
  approvalTimeoutMinutes: number;
  isDemo: boolean;
}

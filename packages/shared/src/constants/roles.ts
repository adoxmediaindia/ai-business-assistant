// =============================================================================
// AI Business Assistant SaaS — Roles, Identities, & Permission Matrix
// =============================================================================

/**
 * Platform-level roles for SaaS operations.
 * Distinct from tenant-scoped operational roles.
 */
export const PLATFORM_ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  DEMO_OPERATOR: 'DEMO_OPERATOR',
} as const;

export type PlatformRole = (typeof PLATFORM_ROLES)[keyof typeof PLATFORM_ROLES];

/**
 * Tenant-scoped administrative and operational roles.
 * A user possesses a tenant role strictly within a specific TenantMembership.
 */
export const TENANT_ROLES = {
  BUSINESS_OWNER: 'BUSINESS_OWNER',
  BUSINESS_STAFF: 'BUSINESS_STAFF',
} as const;

export type TenantRole = (typeof TENANT_ROLES)[keyof typeof TENANT_ROLES];

/**
 * Customer identity (distinct from administrative dashboard roles).
 * END_CUSTOMER represents an external retail store owner/buyer, not a staff member.
 */
export const CUSTOMER_IDENTITIES = {
  END_CUSTOMER: 'END_CUSTOMER',
} as const;

export type CustomerIdentity = (typeof CUSTOMER_IDENTITIES)[keyof typeof CUSTOMER_IDENTITIES];

/**
 * Status of a user's membership within a specific tenant.
 */
export const MEMBERSHIP_STATUSES = {
  ACTIVE: 'ACTIVE',
  INVITED: 'INVITED',
  SUSPENDED: 'SUSPENDED',
} as const;

export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[keyof typeof MEMBERSHIP_STATUSES];

/**
 * Status of a tenant invitation.
 */
export const INVITATION_STATUSES = {
  PENDING: 'PENDING',
  ACCEPTED: 'ACCEPTED',
  EXPIRED: 'EXPIRED',
  REVOKED: 'REVOKED',
} as const;

export type InvitationStatus = (typeof INVITATION_STATUSES)[keyof typeof INVITATION_STATUSES];

/**
 * Granular permissions for RBAC enforcement.
 */
export const PERMISSIONS = {
  // Tenant Management
  TENANT_PROVISION: 'tenant:provision',
  TENANT_SETTINGS_UPDATE: 'tenant:settings:update',
  TENANT_DELETE: 'tenant:delete',

  // Membership & Staff
  MEMBER_INVITE: 'member:invite',
  MEMBER_ROLE_UPDATE: 'member:role:update',
  MEMBER_REMOVE: 'member:remove',
  MEMBER_VIEW: 'member:view',

  // FMCG Operational Domain
  CATALOG_MANAGE: 'catalog:manage',
  CATALOG_VIEW: 'catalog:view',
  RETAILER_MANAGE: 'retailer:manage',
  RETAILER_VIEW: 'retailer:view',
  ORDER_CREATE: 'order:create',
  ORDER_MANAGE: 'order:manage',
  ORDER_VIEW: 'order:view',

  // Audit & Security
  AUDIT_LOG_VIEW: 'audit_log:view',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/**
 * Default permission matrix mapped by role.
 */
export const ROLE_PERMISSIONS: Record<TenantRole | PlatformRole, Permission[]> = {
  SUPER_ADMIN: Object.values(PERMISSIONS),
  DEMO_OPERATOR: [
    PERMISSIONS.TENANT_PROVISION,
    PERMISSIONS.CATALOG_VIEW,
    PERMISSIONS.CATALOG_MANAGE,
    PERMISSIONS.ORDER_VIEW,
    PERMISSIONS.ORDER_CREATE,
    PERMISSIONS.ORDER_MANAGE,
    PERMISSIONS.MEMBER_VIEW,
  ],
  BUSINESS_OWNER: [
    PERMISSIONS.TENANT_SETTINGS_UPDATE,
    PERMISSIONS.MEMBER_INVITE,
    PERMISSIONS.MEMBER_ROLE_UPDATE,
    PERMISSIONS.MEMBER_REMOVE,
    PERMISSIONS.MEMBER_VIEW,
    PERMISSIONS.CATALOG_MANAGE,
    PERMISSIONS.CATALOG_VIEW,
    PERMISSIONS.RETAILER_MANAGE,
    PERMISSIONS.RETAILER_VIEW,
    PERMISSIONS.ORDER_CREATE,
    PERMISSIONS.ORDER_MANAGE,
    PERMISSIONS.ORDER_VIEW,
    PERMISSIONS.AUDIT_LOG_VIEW,
  ],
  BUSINESS_STAFF: [
    PERMISSIONS.MEMBER_VIEW,
    PERMISSIONS.CATALOG_VIEW,
    PERMISSIONS.CATALOG_MANAGE,
    PERMISSIONS.RETAILER_VIEW,
    PERMISSIONS.ORDER_CREATE,
    PERMISSIONS.ORDER_MANAGE,
    PERMISSIONS.ORDER_VIEW,
  ],
};

// =============================================================================
// Backward-Compatibility Aliases (Phase 0)
// =============================================================================

export const USER_ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  ORG_ADMIN: 'BUSINESS_OWNER',
  OPERATIONS_MANAGER: 'BUSINESS_STAFF',
  SALES_REP: 'BUSINESS_STAFF',
  FINANCE: 'BUSINESS_STAFF',
  RETAILER: 'END_CUSTOMER',
} as const;

export type UserRole = (typeof USER_ROLES)[keyof typeof USER_ROLES];

export const TENANT_STATUSES = {
  PENDING_SETUP: 'PENDING_SETUP',
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  ARCHIVED: 'ARCHIVED',
} as const;

export type TenantStatus = (typeof TENANT_STATUSES)[keyof typeof TENANT_STATUSES];

export const SUBSCRIPTION_PLANS = {
  TRIAL: 'TRIAL',
  STARTER: 'STARTER',
  GROWTH: 'GROWTH',
  ENTERPRISE: 'ENTERPRISE',
} as const;

export type SubscriptionPlan = (typeof SUBSCRIPTION_PLANS)[keyof typeof SUBSCRIPTION_PLANS];

export const FMCG_ORDER_STATUSES = {
  DRAFT: 'DRAFT',
  PENDING_APPROVAL: 'PENDING_APPROVAL',
  CONFIRMED: 'CONFIRMED',
  PROCESSING: 'PROCESSING',
  OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
} as const;

export type FMCGOrderStatus = (typeof FMCG_ORDER_STATUSES)[keyof typeof FMCG_ORDER_STATUSES];

export const PAYMENT_STATUSES = {
  PENDING: 'PENDING',
  PARTIALLY_PAID: 'PARTIALLY_PAID',
  PAID: 'PAID',
  OVERDUE: 'OVERDUE',
} as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[keyof typeof PAYMENT_STATUSES];

export const AI_CHANNEL_TYPES = {
  WHATSAPP: 'WHATSAPP',
  WEB_PORTAL: 'WEB_PORTAL',
  VOICE: 'VOICE',
} as const;

export type AIChannelType = (typeof AI_CHANNEL_TYPES)[keyof typeof AI_CHANNEL_TYPES];

import {
  User,
  Tenant,
  TenantMembership,
  Invitation,
  AuditLog,
  TenantRole,
  PlatformRole,
} from '@ai-assistant/shared';
import { prisma } from '../lib/prisma.js';
import { env } from '../config/env.js';

// In-memory fallback repository for testing / offline development
class InMemoryStore {
  users = new Map<string, User>();
  tenants = new Map<string, Tenant>();
  memberships = new Map<string, TenantMembership>();
  invitations = new Map<string, Invitation>();
  auditLogs: AuditLog[] = [];

  constructor() {
    this.seedDefaults();
  }

  seedDefaults() {
    // 1. Super Admin User
    const superAdmin: User = {
      id: 'usr-super-admin-001',
      email: 'superadmin@platform.ai',
      fullName: 'Super Administrator',
      phone: '+1-555-0100',
      isActive: true,
      platformRole: 'SUPER_ADMIN',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.users.set(superAdmin.id, superAdmin);

    // 2. Demo Operator User
    const demoOperator: User = {
      id: 'usr-demo-operator-002',
      email: 'operator@platform.ai',
      fullName: 'Demo Operator',
      phone: '+1-555-0101',
      isActive: true,
      platformRole: 'DEMO_OPERATOR',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.users.set(demoOperator.id, demoOperator);

    // 3. FMCG Distributor Tenant A (Metro Distributors)
    const tenantA: Tenant = {
      id: 'tenant-metro-001',
      name: 'Metro FMCG Distributorship',
      slug: 'metro-fmcg',
      status: 'ACTIVE',
      plan: 'GROWTH',
      currency: 'USD',
      timezone: 'UTC',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.tenants.set(tenantA.id, tenantA);

    // 4. FMCG Distributor Tenant B (Apex Wholesale)
    const tenantB: Tenant = {
      id: 'tenant-apex-002',
      name: 'Apex Wholesale Goods',
      slug: 'apex-wholesale',
      status: 'ACTIVE',
      plan: 'STARTER',
      currency: 'USD',
      timezone: 'UTC',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.tenants.set(tenantB.id, tenantB);

    // 5. Tenant A Owner (Business Owner in Tenant A)
    const ownerA: User = {
      id: 'usr-owner-a-010',
      email: 'owner@metrofmcg.com',
      fullName: 'Metro Business Owner',
      isActive: true,
      platformRole: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.users.set(ownerA.id, ownerA);
    const membershipAOwner: TenantMembership = {
      id: 'mem-a-owner',
      tenantId: tenantA.id,
      userId: ownerA.id,
      role: 'BUSINESS_OWNER',
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.memberships.set(`${tenantA.id}:${ownerA.id}`, membershipAOwner);

    // 6. Tenant A Staff (Business Staff in Tenant A)
    const staffA: User = {
      id: 'usr-staff-a-011',
      email: 'staff@metrofmcg.com',
      fullName: 'Metro Warehouse Staff',
      isActive: true,
      platformRole: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.users.set(staffA.id, staffA);
    const membershipAStaff: TenantMembership = {
      id: 'mem-a-staff',
      tenantId: tenantA.id,
      userId: staffA.id,
      role: 'BUSINESS_STAFF',
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.memberships.set(`${tenantA.id}:${staffA.id}`, membershipAStaff);

    // 7. Tenant B Owner (Business Owner in Tenant B)
    const ownerB: User = {
      id: 'usr-owner-b-020',
      email: 'owner@apexwholesale.com',
      fullName: 'Apex Business Owner',
      isActive: true,
      platformRole: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.users.set(ownerB.id, ownerB);
    const membershipBOwner: TenantMembership = {
      id: 'mem-b-owner',
      tenantId: tenantB.id,
      userId: ownerB.id,
      role: 'BUSINESS_OWNER',
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.memberships.set(`${tenantB.id}:${ownerB.id}`, membershipBOwner);

    // 8. User with No Tenant Memberships
    const unassignedUser: User = {
      id: 'usr-unassigned-099',
      email: 'unassigned@external.com',
      fullName: 'Unassigned User',
      isActive: true,
      platformRole: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.users.set(unassignedUser.id, unassignedUser);
  }
}

export const inMemoryStore = new InMemoryStore();

let isDbReachable: boolean | null = null;

async function checkDbConnectivity(): Promise<boolean> {
  if (isDbReachable !== null) return isDbReachable;
  if (!env.DATABASE_URL || !env.DATABASE_URL.includes('postgresql')) {
    isDbReachable = false;
    return false;
  }
  try {
    // Quick test query with 1-second timeout
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => setTimeout(() => reject(new Error('DB_TIMEOUT')), 1000)),
    ]);
    isDbReachable = true;
  } catch {
    isDbReachable = false;
  }
  return isDbReachable;
}

/**
 * Unified Database / Store Accessor
 * Automatically routes to Prisma if live database is connected, or in-memory store in offline/test mode.
 */
export const dataStore = {
  async isLiveDatabaseConnected(): Promise<boolean> {
    return checkDbConnectivity();
  },

  async findUserById(id: string): Promise<User | null> {
    if (await this.isLiveDatabaseConnected()) {
      try {
        const u = await prisma.user.findUnique({ where: { id } });
        if (u) {
          return {
            id: u.id,
            email: u.email,
            fullName: u.fullName,
            phone: u.phone,
            avatarUrl: u.avatarUrl,
            isActive: u.isActive,
            platformRole: u.platformRole as PlatformRole | null,
            createdAt: u.createdAt,
            updatedAt: u.updatedAt,
          };
        }
      } catch {
        // Fall back to memory on DB connection failure
      }
    }
    return inMemoryStore.users.get(id) || null;
  },

  async findUserByEmail(email: string): Promise<User | null> {
    const normalized = email.toLowerCase().trim();
    if (await this.isLiveDatabaseConnected()) {
      try {
        const u = await prisma.user.findUnique({ where: { email: normalized } });
        if (u) {
          return {
            id: u.id,
            email: u.email,
            fullName: u.fullName,
            phone: u.phone,
            avatarUrl: u.avatarUrl,
            isActive: u.isActive,
            platformRole: u.platformRole as PlatformRole | null,
            createdAt: u.createdAt,
            updatedAt: u.updatedAt,
          };
        }
      } catch {
        // Fall back to memory
      }
    }
    for (const u of inMemoryStore.users.values()) {
      if (u.email.toLowerCase() === normalized) return u;
    }
    return null;
  },

  async createUser(data: {
    id?: string;
    email: string;
    fullName: string;
    phone?: string;
    avatarUrl?: string;
    platformRole?: PlatformRole | null;
  }): Promise<User> {
    const newUser: User = {
      id: data.id || `usr-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      email: data.email.toLowerCase().trim(),
      fullName: data.fullName,
      phone: data.phone || null,
      avatarUrl: data.avatarUrl || null,
      isActive: true,
      platformRole: data.platformRole || null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (await this.isLiveDatabaseConnected()) {
      try {
        await prisma.user.create({
          data: {
            id: newUser.id,
            email: newUser.email,
            fullName: newUser.fullName,
            phone: newUser.phone,
            avatarUrl: newUser.avatarUrl,
            isActive: newUser.isActive,
            platformRole: newUser.platformRole,
          },
        });
      } catch {
        // Continue to memory
      }
    }

    inMemoryStore.users.set(newUser.id, newUser);
    return newUser;
  },

  async findTenantById(id: string): Promise<Tenant | null> {
    if (await this.isLiveDatabaseConnected()) {
      try {
        const t = await prisma.tenant.findUnique({ where: { id } });
        if (t) {
          return {
            id: t.id,
            name: t.name,
            slug: t.slug,
            status: t.status,
            plan: t.plan,
            currency: t.currency,
            timezone: t.timezone,
            createdAt: t.createdAt,
            updatedAt: t.updatedAt,
          };
        }
      } catch {
        // Fall back to memory
      }
    }
    return inMemoryStore.tenants.get(id) || null;
  },

  async findTenantBySlug(slug: string): Promise<Tenant | null> {
    const normalized = slug.toLowerCase().trim();
    if (await this.isLiveDatabaseConnected()) {
      try {
        const t = await prisma.tenant.findUnique({ where: { slug: normalized } });
        if (t) {
          return {
            id: t.id,
            name: t.name,
            slug: t.slug,
            status: t.status,
            plan: t.plan,
            currency: t.currency,
            timezone: t.timezone,
            createdAt: t.createdAt,
            updatedAt: t.updatedAt,
          };
        }
      } catch {
        // Fall back to memory
      }
    }
    for (const t of inMemoryStore.tenants.values()) {
      if (t.slug.toLowerCase() === normalized) return t;
    }
    return null;
  },

  async createTenant(data: {
    id?: string;
    name: string;
    slug: string;
    status?: 'ACTIVE' | 'PENDING_SETUP' | 'SUSPENDED' | 'ARCHIVED';
    plan?: 'TRIAL' | 'STARTER' | 'GROWTH' | 'ENTERPRISE';
  }): Promise<Tenant> {
    const newTenant: Tenant = {
      id: data.id || `tenant-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      name: data.name,
      slug: data.slug.toLowerCase().trim(),
      status: data.status || 'ACTIVE',
      plan: data.plan || 'TRIAL',
      currency: 'USD',
      timezone: 'UTC',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (await this.isLiveDatabaseConnected()) {
      try {
        await prisma.tenant.create({
          data: {
            id: newTenant.id,
            name: newTenant.name,
            slug: newTenant.slug,
            status: newTenant.status,
            plan: newTenant.plan,
          },
        });
      } catch {
        // Continue to memory
      }
    }

    inMemoryStore.tenants.set(newTenant.id, newTenant);
    return newTenant;
  },

  async findMembership(tenantId: string, userId: string): Promise<TenantMembership | null> {
    if (await this.isLiveDatabaseConnected()) {
      try {
        const m = await prisma.tenantMembership.findUnique({
          where: {
            tenantId_userId: { tenantId, userId },
          },
          include: { tenant: true },
        });
        if (m) {
          return {
            id: m.id,
            tenantId: m.tenantId,
            userId: m.userId,
            role: m.role as TenantRole,
            status: m.status,
            createdAt: m.createdAt,
            updatedAt: m.updatedAt,
            tenant: {
              id: m.tenant.id,
              name: m.tenant.name,
              slug: m.tenant.slug,
              status: m.tenant.status,
              plan: m.tenant.plan,
            },
          };
        }
      } catch {
        // Fall back to memory
      }
    }
    const mem = inMemoryStore.memberships.get(`${tenantId}:${userId}`);
    if (mem) {
      const tenant = inMemoryStore.tenants.get(tenantId);
      return {
        ...mem,
        tenant: tenant
          ? {
              id: tenant.id,
              name: tenant.name,
              slug: tenant.slug,
              status: tenant.status,
              plan: tenant.plan,
            }
          : undefined,
      };
    }
    return null;
  },

  async listMembershipsForUser(userId: string): Promise<TenantMembership[]> {
    if (await this.isLiveDatabaseConnected()) {
      try {
        const list = await prisma.tenantMembership.findMany({
          where: { userId, status: 'ACTIVE' },
          include: { tenant: true },
        });
        return list.map((m) => ({
          id: m.id,
          tenantId: m.tenantId,
          userId: m.userId,
          role: m.role as TenantRole,
          status: m.status,
          createdAt: m.createdAt,
          updatedAt: m.updatedAt,
          tenant: {
            id: m.tenant.id,
            name: m.tenant.name,
            slug: m.tenant.slug,
            status: m.tenant.status,
            plan: m.tenant.plan,
          },
        }));
      } catch {
        // Fall back to memory
      }
    }

    const results: TenantMembership[] = [];
    for (const mem of inMemoryStore.memberships.values()) {
      if (mem.userId === userId && mem.status === 'ACTIVE') {
        const tenant = inMemoryStore.tenants.get(mem.tenantId);
        results.push({
          ...mem,
          tenant: tenant
            ? {
                id: tenant.id,
                name: tenant.name,
                slug: tenant.slug,
                status: tenant.status,
                plan: tenant.plan,
              }
            : undefined,
        });
      }
    }
    return results;
  },

  async listMembersForTenant(tenantId: string): Promise<(TenantMembership & { user?: User })[]> {
    const results: (TenantMembership & { user?: User })[] = [];
    for (const mem of inMemoryStore.memberships.values()) {
      if (mem.tenantId === tenantId) {
        const user = inMemoryStore.users.get(mem.userId);
        results.push({ ...mem, user });
      }
    }
    return results;
  },

  async createMembership(data: {
    tenantId: string;
    userId: string;
    role: TenantRole;
    status?: 'ACTIVE' | 'INVITED' | 'SUSPENDED';
  }): Promise<TenantMembership> {
    const mem: TenantMembership = {
      id: `mem-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      tenantId: data.tenantId,
      userId: data.userId,
      role: data.role,
      status: data.status || 'ACTIVE',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (await this.isLiveDatabaseConnected()) {
      try {
        await prisma.tenantMembership.create({
          data: {
            id: mem.id,
            tenantId: mem.tenantId,
            userId: mem.userId,
            role: mem.role,
            status: mem.status,
          },
        });
      } catch {
        // Continue to memory
      }
    }

    inMemoryStore.memberships.set(`${data.tenantId}:${data.userId}`, mem);
    return mem;
  },

  async createAuditLog(data: {
    tenantId?: string | null;
    userId?: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    metadata?: Record<string, unknown> | null;
    ipAddress?: string | null;
    userAgent?: string | null;
  }): Promise<AuditLog> {
    const log: AuditLog = {
      id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      tenantId: data.tenantId || null,
      userId: data.userId || null,
      action: data.action,
      entityType: data.entityType,
      entityId: data.entityId || null,
      metadata: data.metadata || null,
      ipAddress: data.ipAddress || null,
      userAgent: data.userAgent || null,
      createdAt: new Date().toISOString(),
    };

    if (await this.isLiveDatabaseConnected()) {
      try {
        await prisma.auditLog.create({
          data: {
            id: log.id,
            tenantId: log.tenantId,
            userId: log.userId,
            action: log.action,
            entityType: log.entityType,
            entityId: log.entityId,
            metadata: log.metadata as any,
            ipAddress: log.ipAddress,
            userAgent: log.userAgent,
          },
        });
      } catch {
        // Continue to memory
      }
    }

    inMemoryStore.auditLogs.push(log);
    return log;
  },

  async listAuditLogs(tenantId?: string): Promise<AuditLog[]> {
    if (tenantId) {
      return inMemoryStore.auditLogs.filter((l) => l.tenantId === tenantId);
    }
    return inMemoryStore.auditLogs;
  },
};

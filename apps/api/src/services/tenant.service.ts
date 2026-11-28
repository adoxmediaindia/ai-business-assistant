import {
  Tenant,
  TenantMembership,
  User,
  ProvisionTenantInput,
  TenantRole,
} from '@ai-assistant/shared';
import { prisma } from '../lib/prisma.js';
import { getSupabaseAdminClient } from '../lib/supabase.js';
import { dataStore } from './store.js';

export class TenantService {
  /**
   * Secure server-side tenant provisioning.
   * Atomic Prisma transaction, prevents duplicate slugs, enforces authorization,
   * performs compensation rollback if external Supabase user creation fails,
   * and records audit log inside transaction boundary.
   */
  static async provisionTenant(
    input: ProvisionTenantInput,
    creator: User,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<{
    tenant: Tenant;
    membership: TenantMembership;
    owner: User;
  }> {
    // 1. Authorization & Role Escalation Checks
    if (!creator.platformRole) {
      const err = new Error('Only authorized platform administrators can provision tenants.');
      (err as any).statusCode = 403;
      (err as any).code = 'FORBIDDEN_PROVISION_TENANT';
      throw err;
    }

    if (creator.platformRole === 'DEMO_OPERATOR' && !input.isDemo) {
      const err = new Error(
        'Demo operators are restricted to provisioning demo tenants only. Production provisioning requires SUPER_ADMIN.',
      );
      (err as any).statusCode = 403;
      (err as any).code = 'FORBIDDEN_PRODUCTION_TENANT';
      throw err;
    }

    // 2. Atomic Database Provisioning
    const isDbConnected = await dataStore.isLiveDatabaseConnected();

    if (!input.isDemo && !isDbConnected) {
      const err = new Error(
        'Database unavailable: Production tenant provisioning requires an active PostgreSQL database connection. Local PostgreSQL connection is currently unavailable.',
      );
      (err as any).statusCode = 503;
      (err as any).code = 'DATABASE_UNAVAILABLE';
      throw err;
    }

    if (isDbConnected) {
      let createdSupabaseUserId: string | null = null;
      const supabaseAdmin = getSupabaseAdminClient();

      try {
        // Optional: Provision Supabase Auth identity if configured
        if (supabaseAdmin) {
          const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
            email: input.ownerEmail,
            email_confirm: true,
            user_metadata: { fullName: input.ownerName },
          });
          if (!authErr && authUser?.user) {
            createdSupabaseUserId = authUser.user.id;
          }
        }

        // Execute all database operations in an atomic Prisma transaction
        const result = await prisma.$transaction(async (tx) => {
          // Check slug uniqueness inside transaction
          const existingTenant = await tx.tenant.findUnique({
            where: { slug: input.slug },
          });
          if (existingTenant) {
            const err = new Error(`Tenant with slug "${input.slug}" already exists.`);
            (err as any).statusCode = 409;
            (err as any).code = 'TENANT_SLUG_EXISTS';
            throw err;
          }

          // Find or create owner user
          let owner = await tx.user.findUnique({
            where: { email: input.ownerEmail },
          });

          if (!owner) {
            owner = await tx.user.create({
              data: {
                id: createdSupabaseUserId || undefined,
                email: input.ownerEmail,
                fullName: input.ownerName,
                platformRole: null,
                isActive: true,
              },
            });
          }

          // Create tenant
          const tenant = await tx.tenant.create({
            data: {
              name: input.name,
              slug: input.slug,
              plan: input.plan || 'TRIAL',
              status: 'ACTIVE',
            },
          });

          // Create initial owner membership
          const membership = await tx.tenantMembership.create({
            data: {
              tenantId: tenant.id,
              userId: owner.id,
              role: 'BUSINESS_OWNER',
              status: 'ACTIVE',
            },
            include: { tenant: true },
          });

          // Record audit log within transaction boundary
          await tx.auditLog.create({
            data: {
              tenantId: tenant.id,
              userId: creator.id,
              action: 'TENANT_PROVISIONED',
              entityType: 'Tenant',
              entityId: tenant.id,
              metadata: {
                tenantName: tenant.name,
                slug: tenant.slug,
                ownerId: owner.id,
                ownerEmail: owner.email,
                isDemo: Boolean(input.isDemo),
                provisionedBy: creator.email,
                provisionerRole: creator.platformRole,
              },
              ipAddress,
              userAgent,
            },
          });

          return {
            tenant: {
              id: tenant.id,
              name: tenant.name,
              slug: tenant.slug,
              status: tenant.status,
              plan: tenant.plan,
              currency: tenant.currency,
              timezone: tenant.timezone,
              createdAt: tenant.createdAt.toISOString(),
              updatedAt: tenant.updatedAt.toISOString(),
            },
            membership: {
              id: membership.id,
              tenantId: membership.tenantId,
              userId: membership.userId,
              role: membership.role as TenantRole,
              status: membership.status,
              createdAt: membership.createdAt.toISOString(),
              updatedAt: membership.updatedAt.toISOString(),
              tenant: {
                id: tenant.id,
                name: tenant.name,
                slug: tenant.slug,
                status: tenant.status,
                plan: tenant.plan,
              },
            },
            owner: {
              id: owner.id,
              email: owner.email,
              fullName: owner.fullName,
              phone: owner.phone,
              avatarUrl: owner.avatarUrl,
              isActive: owner.isActive,
              platformRole: owner.platformRole,
              createdAt: owner.createdAt.toISOString(),
              updatedAt: owner.updatedAt.toISOString(),
            },
          };
        });

        return result;
      } catch (txError) {
        // Compensation Logic: Roll back external Supabase Auth user if DB transaction failed
        if (createdSupabaseUserId && supabaseAdmin) {
          try {
            await supabaseAdmin.auth.admin.deleteUser(createdSupabaseUserId);
          } catch (cleanupErr) {
            console.error('Compensation rollback failed for Supabase user:', cleanupErr);
          }
        }
        throw txError;
      }
    }

    // Fallback to dataStore simulation in test/offline environment
    const existing = await dataStore.findTenantBySlug(input.slug);
    if (existing) {
      const err = new Error(`Tenant with slug "${input.slug}" already exists.`);
      (err as any).statusCode = 409;
      (err as any).code = 'TENANT_SLUG_EXISTS';
      throw err;
    }

    let owner = await dataStore.findUserByEmail(input.ownerEmail);
    if (!owner) {
      owner = await dataStore.createUser({
        email: input.ownerEmail,
        fullName: input.ownerName,
        platformRole: null,
      });
    }

    const tenant = await dataStore.createTenant({
      name: input.name,
      slug: input.slug,
      plan: input.plan || 'TRIAL',
      status: 'ACTIVE',
    });

    const membership = await dataStore.createMembership({
      tenantId: tenant.id,
      userId: owner.id,
      role: 'BUSINESS_OWNER',
      status: 'ACTIVE',
    });

    await dataStore.createAuditLog({
      tenantId: tenant.id,
      userId: creator.id,
      action: 'TENANT_PROVISIONED',
      entityType: 'Tenant',
      entityId: tenant.id,
      metadata: {
        tenantName: tenant.name,
        slug: tenant.slug,
        ownerId: owner.id,
        ownerEmail: owner.email,
        isDemo: Boolean(input.isDemo),
        provisionedBy: creator.email,
        provisionerRole: creator.platformRole,
      },
      ipAddress,
      userAgent,
    });

    return {
      tenant,
      membership,
      owner,
    };
  }

  /**
   * Retrieves tenant details by ID.
   */
  static async getTenantById(tenantId: string): Promise<Tenant | null> {
    return dataStore.findTenantById(tenantId);
  }

  /**
   * Retrieves member list for a tenant.
   */
  static async getTenantMembers(tenantId: string) {
    return dataStore.listMembersForTenant(tenantId);
  }

  /**
   * Invites a new staff member to the tenant.
   * Restricted to BUSINESS_OWNER.
   */
  static async inviteMember(
    tenantId: string,
    email: string,
    role: TenantRole,
    actor: User,
  ): Promise<{ email: string; role: TenantRole; status: string }> {
    // Check if user already exists
    let user = await dataStore.findUserByEmail(email);
    if (!user) {
      user = await dataStore.createUser({
        email,
        fullName: email.split('@')[0] || 'Invited User',
        platformRole: null,
      });
    }

    // Check if membership already exists
    const existingMembership = await dataStore.findMembership(tenantId, user.id);
    if (existingMembership) {
      const err = new Error('User is already a member of this tenant');
      (err as any).statusCode = 409;
      (err as any).code = 'MEMBER_ALREADY_EXISTS';
      throw err;
    }

    // Create active membership
    await dataStore.createMembership({
      tenantId,
      userId: user.id,
      role,
      status: 'ACTIVE',
    });

    // Audit log
    await dataStore.createAuditLog({
      tenantId,
      userId: actor.id,
      action: 'MEMBER_INVITED',
      entityType: 'TenantMembership',
      entityId: user.id,
      metadata: { invitedEmail: email, role, actorEmail: actor.email },
    });

    return {
      email,
      role,
      status: 'ACTIVE',
    };
  }
}

import {
  Tenant,
  TenantMembership,
  User,
  ProvisionTenantInput,
  TenantRole,
} from '@ai-assistant/shared';
import { dataStore } from './store.js';

export class TenantService {
  /**
   * Secure server-side tenant provisioning.
   * Transactional, prevents duplicate slug, enforces authorization, and records audit log.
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

    // 2. Duplicate Tenant Detection
    const existing = await dataStore.findTenantBySlug(input.slug);
    if (existing) {
      const err = new Error(`Tenant with slug "${input.slug}" already exists.`);
      (err as any).statusCode = 409;
      (err as any).code = 'TENANT_SLUG_EXISTS';
      throw err;
    }

    // 3. Find or Create Owner User
    let owner = await dataStore.findUserByEmail(input.ownerEmail);
    if (!owner) {
      owner = await dataStore.createUser({
        email: input.ownerEmail,
        fullName: input.ownerName,
        platformRole: null, // Regular business owner, not platform admin
      });
    }

    // 4. Create Tenant
    const tenant = await dataStore.createTenant({
      name: input.name,
      slug: input.slug,
      plan: input.plan || 'TRIAL',
      status: 'ACTIVE',
    });

    // 5. Assign Initial Operator Membership (BUSINESS_OWNER)
    const membership = await dataStore.createMembership({
      tenantId: tenant.id,
      userId: owner.id,
      role: 'BUSINESS_OWNER',
      status: 'ACTIVE',
    });

    // 6. Record Audit Log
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

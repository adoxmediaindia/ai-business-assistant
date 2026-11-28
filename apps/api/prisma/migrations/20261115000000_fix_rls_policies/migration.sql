-- =============================================================================
-- Migration: 20261115000000_fix_rls_policies
-- Purpose: Remediate SEC-02, SEC-10, SEC-14 RLS vulnerabilities
--   1. Harden SECURITY DEFINER functions with search_path = public, auth, pg_temp
--   2. Revoke PUBLIC execution on security functions; grant only to authenticated and service_role
--   3. Add WITH CHECK clauses to all UPDATE policies to prevent cross-tenant data corruption
--   4. Implement prevent_tenant_reassignment() trigger ensuring tenant_id is immutable
--   5. Fix membership policy to prevent infinite recursion
-- Timeline: November 2026
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. HARDEN SECURITY DEFINER HELPER FUNCTIONS
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.auth_has_tenant_access(target_tenant_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tenant_memberships tm
    WHERE tm.tenant_id = target_tenant_id
      AND tm.user_id = auth.uid()::text
      AND tm.status = 'ACTIVE'
  ) OR EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = auth.uid()::text
      AND u.platform_role = 'SUPER_ADMIN'
      AND u.is_active = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.auth_is_tenant_owner(target_tenant_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tenant_memberships tm
    WHERE tm.tenant_id = target_tenant_id
      AND tm.user_id = auth.uid()::text
      AND tm.role = 'BUSINESS_OWNER'
      AND tm.status = 'ACTIVE'
  ) OR EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = auth.uid()::text
      AND u.platform_role = 'SUPER_ADMIN'
      AND u.is_active = TRUE
  );
$$;

-- Revoke public execution privileges and restrict to authorized roles
REVOKE EXECUTE ON FUNCTION public.auth_has_tenant_access(TEXT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.auth_is_tenant_owner(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auth_has_tenant_access(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.auth_is_tenant_owner(TEXT) TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. IMMUTABLE TENANT OWNERSHIP TRIGGER FUNCTION
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.prevent_tenant_reassignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
    RAISE EXCEPTION 'Security Violation: Modifying tenant_id is strictly prohibited. Records cannot be reassigned across tenants.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.prevent_tenant_reassignment() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prevent_tenant_reassignment() TO authenticated, service_role;

-- Attach tenant_id immutability trigger to all tenant-partitioned tables
DROP TRIGGER IF EXISTS trg_prevent_tenant_reassignment_products ON public.products;
CREATE TRIGGER trg_prevent_tenant_reassignment_products
  BEFORE UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_tenant_reassignment();

DROP TRIGGER IF EXISTS trg_prevent_tenant_reassignment_retailers ON public.retailers;
CREATE TRIGGER trg_prevent_tenant_reassignment_retailers
  BEFORE UPDATE ON public.retailers
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_tenant_reassignment();

DROP TRIGGER IF EXISTS trg_prevent_tenant_reassignment_orders ON public.orders;
CREATE TRIGGER trg_prevent_tenant_reassignment_orders
  BEFORE UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_tenant_reassignment();

DROP TRIGGER IF EXISTS trg_prevent_tenant_reassignment_memberships ON public.tenant_memberships;
CREATE TRIGGER trg_prevent_tenant_reassignment_memberships
  BEFORE UPDATE ON public.tenant_memberships
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_tenant_reassignment();

DROP TRIGGER IF EXISTS trg_prevent_tenant_reassignment_invitations ON public.invitations;
CREATE TRIGGER trg_prevent_tenant_reassignment_invitations
  BEFORE UPDATE ON public.invitations
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_tenant_reassignment();

-- -----------------------------------------------------------------------------
-- 3. HARDEN ALL UPDATE POLICIES WITH WITH CHECK CLAUSES
-- -----------------------------------------------------------------------------

-- Tenants: Update requires ownership and enforces check on new state
DROP POLICY IF EXISTS "tenants_update_policy" ON "tenants";
CREATE POLICY "tenants_update_policy" ON "tenants"
  FOR UPDATE
  USING (public.auth_is_tenant_owner(id))
  WITH CHECK (public.auth_is_tenant_owner(id));

-- Users: Update requires user self-identity
DROP POLICY IF EXISTS "users_update_policy" ON "users";
CREATE POLICY "users_update_policy" ON "users"
  FOR UPDATE
  USING (id = auth.uid()::text)
  WITH CHECK (id = auth.uid()::text);

-- Tenant Memberships: Non-recursive select and protected update
DROP POLICY IF EXISTS "memberships_select_policy" ON "tenant_memberships";
CREATE POLICY "memberships_select_policy" ON "tenant_memberships"
  FOR SELECT
  USING (
    user_id = auth.uid()::text
    OR public.auth_has_tenant_access(tenant_id)
  );

DROP POLICY IF EXISTS "memberships_update_policy" ON "tenant_memberships";
CREATE POLICY "memberships_update_policy" ON "tenant_memberships"
  FOR UPDATE
  USING (public.auth_is_tenant_owner(tenant_id))
  WITH CHECK (public.auth_is_tenant_owner(tenant_id));

-- Invitations: Update requires tenant ownership
DROP POLICY IF EXISTS "invitations_update_policy" ON "invitations";
CREATE POLICY "invitations_update_policy" ON "invitations"
  FOR UPDATE
  USING (public.auth_is_tenant_owner(tenant_id))
  WITH CHECK (public.auth_is_tenant_owner(tenant_id));

-- Products: Update requires tenant access and preserves tenant ownership
DROP POLICY IF EXISTS "products_update_policy" ON "products";
CREATE POLICY "products_update_policy" ON "products"
  FOR UPDATE
  USING (public.auth_has_tenant_access(tenant_id))
  WITH CHECK (public.auth_has_tenant_access(tenant_id));

-- Retailers: Update requires tenant access and preserves tenant ownership
DROP POLICY IF EXISTS "retailers_update_policy" ON "retailers";
CREATE POLICY "retailers_update_policy" ON "retailers"
  FOR UPDATE
  USING (public.auth_has_tenant_access(tenant_id))
  WITH CHECK (public.auth_has_tenant_access(tenant_id));

-- Orders: Update requires tenant access and preserves tenant ownership
DROP POLICY IF EXISTS "orders_update_policy" ON "orders";
CREATE POLICY "orders_update_policy" ON "orders"
  FOR UPDATE
  USING (public.auth_has_tenant_access(tenant_id))
  WITH CHECK (public.auth_has_tenant_access(tenant_id));

-- Order Items: Update requires parent order tenant access
DROP POLICY IF EXISTS "order_items_update_policy" ON "order_items";
CREATE POLICY "order_items_update_policy" ON "order_items"
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id
        AND public.auth_has_tenant_access(o.tenant_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id
        AND public.auth_has_tenant_access(o.tenant_id)
    )
  );

-- -----------------------------------------------------------------------------
-- 4. HARDEN AUDIT LOGS SELECT POLICY FOR SUPER_ADMIN VISIBILITY (MIG-04)
-- -----------------------------------------------------------------------------

DROP POLICY IF EXISTS "audit_logs_select_policy" ON "audit_logs";
CREATE POLICY "audit_logs_select_policy" ON "audit_logs"
  FOR SELECT
  USING (
    (tenant_id IS NOT NULL AND public.auth_is_tenant_owner(tenant_id))
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid()::text
        AND u.platform_role = 'SUPER_ADMIN'
        AND u.is_active = TRUE
    )
  );

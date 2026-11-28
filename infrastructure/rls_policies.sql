-- =============================================================================
-- PostgreSQL Row Level Security (RLS) Policies Architecture Specification
-- Project: AI Business Assistant Multi-Tenant SaaS
-- Migration History:
--   1. 20241115000000_multi_tenant_rls
--   2. 20261115000000_fix_rls_policies (Hardened search_path, WITH CHECK, Triggers)
-- Timeline: November 2026
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. SECURITY DEFINER HELPER FUNCTIONS (HARDENED SEARCH PATH & GRANTS)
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

REVOKE EXECUTE ON FUNCTION public.auth_has_tenant_access(TEXT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.auth_is_tenant_owner(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auth_has_tenant_access(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.auth_is_tenant_owner(TEXT) TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. IMMUTABLE TENANT TRIGGER FUNCTION (PREVENTS CROSS-TENANT REASSIGNMENT)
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

-- -----------------------------------------------------------------------------
-- 3. ENABLE ROW LEVEL SECURITY ON ALL TABLES
-- -----------------------------------------------------------------------------

ALTER TABLE "tenants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenant_memberships" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invitations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "products" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "retailers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "orders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "order_items" ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 4. TENANTS POLICIES
-- -----------------------------------------------------------------------------

DROP POLICY IF EXISTS "tenants_select_policy" ON "tenants";
CREATE POLICY "tenants_select_policy" ON "tenants"
  FOR SELECT
  USING (public.auth_has_tenant_access(id));

DROP POLICY IF EXISTS "tenants_update_policy" ON "tenants";
CREATE POLICY "tenants_update_policy" ON "tenants"
  FOR UPDATE
  USING (public.auth_is_tenant_owner(id))
  WITH CHECK (public.auth_is_tenant_owner(id));

DROP POLICY IF EXISTS "tenants_insert_policy" ON "tenants";
CREATE POLICY "tenants_insert_policy" ON "tenants"
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid()::text
        AND u.platform_role = 'SUPER_ADMIN'
    )
  );

-- -----------------------------------------------------------------------------
-- 5. USERS POLICIES
-- -----------------------------------------------------------------------------

DROP POLICY IF EXISTS "users_select_policy" ON "users";
CREATE POLICY "users_select_policy" ON "users"
  FOR SELECT
  USING (
    id = auth.uid()::text
    OR EXISTS (
      SELECT 1 FROM public.tenant_memberships tm1
      JOIN public.tenant_memberships tm2 ON tm1.tenant_id = tm2.tenant_id
      WHERE tm1.user_id = auth.uid()::text
        AND tm2.user_id = users.id
        AND tm1.status = 'ACTIVE'
    )
  );

DROP POLICY IF EXISTS "users_update_policy" ON "users";
CREATE POLICY "users_update_policy" ON "users"
  FOR UPDATE
  USING (id = auth.uid()::text)
  WITH CHECK (id = auth.uid()::text);

-- -----------------------------------------------------------------------------
-- 6. TENANT MEMBERSHIPS POLICIES & TRIGGERS
-- -----------------------------------------------------------------------------

DROP POLICY IF EXISTS "memberships_select_policy" ON "tenant_memberships";
CREATE POLICY "memberships_select_policy" ON "tenant_memberships"
  FOR SELECT
  USING (
    user_id = auth.uid()::text
    OR public.auth_has_tenant_access(tenant_id)
  );

DROP POLICY IF EXISTS "memberships_insert_policy" ON "tenant_memberships";
CREATE POLICY "memberships_insert_policy" ON "tenant_memberships"
  FOR INSERT
  WITH CHECK (public.auth_is_tenant_owner(tenant_id));

DROP POLICY IF EXISTS "memberships_update_policy" ON "tenant_memberships";
CREATE POLICY "memberships_update_policy" ON "tenant_memberships"
  FOR UPDATE
  USING (public.auth_is_tenant_owner(tenant_id))
  WITH CHECK (public.auth_is_tenant_owner(tenant_id));

DROP POLICY IF EXISTS "memberships_delete_policy" ON "tenant_memberships";
CREATE POLICY "memberships_delete_policy" ON "tenant_memberships"
  FOR DELETE
  USING (public.auth_is_tenant_owner(tenant_id));

DROP TRIGGER IF EXISTS trg_prevent_tenant_reassignment_memberships ON public.tenant_memberships;
CREATE TRIGGER trg_prevent_tenant_reassignment_memberships
  BEFORE UPDATE ON public.tenant_memberships
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_tenant_reassignment();

-- -----------------------------------------------------------------------------
-- 7. INVITATIONS POLICIES & TRIGGERS
-- -----------------------------------------------------------------------------

DROP POLICY IF EXISTS "invitations_select_policy" ON "invitations";
CREATE POLICY "invitations_select_policy" ON "invitations"
  FOR SELECT
  USING (public.auth_has_tenant_access(tenant_id) OR email = (SELECT email FROM public.users WHERE id = auth.uid()::text));

DROP POLICY IF EXISTS "invitations_insert_policy" ON "invitations";
CREATE POLICY "invitations_insert_policy" ON "invitations"
  FOR INSERT
  WITH CHECK (public.auth_is_tenant_owner(tenant_id));

DROP POLICY IF EXISTS "invitations_update_policy" ON "invitations";
CREATE POLICY "invitations_update_policy" ON "invitations"
  FOR UPDATE
  USING (public.auth_is_tenant_owner(tenant_id))
  WITH CHECK (public.auth_is_tenant_owner(tenant_id));

DROP POLICY IF EXISTS "invitations_delete_policy" ON "invitations";
CREATE POLICY "invitations_delete_policy" ON "invitations"
  FOR DELETE
  USING (public.auth_is_tenant_owner(tenant_id));

DROP TRIGGER IF EXISTS trg_prevent_tenant_reassignment_invitations ON public.invitations;
CREATE TRIGGER trg_prevent_tenant_reassignment_invitations
  BEFORE UPDATE ON public.invitations
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_tenant_reassignment();

-- -----------------------------------------------------------------------------
-- 8. AUDIT LOGS POLICIES (APPEND-ONLY, IMMUTABLE)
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

DROP POLICY IF EXISTS "audit_logs_insert_policy" ON "audit_logs";
CREATE POLICY "audit_logs_insert_policy" ON "audit_logs"
  FOR INSERT
  WITH CHECK (
    tenant_id IS NULL
    OR public.auth_has_tenant_access(tenant_id)
  );

-- No UPDATE or DELETE policies on audit_logs.

-- -----------------------------------------------------------------------------
-- 9. PRODUCTS POLICIES & TRIGGERS
-- -----------------------------------------------------------------------------

DROP POLICY IF EXISTS "products_select_policy" ON "products";
CREATE POLICY "products_select_policy" ON "products"
  FOR SELECT
  USING (public.auth_has_tenant_access(tenant_id));

DROP POLICY IF EXISTS "products_insert_policy" ON "products";
CREATE POLICY "products_insert_policy" ON "products"
  FOR INSERT
  WITH CHECK (public.auth_has_tenant_access(tenant_id));

DROP POLICY IF EXISTS "products_update_policy" ON "products";
CREATE POLICY "products_update_policy" ON "products"
  FOR UPDATE
  USING (public.auth_has_tenant_access(tenant_id))
  WITH CHECK (public.auth_has_tenant_access(tenant_id));

DROP POLICY IF EXISTS "products_delete_policy" ON "products";
CREATE POLICY "products_delete_policy" ON "products"
  FOR DELETE
  USING (public.auth_is_tenant_owner(tenant_id));

DROP TRIGGER IF EXISTS trg_prevent_tenant_reassignment_products ON public.products;
CREATE TRIGGER trg_prevent_tenant_reassignment_products
  BEFORE UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_tenant_reassignment();

-- -----------------------------------------------------------------------------
-- 10. RETAILERS POLICIES & TRIGGERS
-- -----------------------------------------------------------------------------

DROP POLICY IF EXISTS "retailers_select_policy" ON "retailers";
CREATE POLICY "retailers_select_policy" ON "retailers"
  FOR SELECT
  USING (public.auth_has_tenant_access(tenant_id));

DROP POLICY IF EXISTS "retailers_insert_policy" ON "retailers";
CREATE POLICY "retailers_insert_policy" ON "retailers"
  FOR INSERT
  WITH CHECK (public.auth_has_tenant_access(tenant_id));

DROP POLICY IF EXISTS "retailers_update_policy" ON "retailers";
CREATE POLICY "retailers_update_policy" ON "retailers"
  FOR UPDATE
  USING (public.auth_has_tenant_access(tenant_id))
  WITH CHECK (public.auth_has_tenant_access(tenant_id));

DROP POLICY IF EXISTS "retailers_delete_policy" ON "retailers";
CREATE POLICY "retailers_delete_policy" ON "retailers"
  FOR DELETE
  USING (public.auth_is_tenant_owner(tenant_id));

DROP TRIGGER IF EXISTS trg_prevent_tenant_reassignment_retailers ON public.retailers;
CREATE TRIGGER trg_prevent_tenant_reassignment_retailers
  BEFORE UPDATE ON public.retailers
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_tenant_reassignment();

-- -----------------------------------------------------------------------------
-- 11. ORDERS POLICIES & TRIGGERS
-- -----------------------------------------------------------------------------

DROP POLICY IF EXISTS "orders_select_policy" ON "orders";
CREATE POLICY "orders_select_policy" ON "orders"
  FOR SELECT
  USING (public.auth_has_tenant_access(tenant_id));

DROP POLICY IF EXISTS "orders_insert_policy" ON "orders";
CREATE POLICY "orders_insert_policy" ON "orders"
  FOR INSERT
  WITH CHECK (public.auth_has_tenant_access(tenant_id));

DROP POLICY IF EXISTS "orders_update_policy" ON "orders";
CREATE POLICY "orders_update_policy" ON "orders"
  FOR UPDATE
  USING (public.auth_has_tenant_access(tenant_id))
  WITH CHECK (public.auth_has_tenant_access(tenant_id));

DROP POLICY IF EXISTS "orders_delete_policy" ON "orders";
CREATE POLICY "orders_delete_policy" ON "orders"
  FOR DELETE
  USING (public.auth_is_tenant_owner(tenant_id));

DROP TRIGGER IF EXISTS trg_prevent_tenant_reassignment_orders ON public.orders;
CREATE TRIGGER trg_prevent_tenant_reassignment_orders
  BEFORE UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_tenant_reassignment();

-- -----------------------------------------------------------------------------
-- 12. ORDER ITEMS POLICIES
-- -----------------------------------------------------------------------------

DROP POLICY IF EXISTS "order_items_select_policy" ON "order_items";
CREATE POLICY "order_items_select_policy" ON "order_items"
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id
        AND public.auth_has_tenant_access(o.tenant_id)
    )
  );

DROP POLICY IF EXISTS "order_items_insert_policy" ON "order_items";
CREATE POLICY "order_items_insert_policy" ON "order_items"
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id
        AND public.auth_has_tenant_access(o.tenant_id)
    )
  );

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

DROP POLICY IF EXISTS "order_items_delete_policy" ON "order_items";
CREATE POLICY "order_items_delete_policy" ON "order_items"
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id
        AND public.auth_is_tenant_owner(o.tenant_id)
    )
  );

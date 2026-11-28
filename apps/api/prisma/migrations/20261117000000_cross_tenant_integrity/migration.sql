-- =============================================================================
-- Migration: 20261117000000_cross_tenant_integrity
-- Purpose: Enforce database-level cross-tenant relational integrity
--   1. Trigger on `orders`: Prohibits cross-tenant retailer assignment.
--      (retailer_id must belong to orders.tenant_id)
--   2. Trigger on `order_items`: Prohibits cross-tenant product assignment.
--      (order_id and product_id must belong to the exact same tenant)
--   3. Functions configured with safe search_path, SECURITY DEFINER, and explicit GRANTS.
-- Timeline: November 2026
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. ORDER -> RETAILER CROSS-TENANT INTEGRITY FUNCTION & TRIGGER
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.validate_order_retailer_tenant()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_retailer_tenant_id TEXT;
BEGIN
  -- Defensive null check
  IF NEW.retailer_id IS NULL OR NEW.tenant_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Look up the tenant_id of the referenced retailer
  SELECT r.tenant_id INTO v_retailer_tenant_id
  FROM public.retailers r
  WHERE r.id = NEW.retailer_id;

  -- If retailer row does not exist, allow foreign key constraint to raise standard 23503
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  -- Enforce tenant match between Order and Retailer (sanitized generic exception without data leakage)
  IF v_retailer_tenant_id IS DISTINCT FROM NEW.tenant_id THEN
    RAISE EXCEPTION 'Cross-Tenant Integrity Violation: Invalid retailer for tenant'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.validate_order_retailer_tenant() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_order_retailer_tenant() TO authenticated, service_role, postgres;

DROP TRIGGER IF EXISTS trg_validate_order_retailer_tenant ON public.orders;
CREATE TRIGGER trg_validate_order_retailer_tenant
  BEFORE INSERT OR UPDATE OF retailer_id, tenant_id ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_order_retailer_tenant();

-- -----------------------------------------------------------------------------
-- 2. ORDER ITEM -> ORDER & PRODUCT CROSS-TENANT INTEGRITY FUNCTION & TRIGGER
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.validate_order_item_product_tenant()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_order_tenant_id TEXT;
  v_product_tenant_id TEXT;
BEGIN
  -- Defensive null check
  IF NEW.order_id IS NULL OR NEW.product_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Retrieve parent order tenant_id
  SELECT o.tenant_id INTO v_order_tenant_id
  FROM public.orders o
  WHERE o.id = NEW.order_id;

  -- If order does not exist, allow foreign key constraint to raise standard 23503
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  -- Retrieve referenced product tenant_id
  SELECT p.tenant_id INTO v_product_tenant_id
  FROM public.products p
  WHERE p.id = NEW.product_id;

  -- If product does not exist, allow foreign key constraint to raise standard 23503
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  -- Enforce tenant match between Order and Product (sanitized generic exception without data leakage)
  IF v_order_tenant_id IS DISTINCT FROM v_product_tenant_id THEN
    RAISE EXCEPTION 'Cross-Tenant Integrity Violation: Invalid product for order tenant'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.validate_order_item_product_tenant() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_order_item_product_tenant() TO authenticated, service_role, postgres;

DROP TRIGGER IF EXISTS trg_validate_order_item_product_tenant ON public.order_items;
CREATE TRIGGER trg_validate_order_item_product_tenant
  BEFORE INSERT OR UPDATE OF order_id, product_id ON public.order_items
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_order_item_product_tenant();

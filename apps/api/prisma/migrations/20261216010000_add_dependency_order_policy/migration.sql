ALTER TABLE "projects_tenants"
  ADD COLUMN "dependency_order_policy" TEXT NOT NULL DEFAULT 'warn',
  ADD CONSTRAINT "projects_dependency_order_policy_valid"
    CHECK ("dependency_order_policy" IN ('warn', 'block'));

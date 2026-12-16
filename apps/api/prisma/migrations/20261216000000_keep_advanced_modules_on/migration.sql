-- These modules are now off by default. Organizations that already exist keep
-- them on: store the previous default wherever no choice was stored.
INSERT INTO "projects_organization_modules"
  ("id", "tenant_id", "module", "is_enabled", "created_at", "updated_at")
SELECT
  'orgmod_' || md5(tenant."id" || ':' || advanced.module),
  tenant."id",
  advanced.module,
  TRUE,
  EXTRACT(EPOCH FROM NOW())::BIGINT,
  EXTRACT(EPOCH FROM NOW())::BIGINT
FROM "projects_tenants" AS tenant
CROSS JOIN (
  VALUES
    ('fleet'),
    ('usage-dashboards'),
    ('git-diffs'),
    ('agent-routing'),
    ('delivery-library'),
    ('client-portal'),
    ('project-finance')
) AS advanced(module)
ON CONFLICT ("tenant_id", "module") DO NOTHING;

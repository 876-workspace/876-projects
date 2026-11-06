-- Seed the default level-2 "Feature" work item type for every existing tenant.
-- Additive and idempotent: inserts only where the tenant has no "feature" key.
-- No updates or deletes; Task (level 1) can now be parented by a Feature.
INSERT INTO "projects_work_item_types" (
  "id", "tenant_id", "key", "name", "icon_key", "color",
  "hierarchy_level", "description", "is_default", "position",
  "archived_at", "created_at", "updated_at"
)
SELECT
  'wit_' || replace(gen_random_uuid()::text, '-', ''),
  tenant."id", 'feature', 'Feature', 'layers', '#7c3aed',
  2, NULL, false,
  COALESCE((SELECT MAX(existing."position") + 1 FROM "projects_work_item_types" existing WHERE existing."tenant_id" = tenant."id"), 0),
  NULL,
  extract(epoch FROM now())::bigint,
  extract(epoch FROM now())::bigint
FROM "projects_tenants" tenant
WHERE NOT EXISTS (
  SELECT 1 FROM "projects_work_item_types" existing
  WHERE existing."tenant_id" = tenant."id" AND existing."key" = 'feature'
)
ON CONFLICT ("tenant_id", "key") DO NOTHING;

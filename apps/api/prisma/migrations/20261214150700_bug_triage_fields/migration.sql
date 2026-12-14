WITH defaults("key", "label", "position", "options") AS (
  VALUES
    ('bug-severity', 'Severity', 0,
      '[{"key":"critical","label":"Critical"},{"key":"major","label":"Major"},{"key":"minor","label":"Minor"},{"key":"cosmetic","label":"Cosmetic"}]'::jsonb),
    ('bug-classification', 'Classification', 1,
      '[{"key":"functional","label":"Functional"},{"key":"performance","label":"Performance"},{"key":"accessibility","label":"Accessibility"},{"key":"security","label":"Security"},{"key":"compatibility","label":"Compatibility"},{"key":"other","label":"Other"}]'::jsonb)
),
bugs AS (
  SELECT "id", "tenant_id"
  FROM "projects_work_item_types"
  WHERE "key" = 'bug' AND "archived_at" IS NULL
),
inserted_fields AS (
  INSERT INTO "projects_custom_fields" (
    "id", "tenant_id", "key", "label", "field_type", "options",
    "required", "position", "created_at", "updated_at"
  )
  SELECT 'cf_' || replace(gen_random_uuid()::text, '-', ''), bugs."tenant_id",
    defaults."key", defaults."label", 'select', defaults."options",
    false, defaults."position", extract(epoch FROM now())::bigint, extract(epoch FROM now())::bigint
  FROM bugs CROSS JOIN defaults
  ON CONFLICT ("tenant_id", "key") DO NOTHING
  RETURNING "id", "tenant_id"
)
INSERT INTO "projects_custom_fields_on_types" ("tenant_id", "field_id", "type_id")
SELECT inserted_fields."tenant_id", inserted_fields."id", bugs."id"
FROM inserted_fields JOIN bugs USING ("tenant_id");

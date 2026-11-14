DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'projects_project_development_policies'
      AND column_name = 'docs_tier1_gate'
  ) THEN
    INSERT INTO "preference_values" (
      "id",
      "organization_id",
      "key",
      "scope_type",
      "scope_id",
      "value",
      "locked",
      "revision",
      "updated_by",
      "created_at",
      "updated_at"
    )
    SELECT DISTINCT
      'pref_docs_gate_' || t."organization_id",
      t."organization_id",
      'docs.gate',
      'organization',
      t."organization_id",
      to_jsonb('contracts'::text),
      false,
      1,
      NULL,
      EXTRACT(EPOCH FROM NOW())::BIGINT,
      EXTRACT(EPOCH FROM NOW())::BIGINT
    FROM "projects_project_development_policies" p
    INNER JOIN "projects_tenants" t ON t."id" = p."tenant_id"
    WHERE p."docs_tier1_gate" = true
    ON CONFLICT ("organization_id", "key", "scope_type", "scope_id")
    DO UPDATE SET
      "value" = EXCLUDED."value",
      "updated_at" = EXCLUDED."updated_at"
    WHERE "preference_values"."value" IS DISTINCT FROM EXCLUDED."value";
  END IF;
END $$;

ALTER TABLE "projects_project_development_policies"
  DROP COLUMN IF EXISTS "docs_tier1_gate";

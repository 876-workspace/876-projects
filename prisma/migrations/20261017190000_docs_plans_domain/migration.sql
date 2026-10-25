-- Dedicated Plans domain: separate tables so Plans are no longer Docs pages.
-- Backfill is idempotent (ON CONFLICT DO NOTHING, deterministic numbering)
-- and preserves source IDs, so Run/Task pins keep resolving unchanged.
-- Wiki plan-kind rows win over their dpg_ import copies; native Docs plan
-- rows without a Wiki source move directly.

-- CreateTable
CREATE TABLE "projects_plans" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "kind" TEXT NOT NULL,
    "status" TEXT,
    "source_ref" TEXT,
    "current_revision_id" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_plan_revisions" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "plan_id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "body_markdown" TEXT NOT NULL,
    "content_format" TEXT NOT NULL DEFAULT 'markdown',
    "content_json" JSONB,
    "content_schema_version" INTEGER,
    "status" TEXT,
    "summary" TEXT,
    "source_ref" TEXT,
    "drafted_by_kind" TEXT,
    "drafted_by_id" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_plan_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_plan_associations" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "plan_id" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "relation" TEXT NOT NULL,
    "metadata" JSONB,
    "created_by_user_id" TEXT,
    "created_by_execution_id" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_plan_associations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "projects_plans_tenant_id_project_id_idx" ON "projects_plans"("tenant_id", "project_id");
CREATE INDEX "projects_plans_tenant_id_project_id_kind_status_idx" ON "projects_plans"("tenant_id", "project_id", "kind", "status");
CREATE UNIQUE INDEX "projects_plans_project_id_key_key" ON "projects_plans"("project_id", "key");
CREATE INDEX "projects_plan_revisions_tenant_id_project_id_plan_id_number_idx" ON "projects_plan_revisions"("tenant_id", "project_id", "plan_id", "number");
CREATE UNIQUE INDEX "projects_plan_revisions_plan_id_number_key" ON "projects_plan_revisions"("plan_id", "number");
CREATE INDEX "projects_plan_associations_tenant_id_project_id_target_type_target_id_idx" ON "projects_plan_associations"("tenant_id", "project_id", "target_type", "target_id");
CREATE INDEX "projects_plan_associations_tenant_id_plan_id_idx" ON "projects_plan_associations"("tenant_id", "plan_id");
CREATE UNIQUE INDEX "projects_plan_associations_plan_id_target_type_target_id_relation_key" ON "projects_plan_associations"("plan_id", "target_type", "target_id", "relation");

-- AddForeignKey
ALTER TABLE "projects_plans" ADD CONSTRAINT "projects_plans_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_plans" ADD CONSTRAINT "projects_plans_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_plan_revisions" ADD CONSTRAINT "projects_plan_revisions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_plan_revisions" ADD CONSTRAINT "projects_plan_revisions_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_plan_revisions" ADD CONSTRAINT "projects_plan_revisions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "projects_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_plan_associations" ADD CONSTRAINT "projects_plan_associations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_plan_associations" ADD CONSTRAINT "projects_plan_associations_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_plan_associations" ADD CONSTRAINT "projects_plan_associations_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "projects_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill B1: Wiki plan-kind rows become Plans with identical IDs.
-- Skipped where the Wiki tables are already gone (databases that applied the
-- pre-freeze M6 drop before it left the branch).
DO $$
BEGIN
  IF to_regclass('projects_wiki_pages') IS NULL THEN RETURN; END IF;
  INSERT INTO "projects_plans"
  ("id", "tenant_id", "project_id", "key", "title", "summary", "kind", "status", "source_ref", "current_revision_id", "created_at", "updated_at")
SELECT "w"."id", "w"."tenant_id", "w"."project_id", COALESCE("w"."slug", 'plan-' || "w"."id"),
  "w"."title", "w"."plan_summary",
  CASE WHEN "w"."kind" IN ('plan', 'specification') THEN 'project' ELSE "w"."kind" END,
  COALESCE("w"."plan_status", CASE WHEN "w"."kind" = 'issue-plan' THEN 'active' ELSE 'draft' END), "w"."plan_source_ref",
  "w"."current_revision_id", "w"."created_at", "w"."updated_at"
FROM "projects_wiki_pages" "w"
WHERE "w"."kind" IN ('issue-plan', 'plan', 'specification')
ON CONFLICT DO NOTHING;
END $$;

-- Backfill B2: native Docs plan rows without a Wiki source move directly.
DO $$
BEGIN
  IF to_regclass('projects_wiki_plan_metadata') IS NULL THEN RETURN; END IF;
  UPDATE projects_plans p
  SET kind = m.kind, status = m.status, summary = m.summary
  FROM projects_wiki_plan_metadata m JOIN projects_wiki_pages w ON w.id = m.page_id
  WHERE p.id = w.id AND w.kind = 'plan'
    AND p.current_revision_id IS NOT DISTINCT FROM w.current_revision_id;
END $$;

-- Branches on the compat column: databases that applied the pre-freeze M6b
-- removal treat every plan row as native.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'projects_docs_pages' AND column_name = 'wiki_source_id') THEN
    INSERT INTO "projects_plans"
      ("id", "tenant_id", "project_id", "key", "title", "summary", "kind", "status", "source_ref", "current_revision_id", "created_at", "updated_at")
    SELECT "d"."id", "d"."tenant_id", "d"."project_id", "d"."key",
      "d"."title", "d"."plan_summary", "d"."plan_kind", "d"."plan_status", "d"."plan_source_ref",
      "d"."published_revision_id", "d"."created_at", "d"."updated_at"
    FROM "projects_docs_pages" "d"
    WHERE "d"."plan_kind" IS NOT NULL AND "d"."wiki_source_id" IS NULL
    ON CONFLICT DO NOTHING;
  ELSE
    INSERT INTO "projects_plans"
      ("id", "tenant_id", "project_id", "key", "title", "summary", "kind", "status", "source_ref", "current_revision_id", "created_at", "updated_at")
    SELECT "d"."id", "d"."tenant_id", "d"."project_id", "d"."key",
      "d"."title", "d"."plan_summary", "d"."plan_kind", "d"."plan_status", "d"."plan_source_ref",
      "d"."published_revision_id", "d"."created_at", "d"."updated_at"
    FROM "projects_docs_pages" "d"
    WHERE "d"."plan_kind" IS NOT NULL
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

-- Backfill B3: Wiki revisions become immutable Plan revisions, numbered by age.
DO $$
BEGIN
  IF to_regclass('projects_wiki_revisions') IS NULL OR to_regclass('projects_wiki_pages') IS NULL THEN RETURN; END IF;
  INSERT INTO "projects_plan_revisions"
  ("id", "tenant_id", "project_id", "plan_id", "number", "title", "body_markdown", "content_format", "content_json", "content_schema_version", "status", "summary", "source_ref", "drafted_by_kind", "drafted_by_id", "created_at")
SELECT "r"."id", "r"."tenant_id", "w"."project_id", "r"."page_id",
  ROW_NUMBER() OVER (PARTITION BY "r"."page_id" ORDER BY "r"."created_at", "r"."id"),
  "r"."title", "r"."body", "r"."content_format", "r"."content_json", "r"."content_schema_version",
  COALESCE("w"."plan_status", "p"."status"), COALESCE("w"."plan_summary", "p"."summary"), "w"."plan_source_ref",
  CASE WHEN "r"."author_user_id" IS NULL THEN NULL ELSE 'user' END, "r"."author_user_id",
  "r"."created_at"
FROM "projects_wiki_revisions" "r"
JOIN "projects_wiki_pages" "w" ON "w"."id" = "r"."page_id"
JOIN "projects_plans" "p" ON "p"."id" = "w"."id"
WHERE "w"."kind" IN ('issue-plan', 'plan', 'specification')
ON CONFLICT DO NOTHING;
END $$;

-- Backfill B4: native Docs plan revisions move with their body snapshots.
-- Same compat-column branch as B2 (see above).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'projects_docs_pages' AND column_name = 'wiki_source_id') THEN
    INSERT INTO "projects_plan_revisions"
      ("id", "tenant_id", "project_id", "plan_id", "number", "title", "body_markdown", "content_format", "content_json", "content_schema_version", "status", "summary", "source_ref", "drafted_by_kind", "drafted_by_id", "created_at")
    SELECT "rv"."id", "rv"."tenant_id", "rv"."project_id", "rv"."page_id",
      COALESCE("rv"."plan_revision_number", "numbered"."fallback_number"),
      COALESCE("s"."title", "d"."title"), COALESCE("s"."body_markdown", ''),
      COALESCE("s"."content_format", 'markdown'), "s"."content_json", NULL,
      "rv"."plan_status", "rv"."plan_summary", "rv"."plan_source_ref",
      "rv"."drafted_by_kind", "rv"."drafted_by_id", "rv"."created_at"
    FROM "projects_docs_revisions" "rv"
    JOIN "projects_docs_pages" "d" ON "d"."id" = "rv"."page_id"
    JOIN (
      SELECT "id", ROW_NUMBER() OVER (PARTITION BY "page_id" ORDER BY "created_at", "id") AS "fallback_number"
      FROM "projects_docs_revisions"
    ) "numbered" ON "numbered"."id" = "rv"."id"
    LEFT JOIN "projects_docs_revision_sections" "s"
      ON "s"."revision_id" = "rv"."id" AND "s"."key" = 'body'
    WHERE "d"."plan_kind" IS NOT NULL AND "d"."wiki_source_id" IS NULL
    ON CONFLICT DO NOTHING;
  ELSE
    INSERT INTO "projects_plan_revisions"
      ("id", "tenant_id", "project_id", "plan_id", "number", "title", "body_markdown", "content_format", "content_json", "content_schema_version", "status", "summary", "source_ref", "drafted_by_kind", "drafted_by_id", "created_at")
    SELECT "rv"."id", "rv"."tenant_id", "rv"."project_id", "rv"."page_id",
      COALESCE("rv"."plan_revision_number", "numbered"."fallback_number"),
      COALESCE("s"."title", "d"."title"), COALESCE("s"."body_markdown", ''),
      COALESCE("s"."content_format", 'markdown'), "s"."content_json", NULL,
      "rv"."plan_status", "rv"."plan_summary", "rv"."plan_source_ref",
      "rv"."drafted_by_kind", "rv"."drafted_by_id", "rv"."created_at"
    FROM "projects_docs_revisions" "rv"
    JOIN "projects_docs_pages" "d" ON "d"."id" = "rv"."page_id"
    JOIN (
      SELECT "id", ROW_NUMBER() OVER (PARTITION BY "page_id" ORDER BY "created_at", "id") AS "fallback_number"
      FROM "projects_docs_revisions"
    ) "numbered" ON "numbered"."id" = "rv"."id"
    LEFT JOIN "projects_docs_revision_sections" "s"
      ON "s"."revision_id" = "rv"."id" AND "s"."key" = 'body'
    WHERE "d"."plan_kind" IS NOT NULL
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

-- Backfill B5: Wiki associations for backfilled plans move with identical IDs.
DO $$
BEGIN
  IF to_regclass('projects_wiki_page_associations') IS NULL THEN RETURN; END IF;
  INSERT INTO "projects_plan_associations"
  ("id", "tenant_id", "project_id", "plan_id", "target_type", "target_id", "relation", "metadata", "created_by_user_id", "created_by_execution_id", "created_at")
SELECT "a"."id", "a"."tenant_id", "a"."project_id", "a"."page_id",
  "a"."target_type", "a"."target_id", "a"."relation", NULL,
  "a"."created_by_user_id", "a"."created_by_execution_id", "a"."created_at"
FROM "projects_wiki_page_associations" "a"
JOIN "projects_plans" "p" ON "p"."id" = "a"."page_id"
ON CONFLICT DO NOTHING;
END $$;

-- Backfill B6: legacy page-level issue/run ownership becomes links where no
-- equivalent link row exists. Synthetic IDs are deterministic per page.
DO $$
BEGIN
  IF to_regclass('projects_wiki_pages') IS NULL THEN RETURN; END IF;
  INSERT INTO "projects_plan_associations"
  ("id", "tenant_id", "project_id", "plan_id", "target_type", "target_id", "relation", "metadata", "created_by_user_id", "created_by_execution_id", "created_at")
SELECT 'plna_legacy_issue_' || "w"."id", "w"."tenant_id", "w"."project_id", "w"."id",
  'issue', "w"."issue_id", 'plans', NULL, NULL, NULL, "w"."created_at"
FROM "projects_wiki_pages" "w"
WHERE "w"."kind" IN ('issue-plan', 'plan', 'specification')
  AND "w"."issue_id" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "projects_plan_associations" "a"
    WHERE "a"."plan_id" = "w"."id" AND "a"."target_type" = 'issue'
      AND "a"."target_id" = "w"."issue_id" AND "a"."relation" = 'plans'
  )
ON CONFLICT DO NOTHING;

INSERT INTO "projects_plan_associations"
  ("id", "tenant_id", "project_id", "plan_id", "target_type", "target_id", "relation", "metadata", "created_by_user_id", "created_by_execution_id", "created_at")
SELECT 'plna_legacy_run_' || "w"."id", "w"."tenant_id", "w"."project_id", "w"."id",
  'run', "w"."run_id", 'documents', NULL, NULL, NULL, "w"."created_at"
FROM "projects_wiki_pages" "w"
WHERE "w"."kind" IN ('issue-plan', 'plan', 'specification')
  AND "w"."run_id" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "projects_plan_associations" "a"
    WHERE "a"."plan_id" = "w"."id" AND "a"."target_type" = 'run'
      AND "a"."target_id" = "w"."run_id" AND "a"."relation" = 'documents'
  )
ON CONFLICT DO NOTHING;
END $$;

-- Backfill B7: native Docs plan links move; docs-page targets become plans
-- (supersedes edges), everything else keeps its target type.
-- Same compat-column branch as B2 (see above).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'projects_docs_pages' AND column_name = 'wiki_source_id') THEN
    INSERT INTO "projects_plan_associations"
      ("id", "tenant_id", "project_id", "plan_id", "target_type", "target_id", "relation", "metadata", "created_by_user_id", "created_by_execution_id", "created_at")
    SELECT "l"."id", "l"."tenant_id", "l"."project_id", "l"."page_id",
      CASE WHEN "l"."target_type" = 'docs-page' THEN 'plan' ELSE "l"."target_type" END,
      "l"."target_id", "l"."relation", "l"."metadata",
      "l"."created_by_user_id", "l"."created_by_execution_id", "l"."created_at"
    FROM "projects_docs_page_links" "l"
    JOIN "projects_docs_pages" "d" ON "d"."id" = "l"."page_id"
    WHERE "d"."plan_kind" IS NOT NULL AND "d"."wiki_source_id" IS NULL
    ON CONFLICT DO NOTHING;
  ELSE
    INSERT INTO "projects_plan_associations"
      ("id", "tenant_id", "project_id", "plan_id", "target_type", "target_id", "relation", "metadata", "created_by_user_id", "created_by_execution_id", "created_at")
    SELECT "l"."id", "l"."tenant_id", "l"."project_id", "l"."page_id",
      CASE WHEN "l"."target_type" = 'docs-page' THEN 'plan' ELSE "l"."target_type" END,
      "l"."target_id", "l"."relation", "l"."metadata",
      "l"."created_by_user_id", "l"."created_by_execution_id", "l"."created_at"
    FROM "projects_docs_page_links" "l"
    JOIN "projects_docs_pages" "d" ON "d"."id" = "l"."page_id"
    WHERE "d"."plan_kind" IS NOT NULL
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

-- Verification is blocking: ON CONFLICT must never hide a missing or
-- divergent legacy revision. The source tables remain intact on failure.
DO $$
BEGIN
  IF to_regclass('projects_wiki_pages') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM projects_wiki_pages w
      LEFT JOIN projects_plans p ON p.id = w.id
      WHERE w.kind IN ('issue-plan', 'plan', 'specification') AND p.id IS NULL
    ) OR EXISTS (
      SELECT 1 FROM projects_wiki_revisions r
      JOIN projects_wiki_pages w ON w.id = r.page_id
      LEFT JOIN projects_plan_revisions p ON p.id = r.id AND p.plan_id = r.page_id
      WHERE w.kind IN ('issue-plan', 'plan', 'specification')
        AND (p.id IS NULL OR sha256(convert_to(p.body_markdown, 'UTF8')) <> sha256(convert_to(r.body, 'UTF8')))
    ) THEN
      RAISE EXCEPTION 'Wiki Plan extraction verification failed; source records retained';
    END IF;
  END IF;
END $$;

-- Documentation publications (D02, D03).
--
-- 1. The publish-event table is renamed to projects_docs_page_releases so the
--    word "publication" means only the book of pages.
-- 2. projects_docs_publications is created again for the new meaning: a
--    named, typed book of pages inside a project.
-- 3. Every page is placed in the publication of its current doc set; pages
--    with no set go to the knowledge base.
-- 4. A page inserted without a publication is placed by a trigger from its
--    unit kind, so every page always belongs to exactly one publication.
--
-- The kind and generator mapping below mirrors DOCS_SETS in
-- sdk/src/docs-templates.ts; docs.publications.migration.test.ts checks
-- that they agree.

-- 1. Rename publish events to page releases. Constraint names are checked
-- first so the migration also applies to databases created before the
-- tenant-key migration renamed them.
ALTER TABLE "projects_docs_publications" RENAME TO "projects_docs_page_releases";

DO $$
DECLARE
  rename_pair TEXT[];
BEGIN
  FOREACH rename_pair SLICE 1 IN ARRAY ARRAY[
    ARRAY['projects_docs_publications_pkey', 'projects_docs_page_releases_pkey'],
    ARRAY['projects_docs_publications_tenant_id_fkey', 'projects_docs_page_releases_tenant_id_fkey'],
    ARRAY['projects_docs_publications_tenant_id_project_id_fkey', 'projects_docs_page_releases_tenant_id_project_id_fkey'],
    ARRAY['projects_docs_publications_tenant_id_page_id_fkey', 'projects_docs_page_releases_tenant_id_page_id_fkey']
  ] LOOP
    IF EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = '"projects_docs_page_releases"'::regclass
        AND conname = rename_pair[1]
    ) THEN
      EXECUTE format(
        'ALTER TABLE "projects_docs_page_releases" RENAME CONSTRAINT %I TO %I',
        rename_pair[1],
        rename_pair[2]
      );
    END IF;
  END LOOP;
  FOREACH rename_pair SLICE 1 IN ARRAY ARRAY[
    ARRAY['projects_docs_publications_tenant_id_project_id_page_id_pub_idx', 'projects_docs_page_releases_tenant_id_project_id_page_id_pu_idx'],
    ARRAY['projects_docs_publications_tenant_id_page_id_idx', 'projects_docs_page_releases_tenant_id_page_id_idx']
  ] LOOP
    IF to_regclass(format('%I', rename_pair[1])) IS NOT NULL THEN
      EXECUTE format('ALTER INDEX %I RENAME TO %I', rename_pair[1], rename_pair[2]);
    END IF;
  END LOOP;
END
$$;

-- 2. Publications: typed books of pages.
CREATE TABLE "projects_docs_publications" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "subject_entity_id" TEXT,
    "visibility" TEXT NOT NULL DEFAULT 'internal',
    "profile" TEXT NOT NULL DEFAULT 'stripe',
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_docs_publications_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "projects_docs_publications_tenant_id_id_key" ON "projects_docs_publications"("tenant_id", "id");
CREATE UNIQUE INDEX "projects_docs_publications_tenant_id_project_id_slug_key" ON "projects_docs_publications"("tenant_id", "project_id", "slug");
CREATE UNIQUE INDEX "projects_docs_publications_tenant_id_project_id_kind_subjec_key" ON "projects_docs_publications"("tenant_id", "project_id", "kind", "subject_entity_id") NULLS NOT DISTINCT;
CREATE INDEX "projects_docs_publications_tenant_id_project_id_position_idx" ON "projects_docs_publications"("tenant_id", "project_id", "position");

ALTER TABLE "projects_docs_publications" ADD CONSTRAINT "projects_docs_publications_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_docs_publications" ADD CONSTRAINT "projects_docs_publications_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_docs_publications" ADD CONSTRAINT "projects_docs_publications_tenant_id_subject_entity_id_fkey" FOREIGN KEY ("tenant_id", "subject_entity_id") REFERENCES "projects_software_entities"("tenant_id", "id") ON DELETE SET NULL ("subject_entity_id") ON UPDATE CASCADE;

-- 3. The doc set of a page, its label and its position, mirroring DOCS_SETS.
CREATE FUNCTION "projects_docs_set_key"("unit_kind" TEXT, "generator" TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT COALESCE(
    (SELECT set_key FROM (VALUES
      ('openapi', 'api-reference'),
      ('schema', 'api-reference'),
      ('error-catalog', 'error-reference'),
      ('typedoc', 'sdk-reference'),
      ('cli', 'cli-reference'),
      ('mcp-tool-registry', 'mcp-tools'),
      ('config', 'configuration'),
      ('job-registry', 'internals'),
      ('storybook', 'internals')
    ) AS by_generator(generator_name, set_key)
    WHERE generator_name = "generator"),
    (SELECT set_key FROM (VALUES
      ('overview', 'overview'),
      ('architecture', 'overview'),
      ('quickstart', 'get-started'),
      ('how-to', 'guides'),
      ('runbook', 'guides'),
      ('feature', 'knowledge-base'),
      ('workflow', 'knowledge-base'),
      ('business-rule', 'knowledge-base'),
      ('concept', 'knowledge-base'),
      ('permissions', 'knowledge-base'),
      ('ui-surface', 'knowledge-base'),
      ('integration', 'knowledge-base'),
      ('message', 'knowledge-base'),
      ('decision', 'knowledge-base'),
      ('endpoint', 'api-reference'),
      ('event', 'api-reference'),
      ('data-model', 'api-reference'),
      ('error', 'error-reference'),
      ('sdk-resource', 'sdk-reference'),
      ('sdk-method', 'sdk-reference'),
      ('symbol', 'sdk-reference'),
      ('type', 'sdk-reference'),
      ('cli-command', 'cli-reference'),
      ('config', 'configuration'),
      ('metric', 'metrics'),
      ('analytics-report', 'metrics'),
      ('module', 'internals'),
      ('component', 'internals'),
      ('job', 'internals')
    ) AS by_kind(kind_name, set_key)
    WHERE kind_name = "unit_kind")
  );
$$;

CREATE FUNCTION "projects_docs_set_label"("set_key" TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT label FROM (VALUES
    ('overview', 'Overview', 0),
    ('get-started', 'Get started', 1),
    ('guides', 'Guides', 2),
    ('knowledge-base', 'Knowledge base', 3),
    ('api-reference', 'API reference', 4),
    ('sdk-reference', 'SDK reference', 5),
    ('error-reference', 'Error reference', 6),
    ('cli-reference', 'CLI reference', 7),
    ('mcp-tools', 'MCP tools', 8),
    ('configuration', 'Configuration', 9),
    ('metrics', 'Metrics and reports', 10),
    ('changelog', 'Changelog', 11),
    ('internals', 'For maintainers', 12)
  ) AS sets(key, label, position)
  WHERE key = "set_key";
$$;

CREATE FUNCTION "projects_docs_set_position"("set_key" TEXT)
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT COALESCE(array_position(ARRAY[
    'overview', 'get-started', 'guides', 'knowledge-base', 'api-reference',
    'sdk-reference', 'error-reference', 'cli-reference', 'mcp-tools',
    'configuration', 'metrics', 'changelog', 'internals'
  ], "set_key") - 1, 0);
$$;

-- Idempotent on (tenant, project, kind) without a subject: returns the
-- existing publication or creates "<Project name> <Set label>" with the
-- kind as its slug, adding a number when the slug is taken.
CREATE FUNCTION "projects_docs_provision_publication"(
  "p_tenant_id" TEXT,
  "p_project_id" TEXT,
  "p_kind" TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  publication_id TEXT;
  project_name TEXT;
  attempt INTEGER := 1;
  now_seconds BIGINT := floor(extract(epoch FROM clock_timestamp()))::BIGINT;
BEGIN
  LOOP
    SELECT "id" INTO publication_id
    FROM "projects_docs_publications"
    WHERE "tenant_id" = "p_tenant_id"
      AND "project_id" = "p_project_id"
      AND "kind" = "p_kind"
      AND "subject_entity_id" IS NULL;
    IF publication_id IS NOT NULL THEN
      RETURN publication_id;
    END IF;
    IF attempt > 20 THEN
      RAISE EXCEPTION 'Cannot provision the % publication for project %', "p_kind", "p_project_id";
    END IF;
    IF project_name IS NULL THEN
      SELECT "name" INTO project_name
      FROM "projects_projects"
      WHERE "tenant_id" = "p_tenant_id" AND "id" = "p_project_id";
    END IF;
    INSERT INTO "projects_docs_publications" (
      "id", "tenant_id", "project_id", "kind", "title", "slug",
      "position", "created_at", "updated_at"
    )
    VALUES (
      'dpbk_' || replace(gen_random_uuid()::TEXT, '-', ''),
      "p_tenant_id",
      "p_project_id",
      "p_kind",
      trim(COALESCE(project_name, '') || ' ' || COALESCE("projects_docs_set_label"("p_kind"), "p_kind")),
      CASE WHEN attempt = 1 THEN "p_kind" ELSE "p_kind" || '-' || attempt END,
      "projects_docs_set_position"("p_kind"),
      now_seconds,
      now_seconds
    )
    ON CONFLICT DO NOTHING;
    attempt := attempt + 1;
  END LOOP;
END
$$;

-- 4. Backfill: every page joins the publication of its current set, placed
-- by its generator first, then its unit kind, else the knowledge base.
ALTER TABLE "projects_docs_pages" ADD COLUMN "publication_id" TEXT;

WITH "page_sets" AS (
  SELECT
    "page"."id",
    "page"."tenant_id",
    "page"."project_id",
    COALESCE(
      "projects_docs_set_key"(
        "page"."unit_kind",
        COALESCE(
          (
            SELECT "source"."renderer_key"
            FROM "projects_docs_sections" AS "section"
            JOIN "projects_docs_generated_sources" AS "source"
              ON "source"."tenant_id" = "section"."tenant_id"
             AND "source"."section_id" = "section"."id"
            WHERE "section"."tenant_id" = "page"."tenant_id"
              AND "section"."page_id" = "page"."id"
              AND "source"."renderer_key" IN (
                'error-catalog', 'mcp-tool-registry', 'openapi', 'typedoc',
                'cli', 'config', 'schema', 'job-registry', 'storybook'
              )
            ORDER BY "section"."order", "section"."id"
            LIMIT 1
          ),
          (
            SELECT CASE "section"."owner"
              WHEN 'hybrid' THEN 'error-catalog'
              WHEN 'generated-tool-registry' THEN 'mcp-tool-registry'
              WHEN 'generated-openapi' THEN 'openapi'
              WHEN 'generated-typedoc' THEN 'typedoc'
              WHEN 'generated-cli' THEN 'cli'
              WHEN 'generated-job-registry' THEN 'job-registry'
              WHEN 'generated-storybook' THEN 'storybook'
            END
            FROM "projects_docs_sections" AS "section"
            WHERE "section"."tenant_id" = "page"."tenant_id"
              AND "section"."page_id" = "page"."id"
              AND "section"."owner" IN (
                'hybrid', 'generated-tool-registry', 'generated-openapi',
                'generated-typedoc', 'generated-cli', 'generated-job-registry',
                'generated-storybook'
              )
            ORDER BY "section"."order", "section"."id"
            LIMIT 1
          )
        )
      ),
      'knowledge-base'
    ) AS "set_key"
  FROM "projects_docs_pages" AS "page"
  WHERE "page"."publication_id" IS NULL
)
UPDATE "projects_docs_pages" AS "page"
SET "publication_id" = "projects_docs_provision_publication"(
  "page_sets"."tenant_id",
  "page_sets"."project_id",
  "page_sets"."set_key"
)
FROM "page_sets"
WHERE "page"."id" = "page_sets"."id";

ALTER TABLE "projects_docs_pages" ALTER COLUMN "publication_id" SET NOT NULL;
CREATE INDEX "projects_docs_pages_tenant_id_publication_id_idx" ON "projects_docs_pages"("tenant_id", "publication_id");
ALTER TABLE "projects_docs_pages" ADD CONSTRAINT "projects_docs_pages_tenant_id_publication_id_fkey" FOREIGN KEY ("tenant_id", "publication_id") REFERENCES "projects_docs_publications"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- 5. A page inserted without a publication joins the one for its unit kind.
CREATE FUNCTION "projects_docs_pages_assign_publication"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."publication_id" IS NULL THEN
    NEW."publication_id" := "projects_docs_provision_publication"(
      NEW."tenant_id",
      NEW."project_id",
      COALESCE("projects_docs_set_key"(NEW."unit_kind", NULL), 'knowledge-base')
    );
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER "projects_docs_pages_assign_publication"
BEFORE INSERT ON "projects_docs_pages"
FOR EACH ROW
EXECUTE FUNCTION "projects_docs_pages_assign_publication"();

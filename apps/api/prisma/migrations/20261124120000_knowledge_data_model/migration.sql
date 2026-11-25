-- Knowledge data model (software-understanding Phase 3).
-- Statements, examples, settings, lifecycles, behaviour changes, glossary terms, knowledge sources,
-- walkthroughs, page reads and Brief revisions; Decision body; one Brief per phase; project visibility.

-- Time-ordered ids for backfilled rows: UUIDv7 shape (48-bit millisecond timestamp, version 7, variant 10).
CREATE OR REPLACE FUNCTION pg_temp.uuidv7_hex() RETURNS text LANGUAGE sql AS $fn$
  SELECT lpad(to_hex((extract(epoch FROM clock_timestamp()) * 1000)::bigint), 12, '0')
    || '7' || substr(md5(random()::text || clock_timestamp()::text), 1, 3)
    || substr('89ab', floor(random() * 4)::int + 1, 1)
    || substr(md5(random()::text || clock_timestamp()::text), 1, 15)
$fn$;

-- Unique keys the composite tenant foreign keys point at.
CREATE UNIQUE INDEX "projects_repositories_tenant_id_id_key" ON "projects_repositories"("tenant_id", "id");
CREATE UNIQUE INDEX "projects_briefs_tenant_id_id_key" ON "projects_briefs"("tenant_id", "id");
CREATE UNIQUE INDEX "projects_decisions_tenant_id_id_key" ON "projects_decisions"("tenant_id", "id");
CREATE UNIQUE INDEX "projects_software_entities_tenant_id_id_key" ON "projects_software_entities"("tenant_id", "id");

-- New tables
-- CreateTable
CREATE TABLE "projects_software_statements" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "statement" TEXT NOT NULL,
    "why" TEXT,
    "scope" TEXT NOT NULL DEFAULT 'organization',
    "intent" TEXT NOT NULL DEFAULT 'undecided',
    "observed" TEXT NOT NULL DEFAULT 'unknown',
    "observed_text" TEXT,
    "observed_commit" TEXT,
    "risk" TEXT NOT NULL DEFAULT 'low',
    "question" TEXT,
    "recommended_answer" TEXT,
    "answered_by_user_id" TEXT,
    "answered_at" BIGINT,
    "reviewed_by_user_id" TEXT,
    "reviewed_at" BIGINT,
    "decision_id" TEXT,
    "issue_id" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "created_by_user_id" TEXT,
    "created_by_execution_id" TEXT,
    "archived_at" BIGINT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_software_statements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_software_statement_revisions" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "statement_id" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "content" JSONB NOT NULL,
    "note" TEXT,
    "created_by_user_id" TEXT,
    "created_by_execution_id" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_software_statement_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_software_examples" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "statement_id" TEXT,
    "title" TEXT NOT NULL,
    "given_text" TEXT NOT NULL,
    "when_text" TEXT NOT NULL,
    "then_text" TEXT NOT NULL,
    "input_json" JSONB,
    "expected_json" JSONB,
    "confirmed_by_user_id" TEXT,
    "confirmed_at" BIGINT,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "created_by_user_id" TEXT,
    "created_by_execution_id" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_software_examples_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_software_settings" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'organization',
    "value_type" TEXT NOT NULL,
    "default_value" JSONB,
    "allowed_values" JSONB,
    "owning_service" TEXT,
    "storage_location" TEXT,
    "precedence" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "read_permission" TEXT,
    "change_permission" TEXT,
    "effect_on_existing" TEXT NOT NULL DEFAULT 'none',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "created_by_user_id" TEXT,
    "created_by_execution_id" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_software_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_lifecycle_states" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "meaning" TEXT NOT NULL,
    "terminal" BOOLEAN NOT NULL DEFAULT false,
    "derived" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_lifecycle_states_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_lifecycle_transitions" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "from_state_id" TEXT NOT NULL,
    "to_state_id" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "guard" TEXT,
    "permission" TEXT,
    "effects" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "allowed" BOOLEAN NOT NULL DEFAULT true,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_lifecycle_transitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_behaviour_changes" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "entity_id" TEXT,
    "statement_id" TEXT,
    "category" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "before" TEXT,
    "after" TEXT,
    "risk" TEXT NOT NULL DEFAULT 'low',
    "pull_request" TEXT,
    "commit" TEXT,
    "issue_id" TEXT,
    "needs_review" BOOLEAN NOT NULL DEFAULT false,
    "reviewed_by_user_id" TEXT,
    "reviewed_at" BIGINT,
    "surprised" BOOLEAN NOT NULL DEFAULT false,
    "created_by_user_id" TEXT,
    "created_by_execution_id" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_behaviour_changes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_glossary_terms" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT,
    "context" TEXT NOT NULL DEFAULT '',
    "term" TEXT NOT NULL,
    "definition" TEXT NOT NULL,
    "avoid" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'proposed',
    "source" TEXT NOT NULL DEFAULT 'manual',
    "knowledge_source_id" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "created_by_user_id" TEXT,
    "created_by_execution_id" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_glossary_terms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_glossary_term_revisions" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "term_id" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "term" TEXT NOT NULL,
    "definition" TEXT NOT NULL,
    "avoid" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL,
    "note" TEXT,
    "created_by_user_id" TEXT,
    "created_by_execution_id" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_glossary_term_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_knowledge_sources" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "repository_id" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "record_type" TEXT,
    "record_id" TEXT,
    "content_hash" TEXT NOT NULL,
    "commit" TEXT,
    "state" TEXT NOT NULL DEFAULT 'current',
    "last_seen_at" BIGINT NOT NULL,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_knowledge_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_walkthroughs" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "demo_organization_note" TEXT,
    "created_by_user_id" TEXT,
    "created_by_execution_id" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_walkthroughs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_walkthrough_steps" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "walkthrough_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "instruction" TEXT NOT NULL,
    "expected" TEXT NOT NULL,
    "attachment_id" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_walkthrough_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_docs_page_reads" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "page_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "day" INTEGER NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_docs_page_reads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_brief_revisions" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "brief_id" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "objective" TEXT,
    "body_markdown" TEXT NOT NULL,
    "scope_paths" TEXT[],
    "forbidden_paths" TEXT[],
    "snapshot" JSONB,
    "note" TEXT,
    "author_execution_id" TEXT,
    "author_user_id" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_brief_revisions_pkey" PRIMARY KEY ("id")
);

-- Additive columns on existing tables
ALTER TABLE "projects_software_entities" ADD COLUMN "slug" TEXT;
ALTER TABLE "projects_software_entity_relations" ADD COLUMN "confidence" TEXT NOT NULL DEFAULT 'confirmed';
ALTER TABLE "projects_projects" ADD COLUMN "visibility" TEXT NOT NULL DEFAULT 'organization';
ALTER TABLE "projects_decisions" ADD COLUMN "body_markdown" TEXT, ADD COLUMN "category" TEXT, ADD COLUMN "adr_number" INTEGER;
ALTER TABLE "projects_decision_revisions" ADD COLUMN "body_markdown" TEXT;
ALTER TABLE "projects_briefs" ADD COLUMN "current_revision" INTEGER NOT NULL DEFAULT 1, ALTER COLUMN "run_id" DROP NOT NULL;
ALTER TABLE "projects_executions" ADD COLUMN "brief_revision_id" TEXT;
ALTER TABLE "projects_phase_notes" ADD COLUMN "brief_id" TEXT, ALTER COLUMN "phase_id" DROP NOT NULL;
ALTER TABLE "projects_project_members" ADD COLUMN "tenant_id" TEXT;

-- Readable addresses for existing entities: the key as a slug, when that is unique within the project.
UPDATE "projects_software_entities" e
SET "slug" = r.slug
FROM (
  SELECT "id", slug, row_number() OVER (PARTITION BY "tenant_id", "project_id", slug ORDER BY "created_at", "id") AS rn
  FROM (
    SELECT "id", "tenant_id", "project_id", "created_at",
      btrim(regexp_replace(lower("key"), '[^a-z0-9]+', '-', 'g'), '-') AS slug
    FROM "projects_software_entities"
  ) base
  WHERE slug <> ''
) r
WHERE e."id" = r."id" AND r.rn = 1;

-- Decision text: context, decision, rationale and verification become one body, keeping paragraphs.
UPDATE "projects_decisions"
SET "body_markdown" = concat_ws(E'\n\n',
  nullif(btrim("context_markdown"), ''), nullif(btrim("decision_markdown"), ''),
  nullif(btrim("rationale_markdown"), ''), nullif(btrim("verification_markdown"), ''));
UPDATE "projects_decision_revisions"
SET "body_markdown" = concat_ws(E'\n\n',
  nullif(btrim("context_markdown"), ''), nullif(btrim("decision_markdown"), ''),
  nullif(btrim("rationale_markdown"), ''), nullif(btrim("verification_markdown"), ''));

-- Project members carry their organization.
UPDATE "projects_project_members" m SET "tenant_id" = p."tenant_id"
FROM "projects_projects" p WHERE p."id" = m."project_id";

-- One Brief per phase, for good. Runs and retries are attempts on that Brief, never new Briefs.
-- 1. A successor that shares its predecessor's phase and Run becomes a revision of the first Brief of its chain.
-- 2. Of the remaining parentless Briefs of a phase, those of the same kind in another Run than the earliest
--    one (a retry in a later Run) fold into the earliest as later revisions; their Executions, reports and
--    checks move with them. Whatever stays parentless otherwise (another kind, or the same Run) becomes a
--    child of the earliest further below. Every Brief text survives as a revision; every note, link and
--    Execution is repointed, none is deleted.
DROP TABLE IF EXISTS pg_temp.brief_chain;
CREATE TEMP TABLE brief_chain AS
WITH RECURSIVE chain AS (
  SELECT b."id", b."id" AS root_id, 0 AS depth, ARRAY[b."id"] AS path
  FROM "projects_briefs" b
  WHERE NOT EXISTS (
    SELECT 1 FROM "projects_briefs" p
    WHERE p."id" = b."predecessor_brief_id"
      AND p."tenant_id" = b."tenant_id"
      AND b."phase_id" IS NOT NULL
      AND p."phase_id" = b."phase_id"
      AND p."run_id" IS NOT DISTINCT FROM b."run_id"
      AND p."parent_brief_id" IS NOT DISTINCT FROM b."parent_brief_id"
      AND p."parent_brief_id" IS DISTINCT FROM b."id"
      AND b."parent_brief_id" IS DISTINCT FROM p."id")
  UNION ALL
  SELECT s."id", c.root_id, c.depth + 1, c.path || s."id"
  FROM "projects_briefs" s
  JOIN chain c ON s."predecessor_brief_id" = c."id"
  JOIN "projects_briefs" r ON r."id" = c.root_id
  WHERE s."tenant_id" = r."tenant_id"
    AND s."phase_id" IS NOT NULL
    AND s."phase_id" = r."phase_id"
    AND s."run_id" IS NOT DISTINCT FROM r."run_id"
    AND s."parent_brief_id" IS NOT DISTINCT FROM r."parent_brief_id"
    AND s."parent_brief_id" IS DISTINCT FROM c."id"
    AND r."parent_brief_id" IS DISTINCT FROM s."id"
    AND NOT (s."id" = ANY(c.path)))
SELECT "id", root_id, depth FROM chain;

-- Chain roots that are parentless Briefs of a phase, earliest first within the phase.
DROP TABLE IF EXISTS pg_temp.brief_phase_roots;
CREATE TEMP TABLE brief_phase_roots AS
SELECT b."id", b."phase_id", b."kind", b."run_id", b."created_at",
  first_value(b."id") OVER w AS first_id,
  first_value(b."kind") OVER w AS first_kind,
  first_value(b."run_id") OVER w AS first_run_id
FROM "projects_briefs" b
WHERE b."id" IN (SELECT root_id FROM brief_chain WHERE depth = 0)
  AND b."phase_id" IS NOT NULL AND b."parent_brief_id" IS NULL
WINDOW w AS (PARTITION BY b."phase_id" ORDER BY b."created_at", b."id");

DROP TABLE IF EXISTS pg_temp.brief_fold;
CREATE TEMP TABLE brief_fold AS
WITH final_root AS (
  SELECT c."id", c.root_id AS chain_root_id, c.depth,
    COALESCE(
      (SELECT CASE WHEN pr."id" <> pr.first_id AND pr."kind" = pr.first_kind
                    AND pr."run_id" IS DISTINCT FROM pr.first_run_id
                   THEN pr.first_id END
       FROM brief_phase_roots pr WHERE pr."id" = c.root_id),
      c.root_id) AS root_id
  FROM brief_chain c),
ranked AS (
  SELECT f."id", f.root_id,
    row_number() OVER (
      PARTITION BY f.root_id
      ORDER BY (SELECT cr."created_at" FROM "projects_briefs" cr WHERE cr."id" = f.chain_root_id),
        f.chain_root_id, f.depth, b."created_at", b."id") AS revision
  FROM final_root f JOIN "projects_briefs" b ON b."id" = f."id")
SELECT "id", root_id, revision FROM ranked WHERE "id" <> root_id;

-- Revision 1 of every Brief that stays, then one revision per folded successor.
DROP TABLE IF EXISTS pg_temp.brief_revision_seed;
CREATE TEMP TABLE brief_revision_seed AS
SELECT pg_temp.uuidv7_hex() AS hex, b."tenant_id", b."id" AS brief_id, COALESCE(f.root_id, b."id") AS root_id,
  COALESCE(f.revision, 1) AS revision, b."title", b."objective", b."body_markdown", b."scope_paths",
  b."forbidden_paths", b."snapshot", b."author_execution_id", b."author_user_id", b."created_at",
  b."key", b."lineage_kind", b."continuation_reason", b."status", b."phase_id", b."run_id", b."step_id",
  b."issued_at", b."closed_at", b."updated_at"
FROM "projects_briefs" b LEFT JOIN brief_fold f ON f."id" = b."id";

INSERT INTO "projects_brief_revisions"
  ("id", "tenant_id", "brief_id", "revision", "title", "objective", "body_markdown", "scope_paths",
   "forbidden_paths", "snapshot", "note", "author_execution_id", "author_user_id", "created_at")
SELECT 'impbrfr_' || hex, "tenant_id", root_id, revision, "title", "objective", "body_markdown", "scope_paths",
  "forbidden_paths", "snapshot",
  CASE WHEN revision = 1 THEN NULL ELSE 'Folded in from Brief ' || "key" END,
  "author_execution_id", "author_user_id", "created_at"
FROM brief_revision_seed;

-- Keep continuation notes for every folded Brief.
INSERT INTO "projects_phase_notes"
  ("id", "tenant_id", "phase_id", "brief_id", "kind", "body_markdown", "author_execution_id", "author_user_id", "created_at")
SELECT 'pnote_' || pg_temp.uuidv7_hex(), "tenant_id", "phase_id", root_id, 'continuation',
  'Brief ' || "key" || ' followed this Brief as a ' || COALESCE("lineage_kind", 'retry or follow-up') || '.'
    || COALESCE(' ' || NULLIF(btrim("continuation_reason"), ''), ''),
  "author_execution_id", "author_user_id", "created_at"
FROM brief_revision_seed WHERE revision > 1;

-- Keep continuation notes for non-folded successor Briefs (phase-less, cross-phase or cross-Run) before dropping lineage columns.
INSERT INTO "projects_phase_notes"
  ("id", "tenant_id", "phase_id", "brief_id", "kind", "body_markdown", "author_execution_id", "author_user_id", "created_at")
SELECT 'pnote_' || pg_temp.uuidv7_hex(), b."tenant_id", b."phase_id", b."id", 'continuation',
  'Followed Brief ' || COALESCE(pred."key", b."predecessor_brief_id", 'predecessor')
    || ' as a ' || COALESCE(b."lineage_kind", 'follow-up') || '.'
    || COALESCE(' ' || NULLIF(btrim(b."continuation_reason"), ''), ''),
  b."author_execution_id", b."author_user_id", b."created_at"
FROM "projects_briefs" b
LEFT JOIN "projects_briefs" pred ON pred."id" = b."predecessor_brief_id" AND pred."tenant_id" = b."tenant_id"
WHERE b."id" NOT IN (SELECT "id" FROM brief_fold)
  AND (
    b."predecessor_brief_id" IS NOT NULL
    OR b."lineage_kind" IS NOT NULL
    OR NULLIF(btrim(b."continuation_reason"), '') IS NOT NULL
  );

-- Each Execution records the revision it received.
UPDATE "projects_executions" e SET "brief_revision_id" = r."id"
FROM brief_revision_seed s
JOIN "projects_brief_revisions" r ON r."brief_id" = s.root_id AND r."revision" = s.revision
WHERE e."brief_id" = s.brief_id;

-- The surviving Brief carries the latest content, earliest issued_at, newest non-superseded status,
-- a close date iff finished (completed), revision number and updated_at.
UPDATE "projects_briefs" b SET
  "title" = l."title", "objective" = l."objective", "body_markdown" = l."body_markdown",
  "scope_paths" = l."scope_paths", "forbidden_paths" = l."forbidden_paths", "snapshot" = l."snapshot",
  "issued_at" = l_agg.earliest_issued_at,
  "status" = CASE
    WHEN l_status.effective_status IN ('canceled', 'cancelled') THEN 'failed'
    ELSE l_status.effective_status
  END,
  "current_revision" = l.revision,
  "closed_at" = CASE
    WHEN (CASE WHEN l_status.effective_status IN ('canceled', 'cancelled') THEN 'failed' ELSE l_status.effective_status END) = 'completed'
    THEN COALESCE(
      CASE WHEN l_status.has_non_superseded THEN l_status.closing_closed_at ELSE l_agg.latest_closed_at END,
      GREATEST(b."updated_at", l_meta."updated_at")
    )
    ELSE NULL
  END,
  "updated_at" = GREATEST(b."updated_at", l_meta."updated_at")
FROM (
  SELECT DISTINCT ON (root_id) root_id, revision, "title", "objective", "body_markdown", "scope_paths",
    "forbidden_paths", "snapshot", "status", brief_id
  FROM brief_revision_seed ORDER BY root_id, revision DESC) l
JOIN LATERAL (
  SELECT MAX(s2."updated_at") AS "updated_at"
  FROM brief_revision_seed s2
  WHERE s2.root_id = l.root_id
) l_meta ON true
JOIN LATERAL (
  SELECT
    MIN(s2."issued_at") AS earliest_issued_at,
    MAX(s2."closed_at") AS latest_closed_at
  FROM brief_revision_seed s2
  WHERE s2.root_id = l.root_id
) l_agg ON true
JOIN LATERAL (
  SELECT
    COALESCE(
      (SELECT s2."status" FROM brief_revision_seed s2
       WHERE s2.root_id = l.root_id AND s2."status" <> 'superseded'
       ORDER BY s2.revision DESC LIMIT 1),
      'completed'
    ) AS effective_status,
    EXISTS (
      SELECT 1 FROM brief_revision_seed s2
      WHERE s2.root_id = l.root_id AND s2."status" <> 'superseded'
    ) AS has_non_superseded,
    (SELECT s2."closed_at" FROM brief_revision_seed s2
     WHERE s2.root_id = l.root_id AND s2."status" <> 'superseded'
     ORDER BY s2.revision DESC LIMIT 1) AS closing_closed_at
) l_status ON true
WHERE b."id" = l.root_id AND l.revision > 1;

-- Work that pointed at a folded Brief now points at the Brief that kept its history.
UPDATE "projects_verifications" v SET "brief_id" = f.root_id FROM brief_fold f WHERE v."brief_id" = f."id";
UPDATE "projects_verifications" v SET "subject_id" = f.root_id FROM brief_fold f WHERE v."subject_type" = 'brief' AND v."subject_id" = f."id";
UPDATE "projects_executions" x SET "brief_id" = f.root_id FROM brief_fold f WHERE x."brief_id" = f."id";
UPDATE "projects_delivery_events" x SET "brief_id" = f.root_id FROM brief_fold f WHERE x."brief_id" = f."id";
UPDATE "projects_delivery_events" x SET "subject_id" = f.root_id FROM brief_fold f WHERE x."subject_type" = 'brief' AND x."subject_id" = f."id";
UPDATE "projects_execution_launch_provenance" x SET "brief_id" = f.root_id FROM brief_fold f WHERE x."brief_id" = f."id";
UPDATE "projects_review_findings" x SET "brief_id" = f.root_id FROM brief_fold f WHERE x."brief_id" = f."id";
UPDATE "projects_run_dispatch_items" x SET "brief_id" = f.root_id FROM brief_fold f WHERE x."brief_id" = f."id";
UPDATE "projects_briefs" c SET "parent_brief_id" = CASE WHEN c."id" = f.root_id THEN NULL ELSE f.root_id END
FROM brief_fold f WHERE c."parent_brief_id" = f."id";

-- Polymorphic references to folded Briefs: deduplicate against unique keys before repointing.
DELETE FROM "projects_decision_references" r USING brief_fold f
WHERE r."target_type" = 'brief' AND r."target_id" = f."id"
  AND (
    EXISTS (
      SELECT 1 FROM "projects_decision_references" e
      WHERE e."decision_id" = r."decision_id" AND e."target_type" = 'brief'
        AND e."target_id" = f.root_id AND e."target_block_id" = r."target_block_id"
        AND e."relation" = r."relation"
    )
    OR r."id" <> (
      SELECT min(r2."id") FROM "projects_decision_references" r2
      JOIN brief_fold f2 ON r2."target_type" = 'brief' AND r2."target_id" = f2."id"
      WHERE f2.root_id = f.root_id AND r2."decision_id" = r."decision_id"
        AND r2."target_block_id" = r."target_block_id" AND r2."relation" = r."relation"
    )
  );
UPDATE "projects_decision_references" r SET "target_id" = f.root_id
FROM brief_fold f WHERE r."target_type" = 'brief' AND r."target_id" = f."id";

DELETE FROM "projects_software_entity_links" l USING brief_fold f
WHERE l."subject_type" = 'brief' AND l."subject_id" = f."id"
  AND (
    EXISTS (
      SELECT 1 FROM "projects_software_entity_links" e
      WHERE e."entity_id" = l."entity_id" AND e."subject_type" = 'brief'
        AND e."subject_id" = f.root_id AND e."relation" = l."relation"
    )
    OR l."id" <> (
      SELECT min(l2."id") FROM "projects_software_entity_links" l2
      JOIN brief_fold f2 ON l2."subject_type" = 'brief' AND l2."subject_id" = f2."id"
      WHERE f2.root_id = f.root_id AND l2."entity_id" = l."entity_id"
        AND l2."relation" = l."relation"
    )
  );
UPDATE "projects_software_entity_links" l SET "subject_id" = f.root_id
FROM brief_fold f WHERE l."subject_type" = 'brief' AND l."subject_id" = f."id";

DELETE FROM "projects_plan_associations" a USING brief_fold f
WHERE a."target_type" = 'brief' AND a."target_id" = f."id"
  AND (
    EXISTS (
      SELECT 1 FROM "projects_plan_associations" e
      WHERE e."plan_id" = a."plan_id" AND e."target_type" = 'brief'
        AND e."target_id" = f.root_id AND e."relation" = a."relation"
    )
    OR a."id" <> (
      SELECT min(a2."id") FROM "projects_plan_associations" a2
      JOIN brief_fold f2 ON a2."target_type" = 'brief' AND a2."target_id" = f2."id"
      WHERE f2.root_id = f.root_id AND a2."plan_id" = a."plan_id"
        AND a2."relation" = a."relation"
    )
  );
UPDATE "projects_plan_associations" a SET "target_id" = f.root_id
FROM brief_fold f WHERE a."target_type" = 'brief' AND a."target_id" = f."id";

DELETE FROM "projects_docs_page_links" p USING brief_fold f
WHERE p."target_type" = 'brief' AND p."target_id" = f."id"
  AND (
    EXISTS (
      SELECT 1 FROM "projects_docs_page_links" e
      WHERE e."page_id" = p."page_id" AND e."target_type" = 'brief'
        AND e."target_id" = f.root_id AND e."relation" = p."relation"
    )
    OR p."id" <> (
      SELECT min(p2."id") FROM "projects_docs_page_links" p2
      JOIN brief_fold f2 ON p2."target_type" = 'brief' AND p2."target_id" = f2."id"
      WHERE f2.root_id = f.root_id AND p2."page_id" = p."page_id"
        AND p2."relation" = p."relation"
    )
  );
UPDATE "projects_docs_page_links" p SET "target_id" = f.root_id
FROM brief_fold f WHERE p."target_type" = 'brief' AND p."target_id" = f."id";

-- Dependencies between Briefs: map both ends, drop the ones that became self-loops or duplicates.
DROP TABLE IF EXISTS pg_temp.dependency_map;
CREATE TEMP TABLE dependency_map AS
SELECT d."id", d."run_id", d."from_type", d."to_type",
  CASE WHEN d."from_type" = 'brief' THEN COALESCE(ff.root_id, d."from_id") ELSE d."from_id" END AS from_id,
  CASE WHEN d."to_type" = 'brief' THEN COALESCE(ft.root_id, d."to_id") ELSE d."to_id" END AS to_id
FROM "projects_run_dependencies" d
LEFT JOIN brief_fold ff ON d."from_type" = 'brief' AND ff."id" = d."from_id"
LEFT JOIN brief_fold ft ON d."to_type" = 'brief' AND ft."id" = d."to_id";
DELETE FROM "projects_run_dependencies" d USING dependency_map m
WHERE m."id" = d."id" AND (
  (m."from_type" = m."to_type" AND m.from_id = m.to_id)
  OR m."id" <> (SELECT min(m2."id") FROM dependency_map m2
      WHERE m2."run_id" = m."run_id" AND m2."from_type" = m."from_type" AND m2.from_id = m.from_id
        AND m2."to_type" = m."to_type" AND m2.to_id = m.to_id));
UPDATE "projects_run_dependencies" d SET "from_id" = m.from_id, "to_id" = m.to_id
FROM dependency_map m WHERE m."id" = d."id";

DELETE FROM "projects_briefs" WHERE "id" IN (SELECT "id" FROM brief_fold);

-- Advance run_id and step_id on cross-Run folded Briefs to the latest folded Run's
-- revision now that the folded rows have been deleted (avoids (run_id, key) conflicts).
-- A surviving Brief keeps its own key unless another Brief (an existing one, or another
-- survivor advancing into the same Run in this statement) would hold it there too (R3-N2).
WITH latest AS (
  SELECT DISTINCT ON (root_id) root_id, revision, "run_id", "step_id", "key"
  FROM brief_revision_seed
  ORDER BY root_id, ("run_id" IS NULL), revision DESC
), advance AS (
  SELECT b."id", b."key" AS current_key, b."run_id" AS current_run_id,
    l."run_id" AS next_run_id, l."step_id" AS next_step_id, l."key" AS latest_key
  FROM "projects_briefs" b
  JOIN latest l ON b."id" = l.root_id
  WHERE EXISTS (SELECT 1 FROM brief_fold f WHERE f.root_id = b."id")
    AND (b."run_id" IS DISTINCT FROM l."run_id" OR b."step_id" IS DISTINCT FROM l."step_id")
)
UPDATE "projects_briefs" b SET
  "run_id" = a.next_run_id,
  "step_id" = a.next_step_id,
  "key" = CASE
    WHEN a.next_run_id IS NOT NULL
      AND a.next_run_id IS DISTINCT FROM a.current_run_id
      AND (
        EXISTS (
          SELECT 1 FROM "projects_briefs" o
          WHERE o."run_id" = a.next_run_id AND o."key" = a.current_key AND o."id" <> a."id"
        )
        OR EXISTS (
          SELECT 1 FROM advance a2
          WHERE a2.next_run_id = a.next_run_id
            AND a2."id" <> a."id"
            AND (a2.current_key = a.current_key OR a2.latest_key = a.current_key)
        )
      )
    THEN a.latest_key
    ELSE a.current_key
  END
FROM advance a
WHERE b."id" = a."id";

DROP TABLE IF EXISTS pg_temp.dependency_map, pg_temp.brief_revision_seed, pg_temp.brief_fold,
  pg_temp.brief_phase_roots, pg_temp.brief_chain;

-- A phase keeps one top-level Brief; any other parentless Brief of the phase (another kind, or the same Run) becomes a child of the earliest.
UPDATE "projects_briefs" b SET "parent_brief_id" = top.first_id
FROM (
  SELECT "id", first_value("id") OVER (PARTITION BY "phase_id" ORDER BY "created_at", "id") AS first_id,
    row_number() OVER (PARTITION BY "phase_id" ORDER BY "created_at", "id") AS rn
  FROM "projects_briefs" WHERE "phase_id" IS NOT NULL AND "parent_brief_id" IS NULL) top
WHERE b."id" = top."id" AND top.rn > 1;

-- The superseded and canceled statuses are gone: superseded counts as completed, canceled/cancelled as failed.
-- A finished Brief (completed) always carries a close date; an open Brief (including failed, open for retries) never does.
UPDATE "projects_briefs"
  SET "status" = 'completed', "closed_at" = COALESCE("closed_at", "updated_at")
  WHERE "status" = 'superseded';
UPDATE "projects_briefs"
  SET "status" = 'failed', "closed_at" = NULL
  WHERE "status" IN ('canceled', 'cancelled');
UPDATE "projects_briefs"
  SET "closed_at" = "updated_at"
  WHERE "status" = 'completed' AND "closed_at" IS NULL;
UPDATE "projects_briefs"
  SET "closed_at" = NULL
  WHERE "status" <> 'completed' AND "closed_at" IS NOT NULL;

-- Tenants of existing phase notes and members are set; old columns go.
ALTER TABLE "projects_project_members" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "projects_decisions" ALTER COLUMN "body_markdown" SET NOT NULL,
  DROP COLUMN IF EXISTS "context_markdown", DROP COLUMN IF EXISTS "decision_markdown", DROP COLUMN IF EXISTS "rationale_markdown", DROP COLUMN IF EXISTS "verification_markdown";
ALTER TABLE "projects_decision_revisions" ALTER COLUMN "body_markdown" SET NOT NULL,
  DROP COLUMN IF EXISTS "context_markdown", DROP COLUMN IF EXISTS "decision_markdown", DROP COLUMN IF EXISTS "rationale_markdown", DROP COLUMN IF EXISTS "verification_markdown";
ALTER TABLE "projects_briefs" DROP CONSTRAINT IF EXISTS "projects_briefs_predecessor_brief_id_fkey";
DROP INDEX IF EXISTS "projects_briefs_tenant_id_predecessor_brief_id_idx";
ALTER TABLE "projects_briefs" DROP COLUMN IF EXISTS "predecessor_brief_id", DROP COLUMN IF EXISTS "lineage_kind", DROP COLUMN IF EXISTS "continuation_reason";
ALTER TABLE "projects_project_members" DROP CONSTRAINT IF EXISTS "projects_project_members_project_id_fkey";
ALTER TABLE "projects_project_members" DROP CONSTRAINT IF EXISTS "projects_project_members_role_check";

-- Indexes
-- CreateIndex
CREATE INDEX "projects_software_statements_tenant_id_project_id_intent_idx" ON "projects_software_statements"("tenant_id", "project_id", "intent");
-- CreateIndex
CREATE INDEX "projects_software_statements_tenant_id_project_id_observed_idx" ON "projects_software_statements"("tenant_id", "project_id", "observed");
-- CreateIndex
CREATE INDEX "projects_software_statements_tenant_id_decision_id_idx" ON "projects_software_statements"("tenant_id", "decision_id");
-- CreateIndex
CREATE INDEX "projects_software_statements_tenant_id_issue_id_idx" ON "projects_software_statements"("tenant_id", "issue_id");
-- CreateIndex
CREATE UNIQUE INDEX "projects_software_statements_tenant_id_id_key" ON "projects_software_statements"("tenant_id", "id");
-- CreateIndex
CREATE UNIQUE INDEX "projects_software_statements_tenant_id_entity_id_key_key" ON "projects_software_statements"("tenant_id", "entity_id", "key");
-- CreateIndex
CREATE INDEX "projects_software_statement_revisions_tenant_id_statement_i_idx" ON "projects_software_statement_revisions"("tenant_id", "statement_id");
-- CreateIndex
CREATE UNIQUE INDEX "projects_software_statement_revisions_tenant_id_id_key" ON "projects_software_statement_revisions"("tenant_id", "id");
-- CreateIndex
CREATE UNIQUE INDEX "projects_software_statement_revisions_statement_id_revision_key" ON "projects_software_statement_revisions"("statement_id", "revision");
-- CreateIndex
CREATE INDEX "projects_software_examples_tenant_id_project_id_entity_id_idx" ON "projects_software_examples"("tenant_id", "project_id", "entity_id");
-- CreateIndex
CREATE INDEX "projects_software_examples_tenant_id_statement_id_idx" ON "projects_software_examples"("tenant_id", "statement_id");
-- CreateIndex
CREATE UNIQUE INDEX "projects_software_examples_tenant_id_id_key" ON "projects_software_examples"("tenant_id", "id");
-- CreateIndex
CREATE INDEX "projects_software_settings_tenant_id_project_id_idx" ON "projects_software_settings"("tenant_id", "project_id");
-- CreateIndex
CREATE UNIQUE INDEX "projects_software_settings_tenant_id_id_key" ON "projects_software_settings"("tenant_id", "id");
-- CreateIndex
CREATE UNIQUE INDEX "projects_software_settings_tenant_id_entity_id_key" ON "projects_software_settings"("tenant_id", "entity_id");
-- CreateIndex
CREATE INDEX "projects_lifecycle_states_tenant_id_project_id_idx" ON "projects_lifecycle_states"("tenant_id", "project_id");
-- CreateIndex
CREATE UNIQUE INDEX "projects_lifecycle_states_tenant_id_id_key" ON "projects_lifecycle_states"("tenant_id", "id");
-- CreateIndex
CREATE UNIQUE INDEX "projects_lifecycle_states_tenant_id_entity_id_key_key" ON "projects_lifecycle_states"("tenant_id", "entity_id", "key");
-- CreateIndex
CREATE INDEX "projects_lifecycle_transitions_tenant_id_project_id_idx" ON "projects_lifecycle_transitions"("tenant_id", "project_id");
-- CreateIndex
CREATE INDEX "projects_lifecycle_transitions_tenant_id_to_state_id_idx" ON "projects_lifecycle_transitions"("tenant_id", "to_state_id");
-- CreateIndex
CREATE UNIQUE INDEX "projects_lifecycle_transitions_tenant_id_id_key" ON "projects_lifecycle_transitions"("tenant_id", "id");
-- CreateIndex
CREATE UNIQUE INDEX "projects_lifecycle_transitions_tenant_id_entity_id_from_sta_key" ON "projects_lifecycle_transitions"("tenant_id", "entity_id", "from_state_id", "to_state_id", "trigger");
-- CreateIndex
CREATE INDEX "projects_behaviour_changes_tenant_id_project_id_created_at_idx" ON "projects_behaviour_changes"("tenant_id", "project_id", "created_at");
-- CreateIndex
CREATE INDEX "projects_behaviour_changes_tenant_id_entity_id_idx" ON "projects_behaviour_changes"("tenant_id", "entity_id");
-- CreateIndex
CREATE INDEX "projects_behaviour_changes_tenant_id_statement_id_idx" ON "projects_behaviour_changes"("tenant_id", "statement_id");
-- CreateIndex
CREATE INDEX "projects_behaviour_changes_tenant_id_issue_id_idx" ON "projects_behaviour_changes"("tenant_id", "issue_id");
-- CreateIndex
CREATE UNIQUE INDEX "projects_behaviour_changes_tenant_id_id_key" ON "projects_behaviour_changes"("tenant_id", "id");
-- CreateIndex
CREATE INDEX "projects_glossary_terms_tenant_id_project_id_idx" ON "projects_glossary_terms"("tenant_id", "project_id");
-- CreateIndex
CREATE INDEX "projects_glossary_terms_tenant_id_knowledge_source_id_idx" ON "projects_glossary_terms"("tenant_id", "knowledge_source_id");
-- CreateIndex
CREATE UNIQUE INDEX "projects_glossary_terms_tenant_id_id_key" ON "projects_glossary_terms"("tenant_id", "id");
-- CreateIndex
CREATE UNIQUE INDEX "projects_glossary_terms_tenant_id_project_id_context_term_key" ON "projects_glossary_terms"("tenant_id", "project_id", "context", "term");
-- CreateIndex
CREATE INDEX "projects_glossary_term_revisions_tenant_id_term_id_idx" ON "projects_glossary_term_revisions"("tenant_id", "term_id");
-- CreateIndex
CREATE UNIQUE INDEX "projects_glossary_term_revisions_term_id_revision_key" ON "projects_glossary_term_revisions"("term_id", "revision");
-- CreateIndex
CREATE INDEX "projects_knowledge_sources_tenant_id_record_type_record_id_idx" ON "projects_knowledge_sources"("tenant_id", "record_type", "record_id");
-- CreateIndex
CREATE UNIQUE INDEX "projects_knowledge_sources_tenant_id_id_key" ON "projects_knowledge_sources"("tenant_id", "id");
-- CreateIndex
CREATE UNIQUE INDEX "projects_knowledge_sources_tenant_id_repository_id_path_key" ON "projects_knowledge_sources"("tenant_id", "repository_id", "path");
-- CreateIndex
CREATE INDEX "projects_walkthroughs_tenant_id_project_id_entity_id_idx" ON "projects_walkthroughs"("tenant_id", "project_id", "entity_id");
-- CreateIndex
CREATE UNIQUE INDEX "projects_walkthroughs_tenant_id_id_key" ON "projects_walkthroughs"("tenant_id", "id");
-- CreateIndex
CREATE INDEX "projects_walkthrough_steps_tenant_id_walkthrough_id_idx" ON "projects_walkthrough_steps"("tenant_id", "walkthrough_id");
-- CreateIndex
CREATE UNIQUE INDEX "projects_walkthrough_steps_walkthrough_id_position_key" ON "projects_walkthrough_steps"("walkthrough_id", "position");
-- CreateIndex
CREATE INDEX "projects_docs_page_reads_tenant_id_page_id_day_idx" ON "projects_docs_page_reads"("tenant_id", "page_id", "day");
-- CreateIndex
CREATE INDEX "projects_docs_page_reads_tenant_id_day_idx" ON "projects_docs_page_reads"("tenant_id", "day");
-- CreateIndex
CREATE UNIQUE INDEX "projects_docs_page_reads_page_id_user_id_day_key" ON "projects_docs_page_reads"("page_id", "user_id", "day");
-- CreateIndex
CREATE INDEX "projects_brief_revisions_tenant_id_brief_id_idx" ON "projects_brief_revisions"("tenant_id", "brief_id");
-- CreateIndex
CREATE UNIQUE INDEX "projects_brief_revisions_tenant_id_id_key" ON "projects_brief_revisions"("tenant_id", "id");
-- CreateIndex
CREATE UNIQUE INDEX "projects_brief_revisions_brief_id_revision_key" ON "projects_brief_revisions"("brief_id", "revision");
-- CreateIndex
CREATE INDEX "projects_executions_tenant_id_brief_revision_id_idx" ON "projects_executions"("tenant_id", "brief_revision_id");
-- CreateIndex
CREATE INDEX "projects_phase_notes_tenant_id_brief_id_created_at_idx" ON "projects_phase_notes"("tenant_id", "brief_id", "created_at");
-- CreateIndex
CREATE INDEX "projects_project_members_tenant_id_project_id_idx" ON "projects_project_members"("tenant_id", "project_id");
-- CreateIndex
CREATE UNIQUE INDEX "projects_software_entities_tenant_id_project_id_slug_key" ON "projects_software_entities"("tenant_id", "project_id", "slug");
CREATE INDEX "projects_lifecycle_transitions_tenant_id_from_state_id_idx" ON "projects_lifecycle_transitions"("tenant_id", "from_state_id");
CREATE INDEX "projects_software_examples_tenant_id_entity_id_idx" ON "projects_software_examples"("tenant_id", "entity_id");
CREATE INDEX "projects_walkthroughs_tenant_id_entity_id_idx" ON "projects_walkthroughs"("tenant_id", "entity_id");

-- Foreign keys
-- SET NULL (<col>) clears only the nullable link column; plain SET NULL would also null tenant_id.
-- AddForeignKey
ALTER TABLE "projects_executions" ADD CONSTRAINT "projects_executions_tenant_id_brief_revision_id_fkey" FOREIGN KEY ("tenant_id", "brief_revision_id") REFERENCES "projects_brief_revisions"("tenant_id", "id") ON DELETE SET NULL ("brief_revision_id") ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_statements" ADD CONSTRAINT "projects_software_statements_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_statements" ADD CONSTRAINT "projects_software_statements_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_statements" ADD CONSTRAINT "projects_software_statements_tenant_id_entity_id_fkey" FOREIGN KEY ("tenant_id", "entity_id") REFERENCES "projects_software_entities"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_statements" ADD CONSTRAINT "projects_software_statements_tenant_id_decision_id_fkey" FOREIGN KEY ("tenant_id", "decision_id") REFERENCES "projects_decisions"("tenant_id", "id") ON DELETE SET NULL ("decision_id") ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_statements" ADD CONSTRAINT "projects_software_statements_tenant_id_issue_id_fkey" FOREIGN KEY ("tenant_id", "issue_id") REFERENCES "projects_issues"("tenant_id", "id") ON DELETE SET NULL ("issue_id") ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_statement_revisions" ADD CONSTRAINT "projects_software_statement_revisions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_statement_revisions" ADD CONSTRAINT "projects_software_statement_revisions_tenant_id_statement__fkey" FOREIGN KEY ("tenant_id", "statement_id") REFERENCES "projects_software_statements"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_examples" ADD CONSTRAINT "projects_software_examples_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_examples" ADD CONSTRAINT "projects_software_examples_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_examples" ADD CONSTRAINT "projects_software_examples_tenant_id_entity_id_fkey" FOREIGN KEY ("tenant_id", "entity_id") REFERENCES "projects_software_entities"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_examples" ADD CONSTRAINT "projects_software_examples_tenant_id_statement_id_fkey" FOREIGN KEY ("tenant_id", "statement_id") REFERENCES "projects_software_statements"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_settings" ADD CONSTRAINT "projects_software_settings_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_settings" ADD CONSTRAINT "projects_software_settings_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_software_settings" ADD CONSTRAINT "projects_software_settings_tenant_id_entity_id_fkey" FOREIGN KEY ("tenant_id", "entity_id") REFERENCES "projects_software_entities"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_lifecycle_states" ADD CONSTRAINT "projects_lifecycle_states_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_lifecycle_states" ADD CONSTRAINT "projects_lifecycle_states_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_lifecycle_states" ADD CONSTRAINT "projects_lifecycle_states_tenant_id_entity_id_fkey" FOREIGN KEY ("tenant_id", "entity_id") REFERENCES "projects_software_entities"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_lifecycle_transitions" ADD CONSTRAINT "projects_lifecycle_transitions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_lifecycle_transitions" ADD CONSTRAINT "projects_lifecycle_transitions_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_lifecycle_transitions" ADD CONSTRAINT "projects_lifecycle_transitions_tenant_id_entity_id_fkey" FOREIGN KEY ("tenant_id", "entity_id") REFERENCES "projects_software_entities"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_lifecycle_transitions" ADD CONSTRAINT "projects_lifecycle_transitions_tenant_id_from_state_id_fkey" FOREIGN KEY ("tenant_id", "from_state_id") REFERENCES "projects_lifecycle_states"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_lifecycle_transitions" ADD CONSTRAINT "projects_lifecycle_transitions_tenant_id_to_state_id_fkey" FOREIGN KEY ("tenant_id", "to_state_id") REFERENCES "projects_lifecycle_states"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_behaviour_changes" ADD CONSTRAINT "projects_behaviour_changes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_behaviour_changes" ADD CONSTRAINT "projects_behaviour_changes_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_behaviour_changes" ADD CONSTRAINT "projects_behaviour_changes_tenant_id_entity_id_fkey" FOREIGN KEY ("tenant_id", "entity_id") REFERENCES "projects_software_entities"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_behaviour_changes" ADD CONSTRAINT "projects_behaviour_changes_tenant_id_statement_id_fkey" FOREIGN KEY ("tenant_id", "statement_id") REFERENCES "projects_software_statements"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_behaviour_changes" ADD CONSTRAINT "projects_behaviour_changes_tenant_id_issue_id_fkey" FOREIGN KEY ("tenant_id", "issue_id") REFERENCES "projects_issues"("tenant_id", "id") ON DELETE SET NULL ("issue_id") ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_glossary_terms" ADD CONSTRAINT "projects_glossary_terms_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_glossary_terms" ADD CONSTRAINT "projects_glossary_terms_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_glossary_terms" ADD CONSTRAINT "projects_glossary_terms_tenant_id_knowledge_source_id_fkey" FOREIGN KEY ("tenant_id", "knowledge_source_id") REFERENCES "projects_knowledge_sources"("tenant_id", "id") ON DELETE SET NULL ("knowledge_source_id") ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_glossary_term_revisions" ADD CONSTRAINT "projects_glossary_term_revisions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_glossary_term_revisions" ADD CONSTRAINT "projects_glossary_term_revisions_tenant_id_term_id_fkey" FOREIGN KEY ("tenant_id", "term_id") REFERENCES "projects_glossary_terms"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_knowledge_sources" ADD CONSTRAINT "projects_knowledge_sources_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_knowledge_sources" ADD CONSTRAINT "projects_knowledge_sources_tenant_id_repository_id_fkey" FOREIGN KEY ("tenant_id", "repository_id") REFERENCES "projects_repositories"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_walkthroughs" ADD CONSTRAINT "projects_walkthroughs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_walkthroughs" ADD CONSTRAINT "projects_walkthroughs_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_walkthroughs" ADD CONSTRAINT "projects_walkthroughs_tenant_id_entity_id_fkey" FOREIGN KEY ("tenant_id", "entity_id") REFERENCES "projects_software_entities"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_walkthrough_steps" ADD CONSTRAINT "projects_walkthrough_steps_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_walkthrough_steps" ADD CONSTRAINT "projects_walkthrough_steps_tenant_id_walkthrough_id_fkey" FOREIGN KEY ("tenant_id", "walkthrough_id") REFERENCES "projects_walkthroughs"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_page_reads" ADD CONSTRAINT "projects_docs_page_reads_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_page_reads" ADD CONSTRAINT "projects_docs_page_reads_tenant_id_page_id_fkey" FOREIGN KEY ("tenant_id", "page_id") REFERENCES "projects_docs_pages"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_brief_revisions" ADD CONSTRAINT "projects_brief_revisions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_brief_revisions" ADD CONSTRAINT "projects_brief_revisions_tenant_id_brief_id_fkey" FOREIGN KEY ("tenant_id", "brief_id") REFERENCES "projects_briefs"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_phase_notes" ADD CONSTRAINT "projects_phase_notes_tenant_id_brief_id_fkey" FOREIGN KEY ("tenant_id", "brief_id") REFERENCES "projects_briefs"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_project_members" ADD CONSTRAINT "projects_project_members_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Rules the database holds
ALTER TABLE "projects_project_members" ADD CONSTRAINT "projects_project_members_role_check"
  CHECK ("role" IN ('lead', 'editor', 'member', 'viewer'));
ALTER TABLE "projects_projects" ADD CONSTRAINT "projects_projects_visibility_check"
  CHECK ("visibility" IN ('organization', 'private'));
ALTER TABLE "projects_software_entity_relations" ADD CONSTRAINT "projects_software_entity_relations_confidence_check"
  CHECK ("confidence" IN ('confirmed', 'inferred'));
ALTER TABLE "projects_decisions" ADD CONSTRAINT "projects_decisions_category_check"
  CHECK ("category" IS NULL OR "category" IN ('architecture', 'domain', 'product', 'operations', 'implementation'));
ALTER TABLE "projects_briefs" ADD CONSTRAINT "projects_briefs_status_check"
  CHECK ("status" IN ('draft', 'ready', 'dispatched', 'running', 'completed', 'failed'));
ALTER TABLE "projects_briefs" ADD CONSTRAINT "projects_briefs_run_or_phase_check"
  CHECK ("run_id" IS NOT NULL OR "phase_id" IS NOT NULL);
ALTER TABLE "projects_briefs" ADD CONSTRAINT "projects_briefs_current_revision_check" CHECK ("current_revision" >= 1);
ALTER TABLE "projects_brief_revisions" ADD CONSTRAINT "projects_brief_revisions_revision_check" CHECK ("revision" >= 1);
CREATE UNIQUE INDEX "projects_briefs_phase_root_key" ON "projects_briefs"("phase_id")
  WHERE "phase_id" IS NOT NULL AND "parent_brief_id" IS NULL;
CREATE UNIQUE INDEX "projects_briefs_phase_key_key" ON "projects_briefs"("phase_id", "key")
  WHERE "run_id" IS NULL AND "phase_id" IS NOT NULL;
ALTER TABLE "projects_phase_notes" ADD CONSTRAINT "projects_phase_notes_target_check"
  CHECK ("phase_id" IS NOT NULL OR "brief_id" IS NOT NULL);
ALTER TABLE "projects_phase_notes" ADD CONSTRAINT "projects_phase_notes_kind_check"
  CHECK ("kind" IN ('checkpoint', 'progress', 'blocker', 'review', 'clarification', 'scope-change', 'continuation'));

ALTER TABLE "projects_software_statements" ADD CONSTRAINT "projects_software_statements_kind_check"
  CHECK ("kind" IN ('rule', 'invariant', 'default', 'permission', 'failure', 'limitation', 'risk', 'criterion', 'unknown'));
ALTER TABLE "projects_software_statements" ADD CONSTRAINT "projects_software_statements_scope_check"
  CHECK ("scope" IN ('platform', 'organization', 'user', 'customer', 'record'));
ALTER TABLE "projects_software_statements" ADD CONSTRAINT "projects_software_statements_intent_check"
  CHECK ("intent" IN ('undecided', 'proposed', 'agreed', 'rejected', 'retired'));
ALTER TABLE "projects_software_statements" ADD CONSTRAINT "projects_software_statements_observed_check"
  CHECK ("observed" IN ('unknown', 'matches', 'differs', 'absent'));
ALTER TABLE "projects_software_statements" ADD CONSTRAINT "projects_software_statements_risk_check"
  CHECK ("risk" IN ('low', 'medium', 'high', 'critical'));
ALTER TABLE "projects_software_statements" ADD CONSTRAINT "projects_software_statements_agreed_by_person_check"
  CHECK ("intent" NOT IN ('agreed', 'rejected') OR "answered_by_user_id" IS NOT NULL);
ALTER TABLE "projects_software_statements" ADD CONSTRAINT "projects_software_statements_differs_issue_check"
  CHECK ("observed" <> 'differs' OR "issue_id" IS NOT NULL);

-- Clearing a deleted Issue on a statement whose observed='differs' would otherwise violate
-- projects_software_statements_differs_issue_check during Issue or Tenant/Project deletion.
CREATE OR REPLACE FUNCTION projects_clear_differs_statements_on_issue_delete()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "projects_software_statements"
  SET "observed" = 'unknown', "issue_id" = NULL
  WHERE "tenant_id" = OLD."tenant_id"
    AND "issue_id" = OLD."id"
    AND "observed" = 'differs';
  RETURN OLD;
END;
$$;
DROP TRIGGER IF EXISTS "projects_issues_clear_differs_statements_trigger" ON "projects_issues";
CREATE TRIGGER "projects_issues_clear_differs_statements_trigger"
  BEFORE DELETE ON "projects_issues"
  FOR EACH ROW EXECUTE FUNCTION projects_clear_differs_statements_on_issue_delete();
ALTER TABLE "projects_software_statements" ADD CONSTRAINT "projects_software_statements_question_answer_check"
  CHECK ("question" IS NULL OR ("recommended_answer" IS NOT NULL AND btrim("recommended_answer") <> ''));
ALTER TABLE "projects_software_statements" ADD CONSTRAINT "projects_software_statements_reviewed_pair_check"
  CHECK (("reviewed_by_user_id" IS NULL) = ("reviewed_at" IS NULL));
ALTER TABLE "projects_software_statements" ADD CONSTRAINT "projects_software_statements_answered_pair_check"
  CHECK (("answered_by_user_id" IS NULL) = ("answered_at" IS NULL));
ALTER TABLE "projects_software_statements" ADD CONSTRAINT "projects_software_statements_revision_check" CHECK ("revision" >= 1);
ALTER TABLE "projects_software_statement_revisions" ADD CONSTRAINT "projects_software_statement_revisions_revision_check" CHECK ("revision" >= 1);
ALTER TABLE "projects_software_examples" ADD CONSTRAINT "projects_software_examples_confirmed_pair_check"
  CHECK (("confirmed_by_user_id" IS NULL) = ("confirmed_at" IS NULL));
ALTER TABLE "projects_software_settings" ADD CONSTRAINT "projects_software_settings_scope_check"
  CHECK ("scope" IN ('platform', 'organization', 'user', 'customer', 'record'));
ALTER TABLE "projects_software_settings" ADD CONSTRAINT "projects_software_settings_value_type_check"
  CHECK ("value_type" IN ('boolean', 'string', 'number', 'integer', 'enum', 'json', 'duration', 'money'));
ALTER TABLE "projects_software_settings" ADD CONSTRAINT "projects_software_settings_effect_check"
  CHECK ("effect_on_existing" IN ('none', 'new-only', 'all'));
ALTER TABLE "projects_behaviour_changes" ADD CONSTRAINT "projects_behaviour_changes_category_check"
  CHECK ("category" IN ('added', 'changed', 'fixed', 'removed'));
ALTER TABLE "projects_behaviour_changes" ADD CONSTRAINT "projects_behaviour_changes_risk_check"
  CHECK ("risk" IN ('low', 'medium', 'high', 'critical'));
ALTER TABLE "projects_behaviour_changes" ADD CONSTRAINT "projects_behaviour_changes_reviewed_pair_check"
  CHECK (("reviewed_by_user_id" IS NULL) = ("reviewed_at" IS NULL));
ALTER TABLE "projects_glossary_terms" ADD CONSTRAINT "projects_glossary_terms_status_check"
  CHECK ("status" IN ('proposed', 'agreed', 'retired'));
ALTER TABLE "projects_glossary_terms" ADD CONSTRAINT "projects_glossary_terms_source_check"
  CHECK ("source" IN ('manual', 'git') AND (("source" = 'git') = ("knowledge_source_id" IS NOT NULL)));

-- Deleting a KnowledgeSource (directly or via Repository deletion) converts its Git-sourced
-- glossary terms into manual terms so terms and revision history survive repository removal,
-- while keeping projects_glossary_terms_source_check satisfied.
CREATE OR REPLACE FUNCTION projects_detach_glossary_terms_on_knowledge_source_delete()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "projects_glossary_terms"
  SET "source" = 'manual', "knowledge_source_id" = NULL
  WHERE "tenant_id" = OLD."tenant_id"
    AND "knowledge_source_id" = OLD."id";
  RETURN OLD;
END;
$$;
DROP TRIGGER IF EXISTS "projects_knowledge_sources_detach_glossary_terms_trigger" ON "projects_knowledge_sources";
CREATE TRIGGER "projects_knowledge_sources_detach_glossary_terms_trigger"
  BEFORE DELETE ON "projects_knowledge_sources"
  FOR EACH ROW EXECUTE FUNCTION projects_detach_glossary_terms_on_knowledge_source_delete();
ALTER TABLE "projects_glossary_term_revisions" ADD CONSTRAINT "projects_glossary_term_revisions_status_check"
  CHECK ("status" IN ('proposed', 'agreed', 'retired'));
CREATE UNIQUE INDEX "projects_glossary_terms_shared_term_key" ON "projects_glossary_terms"("tenant_id", "context", lower("term"))
  WHERE "project_id" IS NULL;
ALTER TABLE "projects_knowledge_sources" ADD CONSTRAINT "projects_knowledge_sources_kind_check"
  CHECK ("kind" IN ('adr', 'glossary', 'glossary-map'));
ALTER TABLE "projects_knowledge_sources" ADD CONSTRAINT "projects_knowledge_sources_state_check"
  CHECK ("state" IN ('current', 'changed', 'missing', 'conflict'));
ALTER TABLE "projects_docs_page_reads" ADD CONSTRAINT "projects_docs_page_reads_count_check" CHECK ("count" >= 1 AND "day" >= 0);

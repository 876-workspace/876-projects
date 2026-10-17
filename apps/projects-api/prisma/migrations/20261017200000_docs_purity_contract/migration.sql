-- Phase 3 purity contraction. The 20261017190000_docs_plans_domain
-- migration (same release, runs first) backfilled every live native
-- plan-backed Docs row into projects_plans with identical IDs. This
-- migration removes the Docs-side plan storage so Plans cannot leak
-- back into the reader, and adds the storage-level mode contract.
--
-- Deploy prerequisite (operational, not SQL): export projects_docs_pages
-- and projects_docs_revisions to cold storage with checksums before
-- applying, and retain through the release window. A failed verification
-- after this point means restore-then-rerun, not rerun.
--
-- Contraction scope mirrors backfill B2 exactly: live native plan rows
-- (wiki_source_id IS NULL where that column exists). Wiki-imported plan
-- rows keep their canonical Wiki source and are classified by the later
-- docs_wiki_contract_release; archived native plan rows stay archived
-- and lose only their plan marker columns.

-- C1: delete the backfilled set. Child rows (sections, revisions and
-- their snapshots, navigation, aliases, publications, generated
-- sources, search documents, links, baseline entries) cascade from
-- projects_docs_pages. Run/Task pins keep identical values: the same
-- IDs now resolve to projects_plans rows.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'projects_docs_pages' AND column_name = 'wiki_source_id') THEN
    DELETE FROM "projects_docs_pages"
    WHERE "plan_kind" IS NOT NULL AND "wiki_source_id" IS NULL AND "lifecycle" <> 'archived';
  ELSE
    DELETE FROM "projects_docs_pages"
    WHERE "plan_kind" IS NOT NULL AND "lifecycle" <> 'archived';
  END IF;
END $$;

-- C2: drop the Docs-side plan columns.
ALTER TABLE "projects_docs_pages" DROP COLUMN IF EXISTS "plan_kind";
ALTER TABLE "projects_docs_pages" DROP COLUMN IF EXISTS "plan_status";
ALTER TABLE "projects_docs_pages" DROP COLUMN IF EXISTS "plan_source_ref";
ALTER TABLE "projects_docs_pages" DROP COLUMN IF EXISTS "plan_summary";
ALTER TABLE "projects_docs_revisions" DROP COLUMN IF EXISTS "plan_status";
ALTER TABLE "projects_docs_revisions" DROP COLUMN IF EXISTS "plan_summary";
ALTER TABLE "projects_docs_revisions" DROP COLUMN IF EXISTS "plan_source_ref";
ALTER TABLE "projects_docs_revisions" DROP COLUMN IF EXISTS "plan_revision_number";

-- C3: commentary outlet. Agents record why a revision exists here; the
-- text surfaces in history and Maintain, never in reader prose.
ALTER TABLE "projects_docs_revisions" ADD COLUMN IF NOT EXISTS "reason" TEXT;

-- C4: storage-level mode contract. Must match DOCS_PAGE_MODES in
-- packages/projects/src/types/docs.ts. There is no plan, report or
-- handoff mode to select; the wrong content class is unrepresentable.
ALTER TABLE "projects_docs_pages"
  ADD CONSTRAINT "projects_docs_pages_mode_check"
  CHECK ("mode" IN ('overview', 'tutorial', 'how-to', 'reference', 'explanation', 'runbook', 'architecture'));

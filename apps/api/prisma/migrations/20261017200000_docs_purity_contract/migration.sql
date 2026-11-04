-- Switch readers without contracting storage. Legacy rows, revisions and
-- plan_* columns remain recoverable until a separate verified contract
-- release exports them with checksums. Prisma intentionally does not model
-- these compatibility columns; do not regenerate their drops.
-- Native plans must resolve with identical IDs before hiding their source.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "projects_docs_pages" d
    WHERE d."plan_kind" IS NOT NULL
      AND to_jsonb(d)->>'wiki_source_id' IS NULL
      AND NOT EXISTS (SELECT 1 FROM "projects_plans" p WHERE p.id = d.id)
  ) THEN
    RAISE EXCEPTION 'Plans backfill is incomplete; source rows retained';
  END IF;
  IF EXISTS (
    SELECT 1 FROM "projects_docs_revisions" r
    JOIN "projects_docs_pages" d ON d.id = r.page_id
    LEFT JOIN "projects_docs_revision_sections" s ON s.revision_id = r.id AND s.key = 'body'
    LEFT JOIN "projects_plan_revisions" p ON p.id = r.id AND p.plan_id = d.id
    WHERE d.plan_kind IS NOT NULL
      AND to_jsonb(d)->>'wiki_source_id' IS NULL
      AND (p.id IS NULL OR sha256(convert_to(p.body_markdown, 'UTF8')) <>
        sha256(convert_to(COALESCE(s.body_markdown, ''), 'UTF8')))
  ) THEN
    RAISE EXCEPTION 'Plan revision verification failed; source rows retained';
  END IF;
END $$;

UPDATE "projects_docs_pages" SET "lifecycle" = 'archived'
WHERE "plan_kind" IS NOT NULL;

-- C3: commentary outlet. Agents record why a revision exists here; the
-- text surfaces in history and Maintain, never in reader prose.
ALTER TABLE "projects_docs_revisions" ADD COLUMN IF NOT EXISTS "reason" TEXT;

-- C4: storage-level mode contract. Must match DOCS_PAGE_MODES in
-- packages/projects/src/types/docs.ts. There is no plan, report or
-- handoff mode to select; the wrong content class is unrepresentable.
ALTER TABLE "projects_docs_pages"
  ADD CONSTRAINT "projects_docs_pages_mode_check"
  CHECK ("mode" IN ('overview', 'tutorial', 'how-to', 'reference', 'explanation', 'runbook', 'architecture'));

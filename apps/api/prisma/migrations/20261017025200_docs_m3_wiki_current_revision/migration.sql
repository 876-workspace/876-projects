-- M3 compat column: mirrors the Wiki currentRevisionId pointer verbatim.
-- The legacy API returns the raw pointer (null when unset), never the
-- resolved latest revision. Backfilled from Wiki pages. Remove in M6.
ALTER TABLE "projects_docs_pages" ADD COLUMN "wiki_current_revision_id" TEXT;

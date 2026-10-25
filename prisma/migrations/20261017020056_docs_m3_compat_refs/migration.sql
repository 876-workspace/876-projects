-- M3 compat columns (see docs.prisma notes). Remove with the Wiki cutover in M6.
ALTER TABLE "projects_docs_pages" ADD COLUMN "wiki_issue_id" TEXT;
ALTER TABLE "projects_docs_pages" ADD COLUMN "wiki_run_id" TEXT;
ALTER TABLE "projects_docs_revisions" ADD COLUMN "wiki_source_ref" TEXT;

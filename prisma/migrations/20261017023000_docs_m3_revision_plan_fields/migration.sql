-- M3 compat columns: revision-level plan fields for retrievePlanSnapshot
-- parity (see docs.prisma notes). Remove with the Wiki cutover in M6.
ALTER TABLE "projects_docs_revisions" ADD COLUMN "plan_status" TEXT;
ALTER TABLE "projects_docs_revisions" ADD COLUMN "plan_summary" TEXT;
ALTER TABLE "projects_docs_revisions" ADD COLUMN "plan_source_ref" TEXT;
ALTER TABLE "projects_docs_revisions" ADD COLUMN "plan_revision_number" INTEGER;

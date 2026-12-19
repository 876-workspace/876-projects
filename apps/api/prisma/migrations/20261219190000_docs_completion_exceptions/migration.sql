-- D10: a documentation exception releases a Run's completion hold. It is a
-- requirement resolution with requirement id `docs-exception`; this column
-- records who granted it (someone with documentation.manage).
ALTER TABLE "projects_docs_requirement_resolutions" ADD COLUMN "recorded_by" TEXT;

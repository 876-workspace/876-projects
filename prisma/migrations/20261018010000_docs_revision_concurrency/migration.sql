ALTER TABLE "projects_docs_pages" ADD COLUMN "structure_version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "projects_docs_revisions" ADD COLUMN "base_structure_version" INTEGER;
ALTER TABLE "projects_docs_revision_sections" ADD COLUMN "base_version" INTEGER;
ALTER TABLE "projects_docs_revision_sections" ADD COLUMN "base_body_markdown" TEXT;

ALTER TABLE "projects_docs_revisions"
ADD COLUMN "reparent" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "parent_page_id" TEXT;

ALTER TABLE "projects_docs_pages" ADD COLUMN "source_references" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

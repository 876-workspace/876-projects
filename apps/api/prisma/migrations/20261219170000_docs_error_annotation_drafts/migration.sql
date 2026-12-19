-- Draft error annotations (D11): a worker holding documentation.propose
-- writes an annotation as a draft beside the published one; a person who
-- maintains Docs, or a documentation.manage session, publishes it.
ALTER TABLE "projects_docs_error_annotations"
  ADD COLUMN "draft_annotation" JSONB,
  ADD COLUMN "draft_provenance" JSONB,
  ADD COLUMN "drafted_at" BIGINT,
  ADD COLUMN "draft_execution_id" TEXT;

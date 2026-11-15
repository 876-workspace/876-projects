ALTER TABLE "projects_docs_revisions"
  ADD COLUMN "awaiting_approval" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "published_by_membership_id" TEXT;

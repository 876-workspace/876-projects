ALTER TABLE "projects_delegation_claims"
  ADD COLUMN "creator_token_id" TEXT,
  ADD COLUMN "capabilities" JSONB;

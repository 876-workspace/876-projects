-- Agent drafts stay unpublished until a person publishes them; only published
-- Updates drive subject health.
ALTER TABLE "projects_status_updates" ADD COLUMN "published_at" BIGINT,
ADD COLUMN "published_by_user_id" TEXT;

-- Every Update that exists today already drove health, so it is published.
UPDATE "projects_status_updates" SET "published_at" = "created_at";

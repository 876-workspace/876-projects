-- New table code_pull_request_comments: comment ids only, so comment counts stay idempotent without storing text.
ALTER TABLE "code_pull_requests"
  ADD COLUMN "mergeable" BOOLEAN,
  ADD COLUMN "mergeable_state" TEXT,
  ADD COLUMN "comment_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "latest_activity_at" BIGINT,
  ADD COLUMN "checks_total" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "checks_pending" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "checks_failed" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "checks_head_sha" TEXT,
  ADD COLUMN "checks_detail" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "last_synced_at" BIGINT;
ALTER TABLE "code_pull_request_reviewers" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'user';
ALTER TABLE "code_pull_request_checks" ADD COLUMN "url" TEXT;

CREATE TABLE "code_pull_request_comments" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "pull_request_id" TEXT NOT NULL,
    "comment_id" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,
    CONSTRAINT "code_pull_request_comments_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "code_pull_request_comments_pull_request_id_comment_id_key" ON "code_pull_request_comments"("pull_request_id", "comment_id");
ALTER TABLE "code_pull_request_comments" ADD CONSTRAINT "code_pull_request_comments_pull_request_id_fkey" FOREIGN KEY ("pull_request_id") REFERENCES "code_pull_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

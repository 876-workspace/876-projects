ALTER TABLE "projects_github_webhook_receipts" ADD COLUMN "event_kind" TEXT NOT NULL DEFAULT 'issues', ADD COLUMN "payload" JSONB;

ALTER TABLE "projects_runs" ADD COLUMN "dispatch_policy" JSONB NOT NULL DEFAULT '[]'::jsonb;

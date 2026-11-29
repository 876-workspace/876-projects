ALTER TABLE "projects_runs" ADD COLUMN "dispatch_profiles" JSONB NOT NULL DEFAULT '{}'::jsonb;

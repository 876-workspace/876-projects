ALTER TABLE "projects_machines"
ADD COLUMN "t3_environment_id" TEXT,
ADD COLUMN "t3_version" TEXT,
ADD COLUMN "t3_linked_environments" JSONB;

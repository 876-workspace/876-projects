ALTER TABLE "projects_delegation_tokens" ADD COLUMN "scope_version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "projects_delegation_tokens" ADD COLUMN "scope_role" TEXT NOT NULL DEFAULT 'worker';

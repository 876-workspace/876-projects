BEGIN;

ALTER TABLE "projects_issue_claims" ADD COLUMN "owner_user_id" TEXT;
ALTER TABLE "projects_issue_claims" ADD COLUMN "owner_name" TEXT;

CREATE TABLE "projects_issue_fingerprints" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "issue_id" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "normalized" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,
    "closed_at" BIGINT,

    CONSTRAINT "projects_issue_fingerprints_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "projects_issue_fingerprints_tenant_id_issue_id_idx"
    ON "projects_issue_fingerprints"("tenant_id", "issue_id");
CREATE INDEX "projects_issue_fingerprints_tenant_id_project_id_fingerprint_idx"
    ON "projects_issue_fingerprints"("tenant_id", "project_id", "fingerprint");
-- One open Issue per fingerprint and Project; closing the Issue sets closed_at and frees it.
CREATE UNIQUE INDEX "projects_issue_fingerprints_open_key"
    ON "projects_issue_fingerprints"("tenant_id", "project_id", "fingerprint") WHERE "closed_at" IS NULL;

ALTER TABLE "projects_issue_fingerprints"
    ADD CONSTRAINT "projects_issue_fingerprints_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_issue_fingerprints"
    ADD CONSTRAINT "projects_issue_fingerprints_tenant_id_issue_id_fkey"
    FOREIGN KEY ("tenant_id", "issue_id") REFERENCES "projects_issues"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "projects_uncommitted_work" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "machine_id" TEXT NOT NULL,
    "checkout" TEXT NOT NULL,
    "repository" TEXT NOT NULL,
    "branch" TEXT,
    "execution_id" TEXT,
    "paths" TEXT[],
    "reported_at" BIGINT NOT NULL,

    CONSTRAINT "projects_uncommitted_work_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "projects_uncommitted_work_tenant_id_machine_id_checkout_key"
    ON "projects_uncommitted_work"("tenant_id", "machine_id", "checkout");
CREATE INDEX "projects_uncommitted_work_tenant_id_repository_idx"
    ON "projects_uncommitted_work"("tenant_id", "repository");

ALTER TABLE "projects_uncommitted_work"
    ADD CONSTRAINT "projects_uncommitted_work_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_uncommitted_work"
    ADD CONSTRAINT "projects_uncommitted_work_tenant_id_machine_id_fkey"
    FOREIGN KEY ("tenant_id", "machine_id") REFERENCES "projects_machines"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;

CREATE TABLE "projects_execution_notices" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "recipient_execution_id" TEXT NOT NULL,
    "subject_execution_id" TEXT,
    "kind" TEXT NOT NULL,
    "summary" VARCHAR(300) NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "dedupe_key" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,
    "seen_at" BIGINT,

    CONSTRAINT "projects_execution_notices_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "projects_execution_notices_tenant_id_dedupe_key_key" ON "projects_execution_notices"("tenant_id", "dedupe_key");
CREATE INDEX "projects_execution_notices_tenant_id_recipient_execution_id_seen_at_idx" ON "projects_execution_notices"("tenant_id", "recipient_execution_id", "seen_at");

ALTER TABLE "projects_execution_notices"
    ADD CONSTRAINT "projects_execution_notices_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "projects_execution_notices"
    ADD CONSTRAINT "projects_execution_notices_recipient_execution_id_fkey"
    FOREIGN KEY ("recipient_execution_id") REFERENCES "projects_executions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "projects_execution_notices"
    ADD CONSTRAINT "projects_execution_notices_subject_execution_id_fkey"
    FOREIGN KEY ("subject_execution_id") REFERENCES "projects_executions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

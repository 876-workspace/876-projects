BEGIN;
CREATE TABLE "projects_issue_intake_forms" (
  "id" TEXT PRIMARY KEY,
  "tenant_id" TEXT NOT NULL REFERENCES "projects_tenants"("id") ON DELETE CASCADE,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "questions" JSONB NOT NULL,
  "created_by" TEXT NOT NULL,
  "created_at" BIGINT NOT NULL,
  "closed_at" BIGINT,
  UNIQUE ("tenant_id", "id"),
  CONSTRAINT "issue_intake_questions_array" CHECK (jsonb_typeof("questions") = 'array')
);
CREATE INDEX "projects_issue_intake_forms_tenant_id_created_at_idx"
  ON "projects_issue_intake_forms" ("tenant_id", "created_at");

CREATE TABLE "projects_issue_intake_submissions" (
  "tenant_id" TEXT NOT NULL REFERENCES "projects_tenants"("id") ON DELETE CASCADE,
  "form_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "request_id" TEXT NOT NULL,
  "payload_hash" TEXT NOT NULL,
  "issue_id" TEXT NOT NULL,
  "created_at" BIGINT NOT NULL,
  PRIMARY KEY ("tenant_id", "form_id", "user_id", "request_id"),
  FOREIGN KEY ("tenant_id", "form_id") REFERENCES "projects_issue_intake_forms"("tenant_id", "id") ON DELETE CASCADE,
  FOREIGN KEY ("tenant_id", "issue_id") REFERENCES "projects_issues"("tenant_id", "id") ON DELETE CASCADE
);
CREATE INDEX "projects_issue_intake_submissions_tenant_id_issue_id_idx"
  ON "projects_issue_intake_submissions" ("tenant_id", "issue_id");
COMMIT;

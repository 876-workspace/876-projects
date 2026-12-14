ALTER TABLE "projects_custom_modules" ADD COLUMN "intake_form" JSONB;
ALTER TABLE "projects_custom_module_records"
  ADD CONSTRAINT "projects_cmodr_tenant_module_id_key" UNIQUE ("tenant_id", "module_id", "id");
CREATE TABLE "projects_custom_module_form_submissions" (
  "tenant_id" TEXT NOT NULL,
  "module_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "nonce" TEXT NOT NULL,
  "hash" TEXT NOT NULL,
  "record_id" TEXT NOT NULL,
  CONSTRAINT "projects_cmod_form_submission_pkey" PRIMARY KEY ("tenant_id", "module_id", "user_id", "nonce"),
  CONSTRAINT "projects_cmod_form_submission_module_fkey" FOREIGN KEY ("tenant_id", "module_id")
    REFERENCES "projects_custom_modules" ("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_cmod_form_submission_record_fkey" FOREIGN KEY ("tenant_id", "module_id", "record_id")
    REFERENCES "projects_custom_module_records" ("tenant_id", "module_id", "id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "projects_cmod_form_submission_record_idx"
  ON "projects_custom_module_form_submissions" ("tenant_id", "module_id", "record_id");

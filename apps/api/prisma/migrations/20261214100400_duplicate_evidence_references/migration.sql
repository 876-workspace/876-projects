CREATE TABLE "projects_duplicate_evidence_references" (
  "tenant_id" TEXT NOT NULL,
  "canonical_issue_id" TEXT NOT NULL,
  "source_issue_id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "reference_id" TEXT NOT NULL,
  "created_by_user_id" TEXT NOT NULL,
  "created_at" BIGINT NOT NULL,
  PRIMARY KEY ("tenant_id","canonical_issue_id","kind","reference_id"),
  FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_duplicate_evidence_kind_check"
    CHECK ("kind" IN ('storage-file','attachment-link','customer-request'))
);
CREATE INDEX "projects_duplicate_evidence_references_tenant_id_source_issue_id_idx"
  ON "projects_duplicate_evidence_references" ("tenant_id","source_issue_id");

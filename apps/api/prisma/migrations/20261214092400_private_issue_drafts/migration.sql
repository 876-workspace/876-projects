CREATE TABLE "projects_issue_drafts" (
  "id" UUID NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "owner_user_id" TEXT NOT NULL,
  "fields" JSONB,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "updated_at" BIGINT NOT NULL,
  "published_issue_id" TEXT,
  CONSTRAINT "projects_issue_drafts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_issue_drafts_state_check" CHECK (
    ("published_issue_id" IS NULL AND "fields" IS NOT NULL AND jsonb_typeof("fields") = 'object')
    OR ("published_issue_id" IS NOT NULL AND "fields" IS NULL)
  ),
  CONSTRAINT "projects_issue_drafts_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "projects_issue_drafts_tenant_id_owner_user_id_updated_at_id_idx"
  ON "projects_issue_drafts"("tenant_id", "owner_user_id", "updated_at", "id");

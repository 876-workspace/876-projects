CREATE INDEX "projects_status_updates_workspace_published_idx"
  ON "projects_status_updates" ("tenant_id", "published_at" DESC, "ordinal" DESC)
  WHERE "published_at" IS NOT NULL AND "deleted_at" IS NULL;

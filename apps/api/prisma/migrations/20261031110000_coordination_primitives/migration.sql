-- CreateTable
CREATE TABLE "projects_status_updates" (
    "ordinal" BIGSERIAL NOT NULL,
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "subject_type" TEXT NOT NULL,
    "subject_id" TEXT NOT NULL,
    "health" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "content_format" TEXT NOT NULL DEFAULT 'markdown',
    "content_json" JSONB,
    "content_schema_version" INTEGER,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "actor" JSONB,
    "author_user_id" TEXT,
    "author_execution_id" TEXT,
    "progress" JSONB,
    "request_key" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "edited_at" BIGINT,
    "deleted_at" BIGINT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_status_updates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_status_update_comments" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "update_id" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "content_format" TEXT NOT NULL DEFAULT 'markdown',
    "content_json" JSONB,
    "content_schema_version" INTEGER,
    "actor" JSONB,
    "author_user_id" TEXT,
    "request_key" TEXT,
    "deleted_at" BIGINT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_status_update_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_resource_pins" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "subject_type" TEXT NOT NULL,
    "subject_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "target_type" TEXT,
    "target_id" TEXT,
    "url" TEXT,
    "title" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "actor" JSONB,
    "created_by_user_id" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_resource_pins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_saved_views" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "subject_type" TEXT NOT NULL,
    "scope_type" TEXT NOT NULL,
    "scope_id" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "filters" JSONB NOT NULL,
    "display" JSONB NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "visibility" TEXT NOT NULL DEFAULT 'personal',
    "owner_user_id" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_saved_views_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "projects_status_updates_ordinal_key" ON "projects_status_updates"("ordinal");

-- CreateIndex
CREATE UNIQUE INDEX "projects_status_updates_request_key_key" ON "projects_status_updates"("request_key");

-- CreateIndex
CREATE INDEX "projects_status_updates_feed_idx" ON "projects_status_updates"("tenant_id", "subject_type", "subject_id", "ordinal" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "projects_status_update_comments_request_key_key" ON "projects_status_update_comments"("request_key");

-- CreateIndex
CREATE INDEX "projects_status_update_comments_idx" ON "projects_status_update_comments"("tenant_id", "update_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "projects_resource_pins_subject_idx" ON "projects_resource_pins"("tenant_id", "subject_type", "subject_id", "position", "id");

-- CreateIndex
CREATE INDEX "projects_saved_views_scope_idx" ON "projects_saved_views"("tenant_id", "subject_type", "scope_type", "scope_id", "position");

-- CreateIndex
CREATE INDEX "projects_saved_views_owner_idx" ON "projects_saved_views"("tenant_id", "owner_user_id");

-- AddForeignKey
ALTER TABLE "projects_status_update_comments" ADD CONSTRAINT "projects_status_update_comments_update_id_fkey" FOREIGN KEY ("update_id") REFERENCES "projects_status_updates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

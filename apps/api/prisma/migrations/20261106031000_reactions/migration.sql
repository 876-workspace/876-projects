CREATE TABLE "projects_reactions" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "subject_type" TEXT NOT NULL,
    "subject_id" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_reactions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "projects_reactions_subject_idx" ON "projects_reactions"("tenant_id", "subject_type", "subject_id");

CREATE UNIQUE INDEX "projects_reactions_subject_user_emoji_key" ON "projects_reactions"("tenant_id", "subject_type", "subject_id", "user_id", "emoji");

ALTER TABLE "projects_reactions" ADD CONSTRAINT "projects_reactions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "guidance_artifacts" (
 "id" TEXT PRIMARY KEY, "slug" TEXT NOT NULL UNIQUE, "name" TEXT NOT NULL,
 "description" TEXT NOT NULL, "kind" TEXT NOT NULL,
 "owner_type" TEXT NOT NULL DEFAULT 'system' CHECK ("owner_type" = 'system'),
 "owner_id" TEXT CHECK ("owner_id" IS NULL),
 "scope_type" TEXT NOT NULL DEFAULT 'system' CHECK ("scope_type" = 'system'),
 "scope_id" TEXT CHECK ("scope_id" IS NULL),
 "protected" BOOLEAN NOT NULL DEFAULT false, "status" TEXT NOT NULL DEFAULT 'draft',
 "managed_by" TEXT NOT NULL DEFAULT 'seed', "stable_revision_id" TEXT, "canary_revision_id" TEXT,
 "created_at" BIGINT NOT NULL, "updated_at" BIGINT NOT NULL
);
CREATE TABLE "guidance_revisions" (
 "id" TEXT PRIMARY KEY, "guidance_id" TEXT NOT NULL REFERENCES "guidance_artifacts"("id"),
 "revision" INTEGER NOT NULL, "body_markdown" TEXT NOT NULL CHECK (octet_length("body_markdown") <= 32768),
 "card" JSONB NOT NULL, "applicability" JSONB NOT NULL, "enforcement" TEXT NOT NULL,
 "checksum" TEXT NOT NULL, "source" TEXT NOT NULL, "change_summary" TEXT NOT NULL,
 "created_by_user_id" TEXT, "created_at" BIGINT NOT NULL,
 UNIQUE ("guidance_id", "revision")
);
CREATE TABLE "guidance_audits" (
 "id" TEXT PRIMARY KEY, "guidance_id" TEXT NOT NULL REFERENCES "guidance_artifacts"("id"),
 "revision_id" TEXT, "action" TEXT NOT NULL, "actor_id" TEXT NOT NULL, "created_at" BIGINT NOT NULL
);
CREATE INDEX "guidance_audits_guidance_id_created_at_idx" ON "guidance_audits"("guidance_id", "created_at");
CREATE FUNCTION guidance_revision_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Guidance revisions are immutable'; END;
$$;
CREATE TRIGGER guidance_revision_immutable BEFORE UPDATE OR DELETE ON "guidance_revisions"
FOR EACH ROW EXECUTE FUNCTION guidance_revision_immutable();
CREATE TABLE "guidance_exposures" (
 "id" TEXT PRIMARY KEY, "execution_id" TEXT NOT NULL, "revision_id" TEXT NOT NULL,
 "event" TEXT NOT NULL CHECK ("event" IN ('resolved', 'read', 'activated')),
 "boundary" TEXT NOT NULL, "harness_key" TEXT, "created_at" BIGINT NOT NULL,
 UNIQUE ("execution_id", "revision_id", "event", "boundary")
);
CREATE INDEX "guidance_exposures_created_at_harness_key_event_idx" ON "guidance_exposures"("created_at", "harness_key", "event");

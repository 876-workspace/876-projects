-- Delegation token Brief / phase scope gets composite tenant keys and indexes (R3-S1).
--
-- Deleting a Brief or a phase must never widen a token. The columns use
-- ON DELETE SET NULL (column), and a BEFORE DELETE trigger on each parent
-- revokes the still-live tokens that name it first, so a token that lost its
-- target is dead, never an unscoped worker grant. Revoked or expired history
-- rows never block a delete (RESTRICT would).

-- Tokens naming a Brief or phase that no longer exists are revoked, then cleared.
UPDATE "projects_delegation_tokens" t
  SET "revoked_at" = COALESCE(t."revoked_at", extract(epoch FROM now())::bigint)
  WHERE (t."brief_id" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "projects_briefs" b WHERE b."tenant_id" = t."tenant_id" AND b."id" = t."brief_id"))
    OR (t."phase_id" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "projects_plan_phases" p WHERE p."tenant_id" = t."tenant_id" AND p."id" = t."phase_id"));
UPDATE "projects_delegation_tokens" t SET "brief_id" = NULL
  WHERE t."brief_id" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "projects_briefs" b WHERE b."tenant_id" = t."tenant_id" AND b."id" = t."brief_id");
UPDATE "projects_delegation_tokens" t SET "phase_id" = NULL
  WHERE t."phase_id" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "projects_plan_phases" p WHERE p."tenant_id" = t."tenant_id" AND p."id" = t."phase_id");

CREATE UNIQUE INDEX "projects_plan_phases_tenant_id_id_key" ON "projects_plan_phases"("tenant_id", "id");

CREATE INDEX "projects_delegation_tokens_tenant_id_brief_id_idx" ON "projects_delegation_tokens"("tenant_id", "brief_id");
CREATE INDEX "projects_delegation_tokens_tenant_id_phase_id_idx" ON "projects_delegation_tokens"("tenant_id", "phase_id");

ALTER TABLE "projects_delegation_tokens" ADD CONSTRAINT "projects_delegation_tokens_tenant_id_brief_id_fkey"
  FOREIGN KEY ("tenant_id", "brief_id") REFERENCES "projects_briefs"("tenant_id", "id") ON DELETE SET NULL ("brief_id") ON UPDATE CASCADE;
ALTER TABLE "projects_delegation_tokens" ADD CONSTRAINT "projects_delegation_tokens_tenant_id_phase_id_fkey"
  FOREIGN KEY ("tenant_id", "phase_id") REFERENCES "projects_plan_phases"("tenant_id", "id") ON DELETE SET NULL ("phase_id") ON UPDATE CASCADE;

CREATE FUNCTION "projects_revoke_delegation_tokens_of_brief"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "projects_delegation_tokens"
    SET "revoked_at" = extract(epoch FROM now())::bigint
    WHERE "tenant_id" = OLD."tenant_id" AND "brief_id" = OLD."id" AND "revoked_at" IS NULL;
  RETURN OLD;
END $$;
CREATE TRIGGER "projects_briefs_revoke_delegation_tokens" BEFORE DELETE ON "projects_briefs"
  FOR EACH ROW EXECUTE FUNCTION "projects_revoke_delegation_tokens_of_brief"();

CREATE FUNCTION "projects_revoke_delegation_tokens_of_phase"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "projects_delegation_tokens"
    SET "revoked_at" = extract(epoch FROM now())::bigint
    WHERE "tenant_id" = OLD."tenant_id" AND "phase_id" = OLD."id" AND "revoked_at" IS NULL;
  RETURN OLD;
END $$;
CREATE TRIGGER "projects_plan_phases_revoke_delegation_tokens" BEFORE DELETE ON "projects_plan_phases"
  FOR EACH ROW EXECUTE FUNCTION "projects_revoke_delegation_tokens_of_phase"();

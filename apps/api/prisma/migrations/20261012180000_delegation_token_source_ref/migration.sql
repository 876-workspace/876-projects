-- Delegation token issuance idempotency: callers may pass a sourceRef so a
-- retried issuance rotates the previous token under that reference instead
-- of minting an orphaned duplicate. NULL sourceRefs stay distinct.
ALTER TABLE "projects_delegation_tokens" ADD COLUMN "source_ref" TEXT;
CREATE UNIQUE INDEX "projects_delegation_tokens_tenant_id_source_ref_key" ON "projects_delegation_tokens"("tenant_id", "source_ref");

-- CreateTable
CREATE TABLE "projects_contact_access" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "contact_id" TEXT NOT NULL,
    "billing_customer_id" TEXT NOT NULL,
    "scope_type" TEXT NOT NULL,
    "scope_id" TEXT NOT NULL,
    "capabilities" TEXT[],
    "expires_at" BIGINT,
    "revoked_at" BIGINT,
    "invited_by_user_id" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_contact_access_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_contact_login_tokens" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "contact_id" TEXT NOT NULL,
    "billing_customer_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" BIGINT NOT NULL,
    "used_at" BIGINT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_contact_login_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_contact_sessions" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "contact_id" TEXT NOT NULL,
    "billing_customer_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" BIGINT NOT NULL,
    "revoked_at" BIGINT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_contact_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "projects_contact_access_tenant_id_key" ON "projects_contact_access"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "projects_contact_access_tenant_contact_idx" ON "projects_contact_access"("tenant_id", "contact_id");

-- CreateIndex
CREATE INDEX "projects_contact_access_tenant_customer_idx" ON "projects_contact_access"("tenant_id", "billing_customer_id");

-- CreateIndex
CREATE INDEX "projects_contact_access_tenant_scope_idx" ON "projects_contact_access"("tenant_id", "scope_type", "scope_id");

-- At most one live grant per contact and scope (Prisma cannot express partial unique indexes).
CREATE UNIQUE INDEX "projects_contact_access_one_live_idx"
  ON "projects_contact_access"("tenant_id", "contact_id", "scope_type", "scope_id")
  WHERE "revoked_at" IS NULL;

-- CreateIndex
CREATE UNIQUE INDEX "projects_contact_login_tokens_token_hash_key" ON "projects_contact_login_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "projects_contact_login_tokens_tenant_contact_idx" ON "projects_contact_login_tokens"("tenant_id", "contact_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "projects_contact_sessions_token_hash_key" ON "projects_contact_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "projects_contact_sessions_tenant_contact_idx" ON "projects_contact_sessions"("tenant_id", "contact_id");

-- Provider plans as data with a lifecycle
CREATE TABLE "projects_ai_plans" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "provider_key" TEXT NOT NULL,
  "model_developer_key" TEXT,
  "key" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'active',
  "prices" JSONB NOT NULL DEFAULT '[]',
  "buckets" JSONB NOT NULL DEFAULT '[]',
  "trains_on_inputs_by_default" BOOLEAN,
  "opt_out_available" BOOLEAN,
  "zero_retention_available" BOOLEAN,
  "supersedes_plan_id" TEXT,
  "effective_from" BIGINT,
  "effective_to" BIGINT,
  "source_url" TEXT,
  "checked_at" BIGINT,
  "notes" TEXT,
  "created_at" BIGINT NOT NULL,
  "updated_at" BIGINT NOT NULL,

  CONSTRAINT "projects_ai_plans_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_ai_plans_kind_check" CHECK ("kind" IN ('consumer', 'coding', 'bundled', 'api', 'credits', 'organization')),
  CONSTRAINT "projects_ai_plans_status_check" CHECK ("status" IN ('draft', 'active', 'renamed', 'retired')),
  CONSTRAINT "projects_ai_plans_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_ai_plans_supersedes_plan_id_fkey" FOREIGN KEY ("supersedes_plan_id") REFERENCES "projects_ai_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "projects_ai_plans_tenant_id_provider_key_key_key"
  ON "projects_ai_plans"("tenant_id", "provider_key", "key");

CREATE INDEX "projects_ai_plans_tenant_id_provider_key_status_idx"
  ON "projects_ai_plans"("tenant_id", "provider_key", "status");

CREATE INDEX "projects_ai_plans_supersedes_plan_id_idx"
  ON "projects_ai_plans"("supersedes_plan_id");

CREATE TABLE "projects_ai_plan_aliases" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "plan_id" TEXT NOT NULL,
  "alias" TEXT NOT NULL,
  "alias_key" TEXT NOT NULL,
  "created_at" BIGINT NOT NULL,

  CONSTRAINT "projects_ai_plan_aliases_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_ai_plan_aliases_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_ai_plan_aliases_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "projects_ai_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "projects_ai_plan_aliases_plan_id_alias_key_key"
  ON "projects_ai_plan_aliases"("plan_id", "alias_key");

CREATE INDEX "projects_ai_plan_aliases_tenant_id_alias_key_idx"
  ON "projects_ai_plan_aliases"("tenant_id", "alias_key");

-- Subscriptions: what an account pays for a plan
CREATE TABLE "projects_subscriptions" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "account_id" TEXT NOT NULL,
  "plan_id" TEXT NOT NULL,
  "price_amount" DECIMAL(18, 4) NOT NULL,
  "currency" TEXT NOT NULL,
  "period" TEXT NOT NULL,
  "started_at" BIGINT NOT NULL,
  "renews_at" BIGINT,
  "renew" BOOLEAN NOT NULL DEFAULT true,
  "cancelled_at" BIGINT,
  "notes" TEXT,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "created_at" BIGINT NOT NULL,
  "updated_at" BIGINT NOT NULL,

  CONSTRAINT "projects_subscriptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_subscriptions_period_check" CHECK ("period" IN ('day', 'week', 'month', 'year')),
  CONSTRAINT "projects_subscriptions_price_check" CHECK ("price_amount" >= 0),
  CONSTRAINT "projects_subscriptions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_subscriptions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "projects_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "projects_ai_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "projects_subscriptions_tenant_id_account_id_idx"
  ON "projects_subscriptions"("tenant_id", "account_id");

CREATE INDEX "projects_subscriptions_tenant_id_plan_id_idx"
  ON "projects_subscriptions"("tenant_id", "plan_id");

CREATE TABLE "projects_subscription_history" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "subscription_id" TEXT NOT NULL,
  "revision" INTEGER NOT NULL,
  "change_kind" TEXT NOT NULL,
  "account_id" TEXT NOT NULL,
  "plan_id" TEXT NOT NULL,
  "price_amount" DECIMAL(18, 4) NOT NULL,
  "currency" TEXT NOT NULL,
  "period" TEXT NOT NULL,
  "started_at" BIGINT NOT NULL,
  "renews_at" BIGINT,
  "renew" BOOLEAN NOT NULL,
  "cancelled_at" BIGINT,
  "notes" TEXT,
  "changed_at" BIGINT NOT NULL,

  CONSTRAINT "projects_subscription_history_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_subscription_history_change_kind_check" CHECK ("change_kind" IN ('created', 'updated', 'cancelled')),
  CONSTRAINT "projects_subscription_history_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_subscription_history_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "projects_subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "projects_subscription_history_subscription_id_revision_key"
  ON "projects_subscription_history"("subscription_id", "revision");

CREATE INDEX "projects_subscription_history_tenant_id_subscription_id_idx"
  ON "projects_subscription_history"("tenant_id", "subscription_id");

-- History rows are never edited; they go away only with their subscription
CREATE FUNCTION projects_subscription_history_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Subscription history is immutable'; END;
$$;
CREATE TRIGGER projects_subscription_history_immutable BEFORE UPDATE ON "projects_subscription_history"
FOR EACH ROW EXECUTE FUNCTION projects_subscription_history_immutable();

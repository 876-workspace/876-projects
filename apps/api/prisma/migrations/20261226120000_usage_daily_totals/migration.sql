-- Usage per UTC day, for long ranges and budgets. `usage:recompute --apply` fills
-- it for existing executions; every new upload keeps its own execution up to date.

CREATE TABLE "projects_usage_daily_totals" (
    "tenant_id" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "execution_id" TEXT NOT NULL,
    "model_label" TEXT NOT NULL,
    "account_id" TEXT NOT NULL DEFAULT '',
    "funding" TEXT NOT NULL,
    "run_id" TEXT,
    "project_id" TEXT,
    "harness_key" TEXT,
    "requests" INTEGER NOT NULL,
    "input_tokens" BIGINT,
    "cached_input_tokens" BIGINT,
    "cache_write_5m_tokens" BIGINT,
    "cache_write_1h_tokens" BIGINT,
    "output_tokens" BIGINT,
    "reasoning_tokens" BIGINT,
    "web_search_requests" BIGINT,
    "api_value" DECIMAL(24,12),
    "api_value_currency" TEXT,
    "cache_savings" DECIMAL(24,12),
    "cash" DECIMAL(24,12),
    "cash_currency" TEXT,
    "cash_state" TEXT NOT NULL,
    "billed_cash" DECIMAL(24,12),
    "unpriced_requests" INTEGER NOT NULL,
    "unknown_funding_requests" INTEGER NOT NULL,
    "missing_rates" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_usage_daily_totals_pkey" PRIMARY KEY ("tenant_id","day","execution_id","model_label","account_id","funding")
);
CREATE INDEX "projects_usage_daily_totals_tenant_id_project_id_day_idx" ON "projects_usage_daily_totals"("tenant_id", "project_id", "day");
CREATE INDEX "projects_usage_daily_totals_tenant_id_execution_id_idx" ON "projects_usage_daily_totals"("tenant_id", "execution_id");
CREATE INDEX "projects_usage_daily_totals_tenant_id_account_id_day_idx" ON "projects_usage_daily_totals"("tenant_id", "account_id", "day");
ALTER TABLE "projects_usage_daily_totals" ADD CONSTRAINT "projects_usage_daily_totals_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_usage_daily_totals" ADD CONSTRAINT "projects_usage_daily_totals_tenant_id_execution_id_fkey" FOREIGN KEY ("tenant_id", "execution_id") REFERENCES "projects_executions"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "projects_usage_daily_totals"
  ADD CONSTRAINT "projects_usage_daily_totals_cash_state_check"
    CHECK ("cash_state" IN ('none', 'billed', 'estimated', 'mixed', 'unknown')),
  ADD CONSTRAINT "projects_usage_daily_totals_day_check"
    CHECK ("day" ~ '^\d{4}-\d{2}-\d{2}$');

-- A budget only warns, about what was paid unless a person chooses the other measure.
UPDATE "preference_values"
SET "value" = ("value" - 'mode') || '{"measure": "cash"}'::jsonb
WHERE "key" = 'usage.budget' AND jsonb_typeof("value") = 'object';

-- The rates that models.dev does not have, and one calculation of money.

ALTER TABLE "projects_ai_model_route_pricing"
  ADD COLUMN "cache_write_1h_per_million" DECIMAL(18,8),
  ADD COLUMN "web_search_per_request" DECIMAL(18,8),
  ADD COLUMN "derived_rates" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- The old amounts mixed charges with list prices, so none is copied. The amounts
-- stay null until `usage:recompute` has run; the token counts keep their values.
ALTER TABLE "projects_execution_usage"
  ALTER COLUMN "input_tokens" TYPE BIGINT,
  ALTER COLUMN "cached_input_tokens" TYPE BIGINT,
  ALTER COLUMN "output_tokens" TYPE BIGINT,
  ALTER COLUMN "reasoning_tokens" TYPE BIGINT,
  DROP COLUMN "cache_writes",
  DROP COLUMN "cache_reads",
  DROP COLUMN "reported_cost",
  DROP COLUMN "reported_currency",
  DROP COLUMN "calculated_cost",
  DROP COLUMN "calculated_currency",
  DROP COLUMN "pricing_id",
  ADD COLUMN "cache_write_5m_tokens" BIGINT,
  ADD COLUMN "cache_write_1h_tokens" BIGINT,
  ADD COLUMN "web_search_requests" BIGINT,
  ADD COLUMN "api_value" DECIMAL(24,12),
  ADD COLUMN "api_value_currency" TEXT,
  ADD COLUMN "cash" DECIMAL(24,12),
  ADD COLUMN "cash_currency" TEXT,
  ADD COLUMN "cash_state" TEXT NOT NULL DEFAULT 'unknown',
  ADD COLUMN "cache_savings" DECIMAL(24,12),
  ADD COLUMN "unpriced_requests" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "unknown_funding_requests" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "missing_rates" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD CONSTRAINT "projects_execution_usage_cash_state_check"
    CHECK ("cash_state" IN ('none', 'billed', 'estimated', 'mixed', 'unknown'));

UPDATE "projects_execution_usage"
SET "unpriced_requests" = COALESCE("request_count", 0),
    "unknown_funding_requests" = COALESCE("request_count", 0);

-- A tool's own estimate per call; the task's value now comes from its executions.
ALTER TABLE "projects_task_runtime_rollups" DROP COLUMN "cost_usd";

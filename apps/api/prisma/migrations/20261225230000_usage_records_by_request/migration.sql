-- One usage record per provider request. Counts that nobody reported become null.

-- Readings that no figure ever used.
DELETE FROM "projects_usage_observations"
WHERE "quality" NOT IN ('reported', 'estimated');

ALTER TABLE "projects_usage_observations"
  ADD COLUMN "account_id" TEXT,
  ADD COLUMN "request_key" TEXT,
  ADD COLUMN "grain" TEXT NOT NULL DEFAULT 'request',
  ADD COLUMN "native_session_id" TEXT,
  ADD COLUMN "native_agent_id" TEXT,
  ADD COLUMN "query_source" TEXT,
  ADD COLUMN "funding" TEXT NOT NULL DEFAULT 'unknown',
  ADD COLUMN "cache_write_5m_tokens" INTEGER,
  ADD COLUMN "cache_write_1h_tokens" INTEGER,
  ADD COLUMN "web_search_requests" INTEGER,
  ADD COLUMN "speed" TEXT,
  ADD COLUMN "harness_estimate" DECIMAL(18,8),
  ADD COLUMN "billed_cost" DECIMAL(18,8),
  ADD COLUMN "billed_currency" TEXT,
  ADD COLUMN "scan_id" TEXT,
  ADD COLUMN "updated_at" BIGINT;

ALTER TABLE "projects_usage_observations"
  ALTER COLUMN "input_tokens" DROP NOT NULL,
  ALTER COLUMN "input_tokens" DROP DEFAULT,
  ALTER COLUMN "cached_input_tokens" DROP NOT NULL,
  ALTER COLUMN "cached_input_tokens" DROP DEFAULT,
  ALTER COLUMN "output_tokens" DROP NOT NULL,
  ALTER COLUMN "output_tokens" DROP DEFAULT,
  ALTER COLUMN "reasoning_tokens" DROP NOT NULL,
  ALTER COLUMN "reasoning_tokens" DROP DEFAULT;

-- The identity uses the old source name, so it is set before the source changes.
-- One client report per execution keeps the key that later reports replace.
UPDATE "projects_usage_observations" AS o
SET "request_key" = CASE
      WHEN o."source" = 'client-report' AND ranked."position" = 1
        THEN 'client:' || o."execution_id"
      ELSE 'legacy:' || o."source" || ':' || o."source_event_id"
    END,
    "cache_write_5m_tokens" = o."cache_write_tokens",
    "updated_at" = o."created_at"
FROM (
  SELECT "id", row_number() OVER (
    PARTITION BY "tenant_id", "execution_id", "source"
    ORDER BY "observed_at" DESC, "id" DESC
  ) AS "position"
  FROM "projects_usage_observations"
) AS ranked
WHERE ranked."id" = o."id";

UPDATE "projects_usage_observations"
SET "source" = CASE "source"
      WHEN 'history-scan' THEN 'transcript'
      WHEN 'live-event' THEN 'telemetry'
      ELSE 'self-report'
    END;

UPDATE "projects_usage_observations"
SET "grain" = 'session-total',
    "input_tokens" = NULLIF("input_tokens", 0),
    "output_tokens" = NULLIF("output_tokens", 0)
WHERE "request_key" LIKE 'client:%';

-- Only a tool's own reading on a gateway route was a charge.
UPDATE "projects_usage_observations" AS o
SET "billed_cost" = o."reported_cost",
    "billed_currency" = COALESCE(u."reported_currency", 'USD')
FROM "projects_executions" AS e
JOIN "projects_ai_routes" AS r ON r."key" = e."route_key"
LEFT JOIN "projects_execution_usage" AS u
  ON u."execution_id" = e."id" AND u."tenant_id" = e."tenant_id"
WHERE o."reported_cost" IS NOT NULL
  AND o."source" IN ('transcript', 'telemetry')
  AND e."id" = o."execution_id"
  AND e."tenant_id" = o."tenant_id"
  AND (r."kind" = 'gateway'
    OR (r."kind" = 'native' AND r."gateway_provider_key" IS NOT NULL));

UPDATE "projects_usage_observations"
SET "harness_estimate" = "reported_cost"
WHERE "reported_cost" IS NOT NULL AND "billed_cost" IS NULL;

DROP INDEX "projects_usage_observations_tenant_id_source_source_event_i_key";

ALTER TABLE "projects_usage_observations"
  ALTER COLUMN "request_key" SET NOT NULL,
  ALTER COLUMN "updated_at" SET NOT NULL,
  DROP COLUMN "source_event_id",
  DROP COLUMN "source_fingerprint",
  DROP COLUMN "cache_write_tokens",
  DROP COLUMN "reported_cost",
  DROP COLUMN "quality";

ALTER TABLE "projects_usage_observations"
  ADD CONSTRAINT "projects_usage_observations_source_check"
    CHECK ("source" IN ('transcript', 'telemetry', 'harness-output', 'self-report')),
  ADD CONSTRAINT "projects_usage_observations_grain_check"
    CHECK ("grain" IN ('request', 'turn', 'session-total')),
  ADD CONSTRAINT "projects_usage_observations_query_source_check"
    CHECK ("query_source" IN ('main', 'subagent', 'background')),
  ADD CONSTRAINT "projects_usage_observations_funding_check"
    CHECK ("funding" IN ('subscription', 'api', 'gateway', 'credits', 'local', 'unknown')),
  ADD CONSTRAINT "projects_usage_observations_speed_check"
    CHECK ("speed" IN ('fast', 'standard'));

CREATE UNIQUE INDEX "projects_usage_observations_tenant_id_request_key_key" ON "projects_usage_observations"("tenant_id", "request_key");
CREATE INDEX "projects_usage_observations_tenant_id_native_session_id_idx" ON "projects_usage_observations"("tenant_id", "native_session_id");
CREATE INDEX "projects_usage_observations_tenant_id_account_id_idx" ON "projects_usage_observations"("tenant_id", "account_id");

ALTER TABLE "projects_usage_observations" ADD CONSTRAINT "projects_usage_observations_tenant_id_account_id_fkey" FOREIGN KEY ("tenant_id", "account_id") REFERENCES "projects_accounts"("tenant_id", "id") ON DELETE SET NULL ("account_id") ON UPDATE CASCADE;

ALTER TABLE "projects_execution_usage"
  ADD COLUMN "last_read_at" BIGINT,
  ADD COLUMN "harness_total_tokens" BIGINT,
  ADD COLUMN "completeness" TEXT NOT NULL DEFAULT 'partial',
  ADD COLUMN "incomplete_reasons" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD CONSTRAINT "projects_execution_usage_completeness_check"
    CHECK ("completeness" IN ('complete', 'partial', 'unavailable'));

-- Stored totals come from records of the earlier reader until a re-read replaces them.
UPDATE "projects_execution_usage" AS u
SET "incomplete_reasons" = CASE
      WHEN EXISTS (
        SELECT 1 FROM "projects_usage_observations" AS o
        WHERE o."tenant_id" = u."tenant_id"
          AND o."execution_id" = u."execution_id"
          AND o."request_key" LIKE 'legacy:%'
      ) THEN ARRAY['older-reader']
      ELSE ARRAY['self-reported']
    END;

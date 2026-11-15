-- Materialise legacy version-1 tracking policy semantics, strip snapshot version keys,
-- expire version-1 delegation tokens, and drop policy_version / scope_version.

-- 1. ProjectDevelopmentPolicy: materialise legacy overrides/defaults for policy_version = 1, then drop policy_version.
UPDATE "projects_project_development_policies"
SET
  "tracking_mode" = COALESCE("tracking_mode", 'light'),
  "plan_policy" = COALESCE("plan_policy", 'on-demand'),
  "report_policy" = COALESCE("report_policy", 'delegated-only'),
  "verification_policy" = COALESCE("verification_policy", 'recommended'),
  "docs_impact_policy" = COALESCE("docs_impact_policy", 'ask-on-change'),
  "docs_enforcement_policy" = 'advisory',
  "reconciliation_policy" = 'recommended',
  "development_link_policy" = COALESCE("development_link_policy", 'when-known')
WHERE "policy_version" = 1;

ALTER TABLE "projects_project_development_policies" DROP COLUMN "policy_version";

-- 2. Runs: materialise legacy values on version-1 snapshots, strip version from all snapshots,
-- and write legacy snapshot values onto snapshot-less Runs.
UPDATE "projects_runs"
SET "tracking_policy_snapshot" = (
  (
    '{"trackingMode":"light","planPolicy":"on-demand","reportPolicy":"delegated-only","verificationPolicy":"recommended","docsImpactPolicy":"ask-on-change"}'::jsonb
    || jsonb_strip_nulls("tracking_policy_snapshot"::jsonb)
    || '{"docsEnforcementPolicy":"advisory","reconciliationPolicy":"recommended","developmentLinkPolicy":"when-known"}'::jsonb
  ) - 'version'
)::text
WHERE "tracking_policy_snapshot" IS NOT NULL
  AND btrim("tracking_policy_snapshot") <> ''
  AND ("tracking_policy_snapshot"::jsonb)->>'version' = '1';

UPDATE "projects_runs"
SET "tracking_policy_snapshot" = (("tracking_policy_snapshot"::jsonb) - 'version')::text
WHERE "tracking_policy_snapshot" IS NOT NULL
  AND btrim("tracking_policy_snapshot") <> ''
  AND ("tracking_policy_snapshot"::jsonb) ? 'version';

UPDATE "projects_runs"
SET "tracking_policy_snapshot" = '{"trackingMode":"light","planPolicy":"on-demand","reportPolicy":"delegated-only","verificationPolicy":"recommended","docsImpactPolicy":"ask-on-change","docsEnforcementPolicy":"advisory","reconciliationPolicy":"recommended","developmentLinkPolicy":"when-known"}'
WHERE "tracking_policy_snapshot" IS NULL
   OR btrim("tracking_policy_snapshot") = '';

-- 3. DelegationToken: expire scope_version = 1 tokens immediately, then drop scope_version.
UPDATE "projects_delegation_tokens"
SET "expires_at" = EXTRACT(EPOCH FROM now())::BIGINT
WHERE "scope_version" = 1;

ALTER TABLE "projects_delegation_tokens" DROP COLUMN "scope_version";

-- Store quota trends as exact decimal values, matching the current usage snapshots.
ALTER TABLE "projects_agent_limit_readings"
  ALTER COLUMN "used_percent" TYPE NUMERIC USING "used_percent"::NUMERIC,
  ADD CONSTRAINT "projects_agent_limit_readings_state_check"
    CHECK ("state" IN ('available', 'exhausted'));

ALTER TABLE "projects_agent_limit_hourly"
  ALTER COLUMN "min_percent" TYPE NUMERIC USING "min_percent"::NUMERIC,
  ALTER COLUMN "max_percent" TYPE NUMERIC USING "max_percent"::NUMERIC,
  ALTER COLUMN "last_percent" TYPE NUMERIC USING "last_percent"::NUMERIC,
  ADD CONSTRAINT "projects_agent_limit_hourly_last_state_check"
    CHECK ("last_state" IN ('available', 'exhausted'));

ALTER TABLE "projects_machines"
  ADD CONSTRAINT "projects_machines_visibility_check"
    CHECK ("visibility" IN ('private', 'organization'));

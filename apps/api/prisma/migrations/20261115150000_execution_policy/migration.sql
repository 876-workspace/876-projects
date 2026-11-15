-- Execution rules: which providers, data treatments and harness families may work on which paths or data levels
ALTER TABLE "projects_project_development_policies"
  ADD COLUMN "execution_rules" JSONB NOT NULL DEFAULT '[]'::jsonb;

-- The sensitivity of the data a Brief touches
ALTER TABLE "projects_briefs"
  ADD COLUMN "data_level" TEXT,
  ADD CONSTRAINT "projects_briefs_data_level_check"
    CHECK ("data_level" IS NULL OR "data_level" IN ('public', 'internal', 'confidential', 'restricted'));

-- Owner-set data treatment overrides on an Account; null defers to the plan
ALTER TABLE "projects_accounts"
  ADD COLUMN "trains_on_inputs" BOOLEAN,
  ADD COLUMN "zero_retention" BOOLEAN;

-- The Account a worker ran on, so acceptance can re-check its data treatment
ALTER TABLE "projects_execution_runtime_bindings"
  ADD COLUMN "account_ref" TEXT;

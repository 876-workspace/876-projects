-- Execution delegation depth: stored depth of each execution in its run's
-- delegation tree. Roots sit at depth 0; each delegated child adds one. The
-- Projects API computes this at creation and rejects children beyond the
-- maximum delegation depth. Existing executions predate delegation tracking
-- and keep depth 0.
ALTER TABLE "projects_agent_executions" ADD COLUMN "delegation_depth" INTEGER NOT NULL DEFAULT 0;

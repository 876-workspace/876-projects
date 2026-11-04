-- 876 Projects delivery: record the harness route and raw profile on agent executions.

ALTER TABLE "projects_agent_executions" ADD COLUMN "route_key" TEXT;
ALTER TABLE "projects_agent_executions" ADD COLUMN "raw_profile" TEXT;

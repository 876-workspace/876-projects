ALTER TABLE "projects_tenants" ADD COLUMN "agent_routing_policy" JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Delegation tokens may name a specific Brief or PlanPhase so an unattached
-- worker in a retry Run can only join the phase Brief it was granted (B1).
ALTER TABLE "projects_delegation_tokens"
  ADD COLUMN "brief_id" TEXT,
  ADD COLUMN "phase_id" TEXT;

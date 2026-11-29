# Delegated workers read and update project records

## Objective
Fix GitHub issue #220 (`gh issue view 220`). Workers launched through eight76 must be able to read every record in their project, and a launcher must be able to grant them record-update capabilities it holds.

## Requirements
1. Worker read access: a worker credential can list, search and get Goals, Issues, Plans and Decisions in its project. Find where `GET /goals` and `GET /issues` are refused for workers (start at `apps/api/src/modules/delivery/delivery.worker-authorization.ts`, `apps/api/src/http/internal-auth.ts`) and allow reads project-wide. Keep cross-project and cross-organization reads refused.
2. Granting: delegated capabilities may be any subset of the launcher's own capabilities, not only the fixed worker set (`projects/delegation-capability-invalid` in `apps/api/src/http/errors.ts`; capability sets in `sdk/src/agent-authority.ts`). An orchestrator can grant `issue.update`, `goal.manage` and other orchestrator capabilities; a worker launching a child still cannot escalate beyond what it holds.
3. CLI: `eight76 run` and `eight76 delegate` accept `--grant <cap,cap>`; `--role orchestrator` grants the orchestrator set and must not fail at token issuance with `projects/invalid-request` (find why it fails now and fix it).
4. Access requests: a worker's `projects_write` access request for a capability its launcher holds is allowed to be granted (no subset-of-worker-set rejection).
5. No compatibility shims; replace the old checks outright.
6. Tests for each of the above, including refusal of escalation beyond the launcher.

## Constraints
- Host has 7 GB RAM: run tests and typechecks through `eight76 heavy -- <command>`, scoped to the files and packages you touch; never a whole-repo suite or a full sdk tsc.
- Don't commit. Don't touch unrelated untracked files in `plans/software-understanding/`.

## Verification
Scoped vitest for the changed modules in `apps/api`, `sdk` and `cli`, with exact commands and counts.

## Deliverables
Report at `plans/delegated-worker-record-access/reports/01-worker-record-access-report.md` using `.agents/rules/projects/templates.md` (Report). Then exit.

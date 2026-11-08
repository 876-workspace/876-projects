# Phase 07 — Guidance, default tool profile and documentation

Report: `plans/agent-delegation/reports/07-guidance-profiles-and-docs-report.md`
Decisions: D02, D03, D07, D08, D09, D10, D11, D16. Depends on Phase 06 (documents the final behaviour). Size: M.

## Objective

Agents are told one simple, accurate story: use 876 richly to organize work (Goals, Issues, Plans, Decisions, Runs, Briefs), delegate with `delegate` or any native launch, read notices, retry on the same Brief, always report. The default MCP profile exposes the tools that story needs. Durable docs replace the plan folder as the long-term reference.

## Current state (read these)

- Guidance code: `sdk/src/guidance/agent-instructions.ts` (`MCP_CHARTER`, `AGENT_INSTRUCTIONS`, `WORKER_INSTRUCTIONS`, `ORCHESTRATOR_INSTRUCTIONS`; line ~39 prescribes `eight76 agent run`, launch-only Brief binding and successor Briefs), seeded artifacts `sdk/src/guidance/seed.ts` (+ `cards.ts`, `delivery.ts`), `mcp/src/vocabulary-instructions.ts`, `mcp/src/feature-policy.ts`, `mcp/src/agent-session-tools.ts:378` (session_start description mentions `eight76 agent run`).
- Server guidance is authoritative (`docs/architecture/035-projects-editions.md` § Server guidance); seeds are applied with `pnpm guidance:seed` (do not run against any real database; tests only).
- Tool profiles: `mcp/src/tool-policy.ts` (`McpPolicyProfile = 'agent'|'worker'|'orchestrator'|'minimal'`, `MCP_TOOL_POLICY` entries) and `mcp/src/config.ts` (`PROJECTS_MCP_PROFILE`, includes `full`); role activation in `mcp/src/server.ts:~150`.
- Wrapper default `PROJECTS_MCP_PROFILE=full` in `scripts/agent-tools/876-projects-mcp` (Phase 01).
- Docs: `AGENTS.md` ("Agent sessions are Executions on Runs. Children share the parent Run; …"), `docs/projects/domain-model.md`, `docs/architecture/projects-delivery-lifecycle.md`, `docs/projects/mcp-agent-guide.md`, `docs/architecture/harness-capture-contracts.md`, `docs/architecture/agent-connect.md`, `cli/README.md`, `mcp/README.md`, `scripts/claude/allow-orchestrator-auto-mode.sh` (allows `Bash(eight76 agent run:*)`).

## Required changes

### A. Install the orchestrator-written guidance (verbatim; see `plans/agent-delegation/guidance/README.md`)

You do not write guidance text in this phase; you install it exactly and adapt the code that carries it.

- `guidance/charter.md` → `MCP_CHARTER`.
- `guidance/defaults/agent.md`, `worker.md`, `orchestrator.md` → `AGENT_INSTRUCTIONS`, `WORKER_INSTRUCTIONS`, `ORCHESTRATOR_INSTRUCTIONS` (the seed keeps importing these constants, so `projects/*-defaults` get the same bodies). Keep line breaks; do not merge sentences (feature filter, see the README).
- `guidance/guides/workflows.md` → the `projects/workflows` guide body and summary in `seed.ts` (it no longer interpolates `ORCHESTRATOR_INSTRUCTIONS`); its `changeSummary`.
- `guidance/guides/delegation.md` → a new `guides` entry `projects/delegation` (name, summary, `changeSummary` as stated there).
- `guidance/guides/agent-workflow-reports.md` → the "Agent workflow reports" paragraph in `mcp/src/vocabulary-instructions.ts`.
- `guidance/cards.md` → the four `cards` entries in `seed.ts`; add trigger `delegation-started` to `guidanceDeliveryTriggerSchema`/`TRIGGER_CARDS` (`sdk/src/guidance/delivery.ts`) delivering `projects/cards/delegation`, fired by the first successful `delegate` call in `mcp/src/card-delivery.ts` `triggerFor`; check the API side accepts the new trigger (`guidance.deliver` schema) and update its tests.
- `guidance/troubleshooting.md` → a new `troubleshooting` seed array in `seed.ts` (mapping described there); confirm `syncSeed` handles the new artifacts (drafted, not auto-published) and the resolver matches them by `applicability.errorCodes`.
- `guidance/vocabulary.md` → the `brief` entry in `sdk/src/vocabulary.ts`; regenerate `terminology.md`.
- Any remaining tool description that mentions removed behaviour (`eight76 agent run`, launch-only Briefs, successor Briefs for retries, same-Run children, implement grants for planning): use `guidance/tools.md`; if a needed text is missing, add `TODO(guidance)` and list it.
- Record the character counts of the four constants before and after in your report.

### B. Default MCP profile (D16)

- `agent` profile (default for root sessions) gains: `goal_create`, `goal_update`, `issue_create`, `issue_update`, `issue_plan_upsert`, `plan_create`, `plan_update`, `plan_phase_create`, `decisions_create`, `decisions_update`, `runs_create`, `runs_update`, `run_steps_create`, `run_steps_update`, `briefs_create`, `briefs_update`, `briefs_get`, `briefs_list`, `delegate`, `delegation_status`, `delegation_wait`, `delegation_cancel`, `route_health_list`, `execution_report_get`, `execution_reports_list`, `verification_create`, `docs_check`, `docs_write` (keep anything already there). Check each name exists; list missing ones in the report.
- `worker` profile: `brief_context`, `session_update`, `session_end`, `execution_report_submit`, `access_request`, `access_request_get`, `issue_get`, `docs_check`, `docs_write`, `guidance_*`, read tools it already has, plus `delegate*` (nested delegation is allowed; depth is bounded server-side).
- Remove the `PROJECTS_MCP_PROFILE=full` default from `scripts/agent-tools/876-projects-mcp` (an explicit env value still wins).
- Note in the report the tool counts per profile before/after (Codex loads every MCP tool into context; keep `agent` focused).

### C. Documentation

- New `docs/architecture/agent-delegation.md`: the durable architecture doc distilled from `plans/agent-delegation/plan.md` §§ 5–17 (components, identity resolution, lifecycle, delegation paths, notices, routing/route health, reports/scope, editions capabilities, T3 compatibility) with links to the decisions copied as an "Decisions" section (short form). The plan folder may be deleted later; this doc must stand alone.
- `AGENTS.md`: replace "Children share the parent Run; RunTasks track semantic plan progress." with lineage-vs-Run wording (D09) and add one line pointing to `docs/architecture/agent-delegation.md`. Keep the generated Next.js block intact. Run `pnpm check:instructions`.
- Update: `docs/projects/domain-model.md`, `docs/architecture/projects-delivery-lifecycle.md`, `docs/projects/mcp-agent-guide.md` (tool surface, identity, notices, attempts), `docs/architecture/harness-capture-contracts.md` (T3 section: link D15 facts; coverage table from Phase 06), `cli/README.md` (daemon, delegate, wait, children, cancel, profiles), `mcp/README.md`.
- `scripts/claude/allow-orchestrator-auto-mode.sh`: replace `Bash(eight76 agent run:*)` with `Bash(eight76 delegate:*)`, `Bash(eight76 wait:*)`, `Bash(eight76 children:*)`; update its test if one exists.

## Scope paths

`sdk/src/guidance/**`, `mcp/src/tool-policy.ts`, `mcp/src/config.ts` (defaults only), `mcp/src/vocabulary-instructions.ts`, `mcp/src/feature-policy.ts`, tool description strings in `mcp/src/*.ts`, `scripts/agent-tools/876-projects-mcp`, `scripts/claude/allow-orchestrator-auto-mode.sh` (+ test), `AGENTS.md`, `docs/**` listed above, `cli/README.md`, `mcp/README.md`, tests that assert guidance/profile contents.

## Tests

- Update guidance snapshot/content tests (`sdk/src/guidance/*.test.ts`, `mcp/src/guidance-*.test.ts`, `mcp/src/vocabulary-instructions.test.ts`, `mcp/src/guidance-hygiene.test.ts`) — they must assert the new story (no `agent run`, no successor-Brief retries, no same-Run rule).
- Tool policy tests: profile membership for the lists above; every listed tool is registered.
- `pnpm check:instructions`; MCP typecheck.
- `grep -rn "agent run\|successor Brief\|predecessorBriefId\|share the parent Run\|execution-parent-run-mismatch" sdk/src/guidance mcp/src docs AGENTS.md` returns only intentional historical mentions (list them).

## Acceptance

- A new agent reading only the MCP instructions knows how to: organize work in 876, delegate both ways, learn about child outcomes, retry on the same Brief, and report.
- Root sessions see the organizing tools without any env override.

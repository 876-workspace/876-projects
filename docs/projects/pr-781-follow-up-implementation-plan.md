# PR #781 Follow-up Implementation Plan

**Repository:** `876-workspace/876`
**Branch:** `feature/plan-workspace-live-view`
**PR:** #781 — Plan Workspace and live agent view
**Reviewed head:** `80f57cb1b5214f406fa9ee8afc1984a5dcb660c6`
**Project:** 876 Projects (`PROJ`)
**Phase:** Phase Workspace & Progressive Software Planning V1

This tracked plan reconciles the follow-up directive with the current branch.
It is the single tracked implementation plan. Delegation briefs and execution
reports belong in 876 Projects, not in additional local files.

## Goal

Make Projects classify authorized work before Issue/Run setup, preserve the
human-readable Plan layer, and show every genuinely active implementation
agent—including delegated CLI children—in Live view. Tracking failures remain
non-blocking for coding. Do not duplicate the existing Phase, Epic, Feature, or
Issue hierarchy.

## Work model

- **Capture:** an undeveloped idea or request.
- **Plan:** a Wiki-backed planning document with revisions and associations.
- **Project Phase:** a milestone grouping that can contain several Issues.
- **Issue:** concrete schedulable work using configured WorkItemTypes.
- **Run:** one implementation attempt for one Issue.
- **Cycle:** a calendar time box. Assign one only when there is an actual
  scheduling window; never use a Cycle as a Phase.
- **AgentExecution:** one real agent or delegated worker. Register before
  launch, mark running only after launch, and finish with truthful status.

Work shape is `exploration`, `bug`, `single-change`, `feature`, or `initiative`.
Feature WorkItemType, durable Software Feature, and a multi-work-item initiative
are separate concepts. A Feature does not automatically require a new Phase.

## Existing Projects records to reuse

- Phase: `Phase Workspace & Progressive Software Planning V1`
  (`ms_8fdceeed8ed44ddf9f4fbbf860742d68`).
- Initiative Epic: PROJ-489.
- Human-in-the-Loop work intake and Live visibility: PROJ-526.
- Plan Workspace Feature: PROJ-498, with existing child Issues PROJ-527 through
  PROJ-530.
- Current follow-up Issue: PROJ-531, “Add deterministic work-intake
  preparation and Plan hierarchy.”

Reuse and reconcile these records. Do not create a competing Phase, Epic, or
Feature. Later Rich Plan Editor and Progressive Software Understanding work
remain unstarted and must not receive fake Runs or executions. No Cycle was
found for this work; do not invent a time box.

## Current implementation status

The current branch contains the Wiki-backed Plan projection, generic document
associations, Plan MCP surface, work-intake tool and semantic type-role policy,
bounded WorkIntent context, compact root guidance, and broad Live view updates.
Plan → Issue service contracts support explicit Phase membership, WorkItemType,
parent Issue, Phase details, and recoverable multi-Issue creation. MCP Plan
writes reject caller-supplied human authorship. Warnings now report when
Feature-classified work reuses a Task Issue or when implementation work has no
selected concrete Issue; neither warning stops work.

The instruction audit found stale manual Issue-first sequences in the Claude
mirror and conflicting root guidance that incorrectly said the MCP lacked Phase
write tools. Those instructions now direct agents through
`development_work_prepare` when available, map `intent` to session
`workIntent`, preserve the non-blocking fallback, and accurately name
`phase_create`/`phase_update`.

Existing active work remains visible as an actual current Run/session. Failed
Codex Muse attempts are terminal (`quota-exhausted`) and are not shown as active
workers. The package `presence` command now loads the Projects MCP `.env` when
present, while shell-provided values take precedence. A five-second child smoke
check successfully validated and refreshed the actual active session and
execution. The user has confirmed the Muse assignment is wrapped up; Projects
also records a completed OpenCode Muse execution for the Plan UI brief. The
separate Codex CLI profile attempts remain terminal quota failures. No Muse
worker is currently active.

## Remaining work

### A. Plan Workspace UI — completed

Plan work creation now requires a configured WorkItemType, preserves optional
parent Issue and explicit Phase membership, and preselects the sole linked
Phase. Multiple linked Phases require a choice, with “No Phase” available.
Phase creation accepts a description, start/target dates, and an optional
Project member owner. Owner options load independently so they do not delay the
rest of the form. Plan issue linking uses bounded, searchable,
keyboard-accessible pagination while retaining selected IDs. Plans filters
survive pagination, and `phase-plan` displays as **Phase Plan**.

Focused verification: Projects app tests passed serially (70 tests), and the
Projects app, API, MCP, and shared Projects package typechecks passed. The
focused API, MCP, and shared contract suites passed (18, 96, and 7 tests).
After adding Phase owner selection to the Plan work form, the focused Plan form
and route suites pass (25 tests); Projects app typecheck, ESLint, Prettier,
`pnpm check:rsc-boundaries`, and `git diff --check` pass.
`pnpm check:transpile` passes the shared UI transpile check and fails on the
untouched `apps/events` Tailwind source declaration for `@876/crm-ui`.

Muse's delegated Plan UI assignment is complete. Its execution report is in
Projects; this plan is the only local work document for PR #781's UI assignment.
No separate local brief or report for that assignment is retained.

### B. Work-intake protocol — completed

- Resolve Project and semantic WorkItemType roles once per intake.
- Perform bounded same-Project discovery, reuse matching records, and create
  only records explicitly requested by the work shape.
- Make `development_work_prepare` the documented high-level intake path and
  map its returned `intent` to session `workIntent` and forward tracking
  warnings into session start.
- Validate Project ownership for Phase, parent, Cycle, and Issue references.
- Persist compact `WorkIntent` on the development session and return bounded
  intent plus non-blocking consistency warnings in development context.
- Ensure `development_work_prepare` never starts a Run; normal execution setup
  follows only after the concrete Issue is selected.
- Add deterministic tests for initiative hierarchy, reuse, duplicate
  protection, isolation, invalid types, and warning behavior.

### C. Live view for actual workers — completed

- Show every active AgentExecution, including child executions; retain the
  Issue, Run, Phase, Cycle, step, task, branch, and verification context.
- Include open started Issues/active Runs in the live workload and support
  bounded pagination/refresh for large Projects.
- Base “Live now” on fresh execution/session evidence, never an open Run alone.
- Run delegated CLIs through the Projects presence adapter using their existing
  Session and running Execution IDs. Load the service credential/configuration
  expected by the operator client. Never create placeholder active workers or
  fake Run/Execution state.
- Verify one bounded active-work read after registration; do not poll from the
  model or fabricate a Cycle.

### D. Guidance and trust boundaries — completed

- Keep work-shape classification before Issue/Run creation in `AGENTS.md`,
  `CLAUDE.md`, tracker rules, MCP instructions, and the canonical guide.
- Keep root guidance concise; use the detailed guide and tool contracts for
  taxonomy and examples.
- Preserve user/repository/harness planning precedence and non-blocking
  Projects outages.
- Keep MCP author attribution execution-scoped; human authorship comes from
  authenticated server context. Advertise Software Entity associations as
  readable but not writable until ownership validation exists.

### E. Verify and update PR #781 — in progress

- [x] Run focused API, MCP, and UI tests/typechecks for changed areas.
- [x] Run the complete Projects MCP suite after the missing selected-Issue
      warning: 226 tests pass; typecheck, lint, and formatting pass.
- [x] Run `pnpm check:transpile`; identify the existing `apps/events` base drift
      separately from PR-introduced failures.
- [x] Review the complete implementation diff for duplication, unsafe type
      escapes, hidden test gaps, and unrelated changes; add a regression for
      explicit Issue reuse preserving Phase/Cycle/parent links.
- [x] Push the follow-up to PR #781, update its description, and inspect all
      checks. No AI review was requested or triggered; the PR remains open.
- [ ] Pass the required PR CI checks.
- [x] Fresh Codex work-intake validation passes when using the documented CLI
      invocation with the Projects MCP connected.
- [ ] Fresh Claude work-intake validation; blocked by the organization’s
      `oauth_not_allowed_for_organization` response.

### CI verification for code-bearing head `6a4e55ed3a74bd771577ce11bddf5e75b174a5f6`

The docs-only PR heads `f5aa34497ff40cbec333c2e826df7fa1a85ff2e8` and
`4f6fbe33b7101009924a5584c6da620e80c75a7e` both reran the full checks with the
same milestones. On the latest completed rerun, GitHub run `38010830921` (App
structure), `38010830953` (Couriers image), `38010830924` (Billing API quality),
`38010830930` (UI tests), `38010830935` (Billing image), and `38010830972` (API
image) completed. API image, Chromium smoke, and widget-browser passed;
cross-browser nightly was skipped. The earlier docs-only reruns had the same
milestones.
Latest local focused suites pass: Projects MCP 226 tests, Projects API 32,
Projects UI 40, and shared Projects contracts 9 (307 total). Projects
MCP/API/app/shared package typechecks also pass. Focused lint, formatting, RSC
boundary, and diff checks passed on the code-bearing head.
Required PR CI remains red:

- App structure: shared UI transpile sync passes, then the Tailwind source check
  reports missing `@source` for `@876/crm-ui` in `apps/events`. Re-ran
  `pnpm check:transpile` on this branch and a clean worktree at current
  `origin/main` (`a3c173d268015d8150bfcd59827662f8045b27c0`); both fail with the
  same violation. `apps/events` has no branch diff.
- UI component-tests: Console typecheck reports an `events` prop mismatch in
  unchanged `issue-detail-data.tsx` and an optional Wiki author ID mismatch in
  unchanged `test-fixtures.ts`.
- Billing API quality: `tsc` exceeds the CI runner's 2 GB Node heap.
- Billing and Couriers API container images fail to resolve `@876/*` package
  exports from unchanged service code. This branch changes none of
  `apps/billing-api`, `apps/couriers-api`, `packages/billing`, or `packages/core`.
- Cross-browser nightly is skipped.

These CI failures are on unchanged paths; the shared-transpile failure also
reproduces on current `origin/main`. Projects app/API/MCP/shared package
typechecks, focused suites, lint, formatting, and `git diff --check` pass
locally. Required CI is still red, so this does not satisfy the green-CI
completion criterion.

The current PR-head rerun on `aa50f77160e5f49d30383056ac738024ac7b2345`
(2026-10-10) repeats the same five unrelated failures: App structure, Billing
API container image, Billing API quality, Couriers API container image, and UI
component tests. The core API container image, Chromium smoke, and
widget-browser checks pass; cross-browser nightly is skipped. No AI code review
was requested or triggered.

The current outer Codex host tool inventory still omits
`development_work_prepare`. A direct stdio probe of the repository MCP server
returns 119 tools, including `development_work_prepare`. Fresh Codex CLI runs
using sandboxed modes connected to the server but did not expose its tools;
using the documented `--dangerously-bypass-approvals-and-sandbox` invocation,
fresh Codex successfully called `workspace_get` and then called
`development_work_prepare` with reuse-only Phase/Epic/Feature IDs. The latter
returned the expected Phase, PROJ-489, PROJ-526, and `executionStarted: false`;
no Projects records or Runs were created. The no-implementation-Issue warning
was expected for this reuse-only acceptance probe.

Fresh Claude Code acceptance remains unavailable in this environment. Its MCP
status reports `876-projects` connected, but Claude CLI returned HTTP 403
`oauth_not_allowed_for_organization` before starting the session because the
organization disables Claude subscription access. The Projects MCP package's
local `.env` supplies `API_URL`; the `.mcp.json` interpolation warning does not
prevent the server from loading that package environment. Projects/MCP
unavailability remains non-blocking for repository work.

## Completion checklist

- [x] Work shape is classified before Issue/Run setup.
- [x] Known Features do not silently become default Tasks.
- [x] Initiative work reuses the existing Phase/Epic and has correctly linked
      Feature/child Issues.
- [x] WorkIntent and non-blocking warnings appear in bounded session context.
- [x] Plan-created Issues preserve explicit type, Phase, and parent hierarchy.
- [x] Large Projects can search and link Issues beyond the first 100.
- [x] Human Plan attribution cannot be spoofed through MCP.
- [x] Live view lists every genuinely active agent and delegated child with fresh
      presence.
- [x] Codex/Claude guidance places classification before Issue/Run setup.
- [x] Existing hierarchy is reconciled without duplicate records.
- [ ] Required PR CI is green.
- [x] A fresh Codex session runs the Feature intake preparation through the
      current MCP contract, reusing existing records and creating no Run.
- [ ] A fresh Claude session runs the Feature/Initiative intake scenarios;
      Claude CLI access is blocked by the organization’s authentication policy.
- [x] Rich Plan Editor and Progressive Software Understanding remain unstarted
      until separately authorized.

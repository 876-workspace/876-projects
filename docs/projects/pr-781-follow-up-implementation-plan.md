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
- **Project Phase:** an outcome grouping that can contain several Issues.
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
- [ ] Pass the required PR CI checks and repeat fresh Codex/Claude work-intake
      validation against the current MCP tool contract.

### Latest CI results on pushed follow-up head `6a4e55ed3a74bd771577ce11bddf5e75b174a5f6`

The API container image, Chromium smoke, and widget-browser checks passed. The
complete local Projects MCP suite (226 tests), typecheck, and lint also pass.
The latest Plan form and API route suites pass (25 tests); Projects app
typecheck, file-scoped ESLint, Prettier, and `pnpm check:rsc-boundaries` pass.
Required PR CI remains red:

- App structure: shared UI transpile sync passes; `apps/events` lacks the
  `@876/crm-ui` Tailwind source declaration. The same `pnpm check:transpile`
  failure occurs on `origin/main`; this branch does not touch `apps/events`.
- UI component-tests: Console typecheck fails in unchanged
  `issue-detail-data.tsx` (`events` prop mismatch) and `test-fixtures.ts`
  (optional Wiki author ID mismatch). The same Console check failed at the
  original PR head.
- Billing API quality: `tsc` runs out of its 2 GB Node heap, as it did at the
  original PR head.
- Billing and Couriers API container images fail on unresolved `@876/*` package
  exports in unchanged service code; these failures were also present at the
  reviewed PR head. Earlier Cloudflare Worker failures are retired deployment
  checks and are not treated as deployment signals.
- Cross-browser nightly is skipped.

The failed checks are confirmed base/environment problems rather than
regressions from this follow-up. Projects app/API/MCP/shared package typechecks,
focused suites, lint, formatting, and `git diff --check` passed locally. This
does not satisfy the required green-CI completion criterion.

The active Projects MCP tools mounted in this Codex session do not yet include
`development_work_prepare`, so fresh Codex/Claude acceptance against that tool
is pending a server refresh. Projects MCP and harness unavailability remain
non-blocking for repository work.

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
- [ ] Fresh Codex and Claude sessions pass the Feature/Initiative intake
      scenarios against the current MCP contract.
- [x] Rich Plan Editor and Progressive Software Understanding remain unstarted
      until separately authorized.

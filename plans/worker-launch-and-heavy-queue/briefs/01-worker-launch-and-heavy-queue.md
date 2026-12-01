# Repair eight76 worker launch, the heavy queue and the MCP build check

Issues: PROJ-238, PROJ-239
Report: `plans/worker-launch-and-heavy-queue/reports/01-worker-launch-and-heavy-queue.md`
Checkout: `/root/wt/worker-launch-fix` (branch `fix/worker-launch-and-heavy-queue`). Work only here.

Read `AGENTS.md` at the repository root and the package-local guidance for the code you touch.
Read both Issues with `projects_read` (resource `issue`). Read `plan.md` in this folder.

## Evidence

- Plan import in the 876 monorepo created Run `imprun_01a22f79fa9b73f7b5dd93659b3871b2` and Briefs such
  as `impbrf_01a22f79fdfa73c9bc8df7226698a74c`. MCP `projects_read resource brief` returns them.
- `eight76 run claude3-sonnet-medium --name x --brief impbrf_01a22f79fdfa73c9bc8df7226698a74c -- "…"`
  and `eight76 delegate --brief … --profile …` exit 1 within 2 s with
  `Error: The request could not be processed.`. hostbox `876-projects-api` logs 404 for
  `GET /v1/organizations/org_01a1ff8b315b746da5f6ce43bb774f94/delivery/briefs/impbrf_01a22f79…`.
- Without `--brief`, `eight76 run … --parent agex_01a22f6b…` fails with
  `delegation.start timed out` after 2 minutes.
- `eight76 heavy --class check -- echo hi` prints `Heavy work stopped: heavy.enqueue timed out` after 15 s.
- MCP `projects_context` (include run, handoff) answers "This MCP build is older than the Projects
  API; rebuild or update."

## Work

1. **Brief lookup 404:** find why the delivery Brief route does not find a Brief created by plan
   import (table or kind, organization scoping, status filter, id prefix, Cloud versus hostbox store)
   and fix the owner, not the caller.
2. **delegation.start and heavy.enqueue timeouts:** find where each request stalls (daemon socket,
   queue consumer, API call, lock) and fix the cause. Both may share one daemon path; check that first.
3. **CLI errors:** print the real status, code and message instead of the generic text.
4. **MCP build check:** find why a local MCP build reports itself older than the API, and whether the
   check or the local build is wrong. Fix the check if it is wrong; otherwise say in the report which
   rebuild step the orchestrator runs.
5. Tests for each fix.

## Rules

- Do not commit, push, deploy, restart system services or run write queries. Do not create run
  logs or scratch notes anywhere, including `/tmp`. Your only written output besides code is the report.
- No backward compatibility: no aliases, fallbacks or version fields.
- Run only scoped tests and typechecks for what you touched, one at a time, each wrapped in
  `flock /tmp/876-checks.lock` with `NODE_OPTIONS=--max-old-space-size=2048`. Another worker shares
  this machine.
- If something outside this brief is broken, list it under "Noticed, not changed".

## Report

Write it last, in one go, with these headings: Outcome (complete | complete with exceptions | ended
early, and why), What changed (path, one line each), Issues closed (with the proving test), Checks
(command, result, notes; never list a check you did not run as passed), Release steps (exactly what
the orchestrator must rebuild, restart or deploy for each fix: local CLI and MCP rebuild, daemon
restart, Cloud or hostbox API release), Deviations, Noticed, not changed.

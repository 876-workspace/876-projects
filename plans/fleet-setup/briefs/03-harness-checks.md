# Harness checks during setup

Issue: PROJ-293
Repository: /root/wt/delegation-service (branch feat/delegation-service-defaults). Edit only there. Do not commit.
Decision: D03 in `plans/fleet-setup/decisions/`. Builds on the short delegate command and launch confirmation
(`plans/delegation-service/`, Phases 1 and 5) and on Phases 1 and 2 here.

Read `AGENTS.md` first.

## Objective

`eight76 setup check` proves each harness installation can do real 876 work and leaves no test records.

## Target shape

1. Catalog: each launch harness in `sdk/src/ai-catalog/seed/harnesses/launch-profiles.ts` gets
   `setupCheck: { model: string; effort: string | null } | null`. Fill it for installed harnesses with their
   cheapest model at their lowest effort; confirm model ids with each harness's model listing
   (`probes.models`) where it has one. Null for harnesses with no known cheap model.
2. `eight76 setup check [--harness <h>] [--machine <label>] [--json]`:
   - creates one Issue `Setup check` in the caller's project, labelled `setup-check`;
   - for each installation, launches `eight76 delegate <harness> --model <m> --effort <e>` with the task
     `Reply with the word ok, then end your session.` and confirms the session appears with that harness
     and model (launch confirmation output);
   - for harnesses whose catalog `liveCapabilities.subAgents` is `supported`, the task also asks for one
     sub-agent that replies ok; confirm a child session appears under the worker;
   - waits for each to end (up to 3 minutes), records `lastCheckAt`, `lastCheckResult`, `lastCheckDetail`
     on the installation;
   - deletes the Issue with its Run, sessions and executions (add a server delete path for Issues labelled
     `setup-check` if the normal delete leaves them), and verifies none remain.
3. Output: one line per installation (`passed`, or `failed: <reason>`), `--json` with the same.
4. Failures to delete are reported as failures, never ignored.

## Verification

- Unit tests with a mocked API and launcher for: pass, failed launch, missing sub-agent, cleanup failure.
- Run the scoped CLI and API tests and typecheck. One real run is left to the orchestrator.

## Deliverables

Code, tests and the Execution Report.

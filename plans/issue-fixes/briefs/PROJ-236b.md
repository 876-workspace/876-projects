# PROJ-236 follow-up: eight76 run --grant still yields a plain worker

## Evidence (live v0.1.0-rc.5, 2026-11-30)
`eight76 run codex-luna-low --cwd /root/projects/876 --grant issue.update,issue.transition,issue.comment.write` → execution agex_01a229d60bd0773db99df7cd2c682ddc. In the live database:
- its Run has `created_by_user_id = NULL`;
- its `projects_delegation_tokens` row has `scope_role = worker` and `capabilities` empty (NULL), i.e. no grants.
The worker saw only INV and its other project lists were refused. #229 keys cross-project reach on the Run creator, so it never applied.

## Requirements
1. Find where `eight76 run` (cli/src/cli.ts, cli/src/daemon/run-command.ts, daemon launch, delegations.ts) loses `--grant` before token issuance, and make the issued token store the requested `additionalCapabilities` (clamped as before). Add a test asserting the stored token capabilities for an `eight76 run --grant` launch.
2. Runs created by `eight76 run`/`delegate` must record the launching person as `created_by_user_id` (the signed-in user of the CLI credential, `PROJECTS_DEFAULT_USER_ID` or the machine credential's owner). Add a test.
3. If the launcher identity is missing, granted workers fall back to the organization's project ceiling of the token's `launchedByUserId` claim; refuse cross-project reach only when no person can be resolved.
4. Codex workers: `eight76 run` with a `--cwd` repo must still let the worker read sibling repos the orchestrator names; document `--add-dir` (or the codex equivalent) if one exists, without widening defaults.

## Constraints
7 GB host: `eight76 heavy --class test -- … --maxWorkers=1`, scoped. Don't commit or switch branches. Leave `plans/software-understanding/` alone.

## Deliverables
`plans/issue-fixes/reports/PROJ-236b.md` (Report template). Then exit.

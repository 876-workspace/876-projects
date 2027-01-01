# Findings: launches on another machine

Every entry was read, not run, unless it says otherwise.

## Security

1. `apps/api/src/modules/delivery/delivery.commands-service.ts:138` and `delivery.worker-authorization.ts:265`: `POST /delivery/daemon/commands` with `kind: delegate_start` does not check that the execution belongs to the caller. A worker credential with `execution.delegate` only has to name itself in `requestedByExecutionId`; `executionId` is looked up by tenant alone. Such a worker could start a queued execution of another session, on a machine and in a folder of its choice. An independent execution has no parent, so its token is not narrowed by one either, and `capabilities` and `grants` in the body are not compared with those of the caller.
   Should be: with a worker credential, accept only an execution whose parent (or launcher) is the caller, and only rights the caller holds, as `POST /delivery/executions/:executionId/delegation-tokens` does.
   Sure: high for the missing check. Not confirmed: whether a worker can learn the id of another queued execution; the read rights of `delegations` and `executions` would settle it.

## Lost work

2. `cli/src/daemon/launch-recipe.ts:203`: the credential of a recipe worker lasts two hours, or `--max-runtime`, and nothing in the command line renews it. The daemon renews it only for launches through `delegations.ts` (`launch/token.ts:54`). A worker that runs longer than two hours would lose its access before its report.
   Should be: renewed while the worker runs.
   Not confirmed: a renewal in the API or in the MCP server would settle it; a search for one found none.
3. `cli/src/daemon/launch-recipe.ts:203` with `cli/src/runtimes/rex-runner.ts:109`: a local `delegate --after <id>` issues the credential first and then waits up to 24 hours for the other worker. A wait of more than two hours starts a worker whose credential has expired.
   Should be: wait first, then issue. Sure: high.

## Other defects

4. `cli/src/runtimes/rex-runner.ts:109`: a local `--after <id>` waits for a Rex block with that label on this machine. A dependency that has already finished, or that runs on another machine, has no such block, so the launch is refused as `dependency-failed`. `delegations.ts` has a lookup in Projects for this case; the recipe path has not.
   Should be: ask Projects whether the dependency has finished. Not confirmed: how Rex answers `wait` for an unknown label; running it would settle it.
5. `cli/src/cli.ts`, `commandRecipeInner`: `--max-wait` is parsed and listed in the usage, but a launch ignores it without a word. An orchestrator that relies on it waits longer than it asked for. Should be: honoured or refused. Sure: high.
6. `cli/src/cli.ts`, `commandRecipeInner`: `--max-runtime` only sets the lifetime of the credential (`launch-recipe.ts:203`). Nothing stops the worker at that time, as `delegations.ts` does through `recordRexLaunch` with a deadline. Should be: stopped at the limit. Sure: high for this path.
7. `mcp/src/delegate-tools.ts:743`: when `delegate.start` cannot build the recipe, the tool answers with the error and leaves the execution it has just created open, queued under its launcher. The command line ends it (`prepareRecipe`). Should be: ended with the reason. Sure: high.
8. `cli/src/daemon/launch-recipe.ts:206`: each launch deletes the env files older than its own credential lifetime. A launch with `--max-runtime 60000` deletes every env file older than a minute, also that of a recipe printed by `eight76 recipe` that nobody has started yet. Should be: each file judged by its own expiry. Sure: high from reading.
9. `cli/src/daemon/command-channel.ts:223`: the commands for a machine run one after another in one poll. A start that installs packages (up to 10 minutes) or a remote heavy job holds back every later command, also a `cancel`. Should be: cancels do not wait for starts. Sure: high.
10. `apps/api/src/modules/delivery/delivery.commands-service.ts:103`: the machine token is optional when a daemon lists, takes or answers commands; without one the check passes. A person of the organization could take a command meant for another machine. Not confirmed: the route may be limited elsewhere; the middleware of `delivery.routes.ts` for these routes would settle it.
11. `cli/README.md:136`: the text for `eight76 delegate` still describes the launch before recipes. `--access standard` is offered although every launch refuses it, and `--max-runtime` is called a hard cap although nothing stops the worker (see 6). Someone who follows it gets a refusal or a worker without a limit. This phase only corrected the lines on machines and on starting the worker. Should be: the options as they work today. Sure: high.
12. `cli/src/daemon/engine.test.ts`, block "report ready": "files the configured report as an ended-early handoff" and "preserves a real crash while still filing the worker report" fail now and then. Run alone with `vitest run src/daemon/engine.test.ts` on the unchanged plan branch: one or both failed in each of three runs. Should be: the tests wait for the report file, or the engine reads it after the worker has ended; the received text says "without a report", so a lost worker report is possible. Not confirmed which of the two; a trace of the order of both events would settle it.
13. `cli/src/knowledge-sync.test.ts:92` and `cli/src/run-finalize.test.ts` ("finds a squash-merge commit for --pr"): they expect an ssh address for the Git remote and fail on a computer whose Git configuration rewrites ssh addresses to https. Ran both, also on the unchanged plan branch. Should be: isolated from the Git configuration of the person. Sure: high.
14. `pnpm check:database` fails on the plan branch without any change of this phase: `ReminderOffset.retryAt` is `DateTime` without `@db.Timestamptz(3)`. Ran it. `pnpm typecheck` begins with this check, so it stops there too. Sure: high.
15. `cli/src/daemon/command-channel.ts:307`: when the daemon cannot report the result of a start, it writes one log line and does not try again. The command stays `acknowledged`, so the launcher sees `waiting` also for a refusal. The execution itself is ended through a separate call, so only the reason comes late. Should be: retried. Sure: high from reading.

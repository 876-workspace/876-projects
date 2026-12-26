# One agent service and passing command-line tests

Issues: PROJ-1448, PROJ-1447. Report: `reports/09-one-agent-service-and-passing-command-line-tests.md`

## Objective

A machine runs one agent service, under systemd where its unit is installed. Every test of `cli` and `mcp` passes beside a running service. Follow `guidance/01-worker-rules.md`. This rule wins over the launch prompt: never run `eight76 check --changed` or a full suite.

## Scope

- `cli/src/daemon`: `hook.ts`, `commands.ts`, `main.ts` and where a client starts a daemon
- `cli/src/integration/hook-run.ts`, `cli/src/runtimes/rex-client.ts`, only where they start a daemon
- the check of the service in `eight76 doctor`
- `mcp/src/test-support/no-leaked-daemon.ts` and its test
- `preflight.test.ts`, `hook-lineage.test.ts` and the code they test

## Today

- On powerhouse on 2026-12-26 the service was killed at 19:09:07. A command found no daemon and started one in its own scope at 19:09:09. systemd started the service at 19:09:13. It found the lock held and ended with code 0. `Restart=always` started it again every six seconds, 1,260 times.
- `no-leaked-daemon.ts` reads every process of the machine, so a service that starts beside the tests fails them.
- Four tests in `preflight.test.ts` and two in `hook-lineage.test.ts` fail on main on powerhouse.

## Requirements

1. A command that finds no daemon starts the installed unit and waits for it as it waits for its own today. It starts a daemon itself only where no unit is installed, or systemd cannot be reached.
2. A service that finds the lock held by a live daemon does not restart without end. Choose the smallest rule that works with systemd, for example an exit code named in `RestartPreventExitStatus`. The service takes over when the other daemon ends, or `doctor` says how. Write down the choice.
3. A machine that has the old unit gets the new one from `eight76 setup`.
4. `eight76 doctor` names a daemon that runs outside the installed unit, with its process id and the command that repairs it.
5. Workers keep running through every one of these changes. They run in scopes of their own.
6. The leak check of the MCP tests counts only a daemon that the test's own process tree started. It still fails for one that a test leaves behind.
7. Find the cause of each of the six failing tests and repair the code or the test, whichever is wrong. No longer timeout and no skipped test.

## Limits

Never stop, start, restart or signal the service or a daemon of this machine. Four workers depend on it. Test with a made-up systemd command and a temporary home. Do not edit `/root/.config/systemd`.

## Cases to test

| Case | Result |
| --- | --- |
| No daemon, unit installed | The unit is started, no copy |
| No daemon, no unit | A daemon is started as today |
| Unit installed, systemd not reachable | A daemon is started, and `doctor` names it |
| Service starts while a live daemon holds the lock | It ends once, without a loop |
| Service starts with the lock of a dead process | It takes over |
| Another daemon starts during an MCP test | The test passes |
| A test leaves a daemon it started | The test fails |

## Verification

The changed tests, the six old ones, and the typechecks of `cli` and `mcp`. No live check: the orchestrator does it at the release.

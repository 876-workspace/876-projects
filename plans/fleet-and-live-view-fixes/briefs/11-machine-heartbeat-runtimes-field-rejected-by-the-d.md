# Machine heartbeat runtimes field rejected by the deployed Projects server

Issue: PROJ-1073. Base: `main`. Branch: `fix/proj-1073-machine-heartbeat-runtimes-fie`. Pull request into: `main`.

## Issue

Daemons built from current main send facts.runtimes in the machine heartbeat; the deployed server rejects it, so the command channel and remote launches fail.

## Summary
Daemons built from current main send `facts.runtimes` in the machine heartbeat. The deployed Projects server rejects the key, so the daemon's command channel fails and remote launches never start.

## Steps to reproduce
1. On a machine, build agent tools from `origin/main` (`pnpm agent-tools:build` in `/root/wt/agent-tools-main`) and restart the daemon.
2. From another machine run `eight76 delegate … --on <that machine>`.

## Expected behaviour
The heartbeat is accepted; the launch command is delivered and the worker starts.

## Actual behaviour (2026-12-20, powerhouse)
- Daemon log: `command channel: Machine heartbeat: Invalid facts.runtimes: Unrecognized key: "runtimes"` on every heartbeat.
- Remote delegate results stay `DEPENDENCY_PENDING: waiting for powerhouse daemon to accept command dcmd_…` and end `startup_failed reason=none report=none`.
- Local delegate on the machine fails with `Failed to start delegation on daemon: Machine heartbeat: Invalid facts.runtimes …`.
- Builds 5c88a62bb (main, #488) and bb7c8de90 (#468) send the key; 8b3cb440a does not.

## Impact
Any machine that updates its tools to main loses all launches. `startup_failed` gives no reason, so the cause is invisible to orchestrators.

## Environment
Projects Cloud as deployed 2026-12-20; daemon builds listed above.

## Workaround in place
powerhouse tools pinned at 8b3cb440a in `/root/wt/agent-tools-main` (detached HEAD). hz-main also runs 8b3cb440a.

## Acceptance criteria
- [ ] The next Projects release accepts `facts.runtimes` (release owner).
- [ ] Both machines return to tools built from main.
- [ ] `startup_failed` records the heartbeat or command-channel error as its reason.
- [ ] Server and client schema drift is caught before release (a contract test on the heartbeat payload).

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1073`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/11-machine-heartbeat-runtimes-field-rejected-by-the-d.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.

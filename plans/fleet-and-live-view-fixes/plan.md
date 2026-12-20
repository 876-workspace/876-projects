# Fleet, launch and live view fixes

Issues found on 2026-12-20 (35 in all) while running the Rex parity work with three orchestrators on hz-main and powerhouse. Each is one Brief, one branch and one pull request. Work them in this order; the live view group first, because the owner cannot see the fleet today.

Implementer: Claude Duet in the cloud, end to end, one Issue at a time. The orchestrator reviews, merges and updates 876 Projects.

| # | Issue | Title | Base | Brief |
| --- | --- | --- | --- | --- |
| 1 | PROJ-1080 | Claude Code orchestrators missing from the live view | `main` | `briefs/01-claude-code-orchestrators-missing-from-the-live-vi.md` |
| 2 | PROJ-1089 | Hook-started sessions have no harness | `main` | `briefs/02-hook-started-sessions-have-no-harness.md` |
| 3 | PROJ-1081 | Calling sessions left idle after each delegate call | `main` | `briefs/03-calling-sessions-left-idle-after-each-delegate-cal.md` |
| 4 | PROJ-1082 | Attempt numbers repeat and restart within one session | `main` | `briefs/04-attempt-numbers-repeat-and-restart-within-one-sess.md` |
| 5 | PROJ-1083 | Live view activity contradicts the session state | `main` | `briefs/05-live-view-activity-contradicts-the-session-state.md` |
| 6 | PROJ-1084 | Every session in a Run shows all of the Run's steps as planned | `main` | `briefs/06-every-session-in-a-run-shows-all-of-the-run-s-step.md` |
| 7 | PROJ-1085 | Same Claude Code session listed as several Executions | `main` | `briefs/07-same-claude-code-session-listed-as-several-executi.md` |
| 8 | PROJ-1087 | Delegated Claude workers start without the 876 MCP tools | `main` | `briefs/08-delegated-claude-workers-start-without-the-876-mcp.md` |
| 9 | PROJ-1088 | Orchestrators started in Rex not detected | `main` | `briefs/09-orchestrators-started-in-rex-not-detected.md` |
| 10 | PROJ-1086 | Live view as a compact orchestrator and worker tree | `main` | `briefs/10-live-view-as-a-compact-orchestrator-and-worker-tre.md` |
| 11 | PROJ-1073 | Machine heartbeat runtimes field rejected by the deployed Projects server | `main` | `briefs/11-machine-heartbeat-runtimes-field-rejected-by-the-d.md` |
| 12 | PROJ-1095 | delegate refuses a plan folder missing from the caller's checkout | `main` | `briefs/12-delegate-refuses-a-plan-folder-missing-from-the-ca.md` |
| 13 | PROJ-1104 | Failed worker leaves its worktree and branch behind | `main` | `briefs/13-failed-worker-leaves-its-worktree-and-branch-behin.md` |
| 14 | PROJ-1106 | New Claude installs need manual account setup before delegate accepts them | `main` | `briefs/14-new-claude-installs-need-manual-account-setup-befo.md` |
| 15 | PROJ-1098 | delegate --json output carries the whole usage snapshot | `main` | `briefs/15-delegate-json-output-carries-the-whole-usage-snaps.md` |
| 16 | PROJ-1099 | Agent tools on powerhouse never refresh while the main checkout is on a branch | `main` | `briefs/16-agent-tools-on-powerhouse-never-refresh-while-the-.md` |
| 17 | PROJ-1100 | Keep-alive pings an Antigravity model the account does not offer | `main` | `briefs/17-keep-alive-pings-an-antigravity-model-the-account-.md` |
| 18 | PROJ-1101 | Vercel AI Gateway key stored in plain text in profiles.json | `main` | `briefs/18-vercel-ai-gateway-key-stored-in-plain-text-in-prof.md` |
| 19 | PROJ-1103 | Projects MCP has no way to read an Execution or search Briefs | `main` | `briefs/19-projects-mcp-has-no-way-to-read-an-execution-or-se.md` |
| 20 | PROJ-1107 | Record check rejects descriptions that quote another agent's model | `main` | `briefs/20-record-check-rejects-descriptions-that-quote-anoth.md` |
| 21 | PROJ-1096 | One install's failed sign-in blocks the account on every machine | `main` | `briefs/21-one-install-s-failed-sign-in-blocks-the-account-on.md` |
| 22 | PROJ-1105 | Same account listed twice in fleet status | `main` | `briefs/22-same-account-listed-twice-in-fleet-status.md` |
| 23 | PROJ-1097 | Codex usage readings disagree within an hour | `main` | `briefs/23-codex-usage-readings-disagree-within-an-hour.md` |
| 24 | PROJ-1094 | Daemon memory-short launch test fails on the Rex stack | `feat/rex-max-runtime` | `briefs/24-daemon-memory-short-launch-test-fails-on-the-rex-s.md` |
| 25 | PROJ-1091 | T3 workers launch without their delegation token | `feat/t3-launch-path` | `briefs/25-t3-workers-launch-without-their-delegation-token.md` |
| 26 | PROJ-1108 | Rex terminal output stream for the forwarder | `feat/rex-report-output-usage` | `briefs/26-rex-terminal-output-stream-for-the-forwarder.md` |
| 27 | PROJ-1110 | Orchestrator session bound to another orchestrator's Issue | `main` | `briefs/27-orchestrator-session-bound-to-another-orchestrator.md` |
| 28 | PROJ-1113 | Startup failures recorded without a reason | `main` | `briefs/28-startup-failures-recorded-without-a-reason.md` |
| 29 | PROJ-1111 | Deleted machine still listed in the fleet | `main` | `briefs/29-deleted-machine-still-listed-in-the-fleet.md` |
| 30 | PROJ-1112 | Worker prompts passed on the command line | `main` | `briefs/30-worker-prompts-passed-on-the-command-line.md` |
| 31 | PROJ-1114 | Fleet board shows every claim with status unknown | `main` | `briefs/31-fleet-board-shows-every-claim-with-status-unknown.md` |
| 32 | PROJ-1115 | Daemon and fleet board disagree on worker slots | `main` | `briefs/32-daemon-and-fleet-board-disagree-on-worker-slots.md` |
| 33 | PROJ-1116 | Plan import times out on the first request | `main` | `briefs/33-plan-import-times-out-on-the-first-request.md` |
| 34 | PROJ-1120 | Worker checks miss tests for code the worker changed | `main` | `briefs/34-worker-checks-miss-tests-for-code-the-worker-chang.md` |
| 35 | PROJ-1119 | Codex sign-in shared across machines gets revoked | `main` | `briefs/35-codex-sign-in-shared-across-machines-gets-revoked.md` |

## Groups
- Live view (1 to 10): orchestrators, harness, calling sessions, attempts, activity, steps, duplicates, MCP on new installs, Rex-started orchestrators, then the compact tree (PROJ-1086) which depends on 1, 2 and 7.
- Machines, tools and launching (11 to 20).
- Accounts and usage (21 to 23).
- Rex stack follow-ups (24 to 26): based on open Rex PRs, pull requests go into those branches.
- Added later the same day (27 to 35): session binding, startup reasons, retired machines, prompts off the command line, claims, slot counts, plan import timeout, changed-file checks, per-machine Codex sign-in.

## Notes
- PROJ-1073 needs a server change; the deploy itself is done by the release owner, not here.
- PROJ-1101: the owner rotates the key; the code part is reading secrets from an env file and refusing literal secrets in profiles.

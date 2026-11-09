# Chunks: implement with Gemini, review with Sonnet

From Phase 05 on, each phase brief is split into chunks small enough for Gemini 3.8 Flash (High). The briefs stay the source of truth; a chunk only says **which sections of its brief** to implement, which files it owns, and when it is done.

## Flow per chunk

1. **Implement** — Gemini (`agy` or `agy2`, model `gemini-3.8-flash-high`) gets the implement prompt below. It writes `reports/<chunk>-report.md`.
2. **Review and fix** — Sonnet (`claude` or `claude2`, model `sonnet`, effort medium) gets the review prompt. It checks the diff against the chunk and the brief sections, fixes defects, runs the tests, and appends `## Sonnet review` to the same report.
3. **Accept** — the orchestrator runs the chunk's tests, skims the diff, and commits after the **last chunk of the phase** (one commit per phase; earlier chunks of the phase stay uncommitted).

Run chunks of one phase in order (each depends on the previous). Never run two writers in the tree at once.

## Implement prompt (Gemini)

```
Implement one chunk of a plan in /root/projects/876-projects (branch feature/agent-delegation).
Never commit, push, switch branches, stash or reset.
Read plans/agent-delegation/briefs/00-shared-rules.md, then plans/agent-delegation/chunks/<CHUNK>.md,
then ONLY the sections of the parent brief that the chunk names. Implement exactly that chunk; do not start
the next chunk. Do not duplicate logic: reuse existing functions. Do not add optional calls (fn?.()) to
survive test mocks; fix the mocks. Copy agent-facing text verbatim from plans/agent-delegation/guidance/.
Run the chunk's tests. Before you stop for any reason, write plans/agent-delegation/reports/<CHUNK>-report.md
using the report template in the shared rules.
```

Command (from `/root/projects/876-projects`): `agy --dangerously-skip-permissions --model gemini-3.8-flash-high -p "<prompt>"` (or `HOME=/root/agy2-home agy …` for agy2).

## Review prompt (Sonnet)

```
Review and fix one chunk in /root/projects/876-projects (branch feature/agent-delegation).
Never commit, push, switch branches, stash or reset.
Read plans/agent-delegation/briefs/00-shared-rules.md, plans/agent-delegation/chunks/<CHUNK>.md, the parent
brief sections it names, and plans/agent-delegation/reports/<CHUNK>-report.md. Then read the uncommitted diff
of the chunk's files (git diff; earlier chunks of the same phase may also be uncommitted, review only this
chunk's part). Check: every "Done when" item is really done; behaviour matches the brief; no duplicated logic,
no dead code, no fn?.() mock workarounds, no aliases or compatibility shims, no unrequested behaviour changes,
no edits outside the chunk's files without reason; agent-facing text matches plans/agent-delegation/guidance/;
tests cover the new behaviour. Fix what is wrong. Run the chunk's tests (and the MCP/CLI typecheck when those
packages changed). Append "## Sonnet review" to the report: verdict (accepted / accepted with fixes / needs
rework), each fix, each check as command, result, observed or not run.
```

Command: `IS_SANDBOX=1 claude --dangerously-skip-permissions --model sonnet --effort medium -p "<prompt>"` (or with `CLAUDE_CONFIG_DIR=$HOME/.claude-account2` for claude2).

## Chunk index

| Chunk | Parent brief sections            | Summary                                                                                    |
| ----- | -------------------------------- | ------------------------------------------------------------------------------------------ |
| `05a` | 05 §A.1–A.2                      | Delegations API and the delegate status shape                                              |
| `05b` | 05 §A.3–A.4                      | Route health table and endpoints; routing policy `profilesByRole`; `route_health_list`     |
| `05c` | 05 §B, §C, §D (parsing only)     | Launch profiles, `eight76 profiles`, preflight, quota reset parsing                        |
| `05d` | 05 §D (suspension, fallback), §E | Daemon `startDelegation`: token, telemetry, prompt, launch, route suspension, one fallback |
| `05e` | 05 §F, §G                        | MCP `delegate*` tools, CLI `eight76 delegate`, docs                                        |
| `06a` | 06 §A                            | `ExecutionNotice` model, producers, endpoints, SDK                                         |
| `06b` | 06 §B, §D                        | MCP notice appender, status text, daemon notice methods                                    |
| `06c` | 06 §C                            | Claude Code hook injection (PostToolUse, UserPromptSubmit, Stop); harness coverage table   |
| `07a` | 07 §A                            | Install the guidance texts                                                                 |
| `07b` | 07 §B, §C                        | Default tool profiles, docs, AGENTS.md, scripts                                            |
| `08a` | 08 CLI                           | Remove `agent run`/dispatch/supervisor from the CLI                                        |
| `08b` | 08 MCP, SDK                      | Remove old delegation MCP tools, `orchestration_status`, SDK methods                       |
| `08c` | 08 API, Web, Docs                | Remove old API routes/services; docs and scripts sweep                                     |
| `09a` | 09 §A                            | Runtime capabilities contract and enforcement                                              |
| `09b` | 09 §B, §C, §D                    | Capability-gated transcript upload, resume, command-channel client, Cloud spec             |
| `10a` | 10 Part 1                        | T3 Code verification spike (no product code)                                               |
| `10b` | 10 Part 2                        | T3 runtime adapter (only if 10a says feasible)                                             |
| `11a` | 11 §A, §B rows 1–10              | Fake harness kit and the first ten replay tests                                            |
| `11b` | 11 §B rows 11–19, §C             | Remaining replay tests and the smoke checklist                                             |

# Runbook: preferences and planning records

Every delegated run has a runbook (D17). This one says who runs which brief on which model, in what order, what may run in parallel, how each worker is launched, how the orchestrator reviews and commits, and where the run stands.

## 1. Workers and models

| Who                                     | Harness / account                 | Model / effort              | Takes                                                                                  | Launched by            |
| --------------------------------------- | --------------------------------- | --------------------------- | -------------------------------------------------------------------------------------- | ---------------------- |
| Implementer                             | `agy` / **agy2**                  | `gemini-3.8-flash-high`     | Child briefs marked Gemini (S and M)                                                   | **the user, manually** |
| Critical implementer and critical fixer | Claude Code subagent (Agent tool) | `sonnet`, effort **medium** | Child briefs marked Sonnet; fixes the orchestrator rates critical                      | the orchestrator       |
| Fixer                                   | `agy` / **agy** (default HOME)    | `gemini-3.8-flash-high`     | Non-critical fixes, as a continuation of the same brief (spreads quota away from agy2) | the orchestrator       |
| Orchestrator                            | Claude Code                       | Opus 5.5, high              | All agent-facing text, child briefs for Waves 2–3, reviews, commits                    | the user               |

Sonnet briefs in Wave 1: **01c** (authorization), **02b** (edition boundary), **04a** (data migration with backfill).

## 2. Order and parallel work

One writer per working tree at a time. Run the briefs of a wave in this order; each starts only after the previous one is **accepted** (§4).

**Wave 1** (child briefs written):

| Order | Brief | Worker                                    | May run in parallel with                                                                                         |
| ----- | ----- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 1     | 01a   | Gemini                                    | 13 is not ready yet                                                                                              |
| 2     | 01b   | Gemini                                    | —                                                                                                                |
| 3     | 01c   | Sonnet                                    | **03a** (file-disjoint: 01c is API/preferences; 03a is SDK contracts)                                            |
| 4     | 01d   | Gemini                                    | —                                                                                                                |
| 5     | 02a   | Gemini                                    | —                                                                                                                |
| 6     | 02b   | Sonnet                                    | —                                                                                                                |
| 7     | 02c   | Gemini                                    | —                                                                                                                |
| 8     | 03a   | Gemini                                    | 01c (see above), or here if not run earlier                                                                      |
| 9     | 03b   | Gemini                                    | —                                                                                                                |
| 10    | 03c   | Gemini                                    | —                                                                                                                |
| 11    | 04a   | Sonnet                                    | —                                                                                                                |
| 12    | 04b   | Gemini                                    | —                                                                                                                |
| 13    | 04c   | Gemini                                    | —                                                                                                                |
| 14    | 04d   | Gemini                                    | —                                                                                                                |
| 15    | 04e   | Gemini                                    | —                                                                                                                |
| 16    | 14a   | Gemini                                    | —                                                                                                                |
| —     | 13a–c | orchestrator (13a pin), Gemini (13b, 13c) | **Any Community brief**: separate repository `/root/projects/876`. Starts after Phase 02 is accepted and pushed. |

**Wave 2** (child briefs written; run in this order, one writer at a time):

| Order | Brief | Worker | Notes |
| ----- | ----- | ------ | ----- |
| 1 | 09a | Gemini | |
| 2 | 09b | Gemini | |
| 3 | 09c | Gemini | |
| 4 | 05a | Gemini | |
| 5 | 05b | Gemini | |
| 6 | 05c | Gemini | |
| 7 | 06a | Gemini | |
| 8 | 06b | **Sonnet** | enforcement across API and daemon |
| 9 | 06c | Gemini | orchestrator then runs one real `codex exec` child to confirm `goal: created` |
| 10 | 07a | Gemini | |
| 11 | 07b | Gemini | |
| 12 | 07c | Gemini | orchestrator then imports a copy of `plans/agent-delegation` into a scratch project |
| 13 | 11 | Gemini | single brief |

**Wave 3**:

| Order | Brief | Worker | Notes |
| ----- | ----- | ------ | ----- |
| 1 | 08a | **Sonnet** | dedupe and money math |
| 2 | 08b | Gemini | |
| 3 | 08c | Gemini | |
| 4 | 10a | Gemini | |
| 5 | 10b | Gemini | |
| 6 | 16a | Gemini | |
| 7 | 16b | Gemini | |
| 8 | 16c | Gemini | monorepo half after an orchestrator pin bump (as 13a) |
| 9 | 12a | Gemini | |
| 10 | 12b | **Sonnet** | shared Markdown renderer |
| 11 | 12c | Gemini | |
| 12 | 15 | orchestrator | docs, install check, final report, Cloud follow-up spec |

**Wave 4** (Phase 17, D19; child briefs written by the orchestrator right before the wave): 17a → 17b → 17c → 17d → 17e → 17f → 17g → 17h → 17j → 17k → 17i, all Gemini on any agy account, one writer at a time. Reviews of each use the findings format in §4.

Sonnet briefs overall: 01c, 02b, 04a, 06b, 08a, 12b.

## 3. Launch

All commands run from `/root/projects/876-projects`, except Phase 13 (`/root/projects/876`). Before launching any worker: `touch cli/dist/*.js mcp/dist/index.js` (prevents an OOM self-rebuild, see `EDITIONS-STATUS-2026-11-08.md`).

**agy2 (user):**

```bash
HOME=/root/agy2-home agy --dangerously-skip-permissions --model gemini-3.8-flash-high -p "$(cat <<'EOF'
Implement one brief in /root/projects/876-projects (branch feature/preferences-and-planning-records).
Never commit, push, switch branches, stash or reset.
Read plans/preferences-and-planning-records/briefs/00-shared-rules.md, then
plans/preferences-and-planning-records/briefs/<BRIEF>.md, and only the files and sections it names.
Implement exactly that brief; do not start the next one. Reuse the functions it names; do not duplicate
logic; never make calls optional (fn?.()) to get past a test mock. Copy agent-facing text exactly from
plans/preferences-and-planning-records/guidance/. Run the brief's tests.
Before you stop for any reason, write plans/preferences-and-planning-records/reports/<BRIEF>-report.md
using the template in the shared rules, including the YAML front matter.
EOF
)"
```

**Sonnet subagent (orchestrator)**: Agent tool, fresh (not a fork), `model: sonnet`, `effort: medium`. Prompt: the same text as above with `<BRIEF>` filled in. For a fix, add one paragraph: "This is a continuation (attempt N). Read the existing report and its Orchestrator review, which lists what to fix; fix only that, then update the report." Pass nothing else (memory rule: minimal context).

**agy fixer (orchestrator)**: the agy2 command without `HOME=/root/agy2-home`, run in the background, with the continuation paragraph added.

**Phase 13 (monorepo)**: same prompts with `/root/projects/876` and branch `feat/projects-model-guidance`. Brief 13 says how the branch is created.

## 4. Review, fix, accept, commit

For every report (the watcher in §6 announces it):

1. Read the report. Run `git status` and `git diff --stat`, then read the diff of the brief's scope. Check for edits outside scope. Do not read worker logs or transcripts.
2. Check agent-facing text against `guidance/` character for character. Any invented instruction text is a defect.
3. Run the brief's "Done when" commands yourself (host limits in shared rules §4), **and the whole test suite of every package whose files the brief touched** (for example the full `mcp` suite and the delivery module of `apps/api`), not only the brief's own tests: briefs have broken existing tests elsewhere (stale tool counts, changed errors). Record each as command, result, observed / not run.
4. Defects:
   - small → fix them yourself;
   - non-critical but not small → agy fixer continuation;
   - critical (security, edition boundary, data, wrong contract) → Sonnet subagent continuation.
5. **One review only**: the orchestrator reviews once. Do not run a second review pass by another model. Record every defect as a finding **before** any fix is delegated. Fixes are delegated to Gemini (any agy account) only against a recorded finding and its required fix; a Sonnet subagent takes a fix only for a critical finding. Append to the report:

```markdown
## Orchestrator review (attempt N)

Verdict: accepted | accepted with fixes | needs continuation
### Findings
F01 — title · severity (critical|major|minor|suggestion) · category · cause (implementation|brief_ambiguity|environment|preexisting|review_error|unknown)
Evidence: file:line or command. Required fix: …
### Corrections
C01 — addresses F01 · worker (harness/model/effort) · status planned|done|verified
Fixes: …
Checks: command — result — observed
Notes for later briefs: …
```

6. Update §5 below (status, verdict).
7. **Commit when a phase's last child brief is accepted**: one commit per phase containing exactly that phase's files, its reports and any plan or runbook edits. Stage by explicit paths from the reports, never `git add -A`. Check shared files for the next brief's edits before staging. Message: `<type>(<scope>): <summary> (phase NN)`. No AI attribution lines. **Push** the branch right after (user rule). Only the phase in progress stays uncommitted.
8. Restart the watcher and tell the user which brief to launch next (one short message).

## 5. Status

| Brief | Worker                                       | Attempt | Started (UTC) | Ended (UTC) | Verdict                                                  | Commit          |
| ----- | -------------------------------------------- | ------- | ------------- | ----------- | -------------------------------------------------------- | --------------- |
| 00    | orchestrator (claude-code / Opus 5.5 / high) | 1       | 2026-11-09    | 2026-11-09  | complete (see `reports/00-orchestrator-setup-report.md`) | phase 00 commit |
| 01a   | agy2                                         | 1       | 2026-11-09 16:02 | 2026-11-09 16:05 | accepted                                           | phase 01 commit |
| 01b   | agy2 | 1 | 2026-11-09 16:17 | 2026-11-09 16:26 | accepted | phase commit |
| 01c   | Sonnet                                       |         |               |             |                                                          |                 |
| 01d   | agy2                                         |         |               |             |                                                          |                 |
| 02a   | agy2                                         |         |               |             |                                                          |                 |
| 02b   | Sonnet                                       |         |               |             |                                                          |                 |
| 02c   | agy2                                         |         |               |             |                                                          |                 |
| 03a   | agy2 | 1 | 2026-11-09 16:17 | 2026-11-09 16:26 | accepted | phase commit |
| 03b   | agy2                                         |         |               |             |                                                          |                 |
| 03c   | agy2                                         |         |               |             |                                                          |                 |
| 04a   | Sonnet                                       |         |               |             |                                                          |                 |
| 04b   | agy2                                         |         |               |             |                                                          |                 |
| 04c   | agy2                                         |         |               |             |                                                          |                 |
| 04d   | agy2                                         |         |               |             |                                                          |                 |
| 04e   | agy2                                         |         |               |             |                                                          |                 |
| 13a   | orchestrator                                 |         |               |             |                                                          |                 |
| 13b   | agy2                                         |         |               |             |                                                          |                 |
| 13c   | agy2                                         |         |               |             |                                                          |                 |
| 14a   | agy2                                         |         |               |             |                                                          |                 |

| 09a | agy2 |  |  |  |  |  |
| 09b | agy2 |  |  |  |  |  |
| 09c | agy2 |  |  |  |  |  |
| 05a | agy2 |  |  |  |  |  |
| 05b | agy2 |  |  |  |  |  |
| 05c | agy2 |  |  |  |  |  |
| 06a | agy2 |  |  |  |  |  |
| 06b | Sonnet |  |  |  |  |  |
| 06c | agy2 |  |  |  |  |  |
| 07a | agy2 |  |  |  |  |  |
| 07b | agy2 |  |  |  |  |  |
| 07c | agy2 |  |  |  |  |  |
| 11 | agy2 |  |  |  |  |  |
| 08a | Sonnet |  |  |  |  |  |
| 08b | agy2 |  |  |  |  |  |
| 08c | agy2 |  |  |  |  |  |
| 10a | agy2 |  |  |  |  |  |
| 10b | agy2 |  |  |  |  |  |
| 16a | agy2 |  |  |  |  |  |
| 16b | agy2 |  |  |  |  |  |
| 16c | agy2 |  |  |  |  |  |
| 12a | agy2 |  |  |  |  |  |
| 12b | Sonnet |  |  |  |  |  |
| 12c | agy2 |  |  |  |  |  |
| 15 | orchestrator |  |  |  |  |  |

| 17a | agy |  |  |  |  |  |
| 17b | agy |  |  |  |  |  |
| 17c | agy |  |  |  |  |  |
| 17d | agy |  |  |  |  |  |
| 17e | agy |  |  |  |  |  |
| 17f | agy |  |  |  |  |  |
| 17g | agy |  |  |  |  |  |
| 17h | agy |  |  |  |  |  |
| 17j | agy |  |  |  |  |  |
| 17k | agy |  |  |  |  |  |
| 17i | agy |  |  |  |  |  |

Add one row per further attempt (fixes are new attempts on the same brief).

## 6. Watching for reports

The orchestrator keeps the watcher running in the background (Bash `run_in_background`) whenever a worker may be running:

```bash
plans/preferences-and-planning-records/tools/report-watch.sh watch
```

It exits with one line on the first actionable event:

- `REPORT READY <file>`: a new or changed `*-report.md`, after the report and tree have been quiet for 2 minutes;
- `IDLE`: the tree changed, then stayed unchanged for 20 minutes with no report, which means a silent exit.

Around a review:

1. `report-watch.sh review-start`, so your own edits are ignored;
2. review;
3. `report-watch.sh ack <report file>`;
4. `report-watch.sh review-end`;
5. restart `watch`.

State lives in `~/.local/state/preferences-planning-report-watch/` and survives sessions. Do not poll more often than every 10 minutes, and message the user only on a report, an exit, a stall or a failure (memory: worker check cadence). For Phase 13, run a second watcher with `REPO_DIR=/root/projects/876 REPORTS_DIR=/root/projects/876-projects/plans/preferences-and-planning-records/reports STATE_DIR=$HOME/.local/state/preferences-planning-report-watch-876`.

## 7. Records in 876 Projects (storage copy)

Not created yet. The next orchestrator session creates them once Wave 1's briefs are final (plan §18.4, §20): Goal, one Issue, Plan, PlanPhases 00–16, Decisions D01–D18, Run "Preferences and planning records", one Brief per phase and child brief. Record their ids here:

| Record | Id  |
| ------ | --- |

# Runbook: orchestrating the MCP tool surface run

For the orchestrator, whether that's this session or a follow-up. Planning was done 2026-11-16. Nothing is implemented yet.

> **Adjusted 2026-11-16 by the original orchestrator:** tools now carry display titles, and every result starts with an operation line (plan §9, `agent-text.md` §5.1, briefs 02a, 02b and 05). Phases 0–1 are unaffected. If Briefs 2a/2b/5 were already created in 876, update their bodies from the files.

## 1. Read first (in this order, nothing else)

1. `plan.md` (all of it).
2. `decisions/D01`–`D08` (one screen each).
3. `briefs/00-shared-rules.md`.
4. `guidance/agent-text.md` and `guidance/tools.json`. You own this text; workers install it verbatim.
5. Each phase brief when you prepare it.
6. `inventory.csv` when you review Phase 0.

## 2. Before anything

1. **Approval.** Given 2026-11-16: "yes all decisions accepted" (plan and D01–D08). Record these exact words with `authorization_record` (implement, fix, verify, document; prohibitions: no deploy, no migrations, no guidance publish without asking, no PR until every phase is done).
2. **Clean tree.** Done: the leftover release files went to `main` in PR #137 (2026-11-16).
3. **Branch.** `git fetch origin main && git switch -c feature/mcp-tool-surface origin/main`. The untracked `plans/mcp-tool-surface/` folder comes along. Commit it first: `docs(plans): plan the MCP tool surface run (phase 00)`.
4. **Fresh agent tools.** `eight76` currently warns its build is stale. Run `pnpm agent-tools:build` once on the new branch, before the first launch. It's the last build until Phase 6 (§9).
5. **Fleet check.** `eight76 fleet`: note what else is running, and keep the total at ≤ 3 workers on this host.

## 3. 876 records (the 876 way, before the first worker)

1. **Issue** in PROJ: "MCP exposes six tools instead of 229". Acceptance criteria are plan §2 items 1–7.
2. **Goal**: "Agents spend their context on work, not on 876's tool list". Attach the Issue.
3. **Plan folder import.** `eight76 plans import plans/mcp-tool-surface --project PROJ --issue <key> --dry-run`, then without `--dry-run`. This uploads the plan, decisions and briefs. Fill whatever the import doesn't create:
   - the goal plan (`plan_create` kind `goal-plan` from plan §1–§2 and §8, if import made an issue plan only);
   - Decisions D01–D08 on the Run.
4. **Run.** `runs_create` named "MCP tool surface" (pattern `parallel`, strategy `delegated`, branch `feature/mcp-tool-surface`), then `run_steps_create`: Phase 0, 1, 2a, 2b, 3a, 3b, 3c, 4a, 4b, 4c, 5, 6, 7.
5. **Briefs.** One per worker phase (0a, 1, 2a, 2b, 3a, 3b, 3c, 4a, 4b, 4c, 5), each with:
   - `stepId`;
   - `scopePaths` (the brief's **Owns**) and `forbiddenPaths` (its **Forbidden**);
   - `size` (front matter);
   - verification (the brief's commands);
   - body = the brief file's text plus "Read `plans/mcp-tool-surface/briefs/00-shared-rules.md` first."

   Write the ids into §7.

Every 876 call in this run uses the **installed** MCP's tools, which stay the legacy names until Phase 6 installs the new build (§9). Switch to the gateway tools (`agent-text.md` §7) only after Phase 6 step 3.

## 4. Who runs what

Claude usage is the scarce budget (the reason for this run). The orchestrator is Claude, and **no phase is delegated to Claude Opus**. Workers:

| Phase | Worker                                   | Why                                                    | Parallel with          |
| ----- | ---------------------------------------- | ------------------------------------------------------ | ---------------------- |
| 0a    | Codex `gpt-6.1-terra` medium             | Small, mechanical                                      | —                      |
| 0b    | Orchestrator                             | Needs logged-in harnesses                              | 0a                     |
| 1     | Codex `gpt-6.1-terra` medium             | Precise wiring in shared files                         | 3c                     |
| 2a    | Codex `gpt-6.1-terra` medium             | Design within a tight contract                         | 2b, 3c                 |
| 2b    | Codex `gpt-6.1-terra` medium             | Same                                                   | 2a, 3c                 |
| 3a    | Codex `gpt-6.1-terra` medium             | Deletions in core files                                | 3c                     |
| 3b    | agy Gemini 4 Hydrogen (XHigh), `/swarm`  | Wide, mechanical, splits by file                       | —                      |
| 3c    | Codex `gpt-6.1-terra` medium             | CLI only                                               | 1, 2a, 2b, 3a          |
| 4a    | agy Hydrogen (XHigh), `/swarm`           | Wide text sweep                                        | 4c, 5                  |
| 4b    | agy (second account `agy2`) Hydrogen (XHigh), `/swarm` | Docs sweep                               | 4a, 4c, 5 (count limit below) |
| 4c    | Codex `gpt-6.1-terra` medium             | Hook behaviour                                         | 4a, 4b, 5              |
| 5     | Codex `gpt-6.1-terra` medium             | Tests only                                             | 4a, 4b, 4c             |
| 6, 7  | Orchestrator                             | Host files, harness logins, PR                         | —                      |

- **Concurrency:** at most 3 workers at once on this host (7.6 GB). Wave 4 has four, so start 4a, 4c and 5, and start 4b when the first one finishes.
- **Escalation ladder** (per brief): terra medium → terra high (tell the user) → agy Hydrogen XHigh `/swarm` → Claude Sonnet high, only if the user agrees in this session. Never Opus.
- **If Codex is out of quota:** move Codex phases to agy Hydrogen XHigh `/swarm` (agy quota is free to use). Check first with `agy -p "/usage" --output-format json`.

## 5. Launching

Always through 876, so the Brief binds at launch:

```bash
# Codex
eight76 delegate --brief <briefId> --harness codex --model gpt-6.1-terra --effort medium \
  --cwd /root/projects/876-projects --scope '<owns glob>'… --forbid '<forbidden glob>'… \
  --max-runtime 5400000 --json

# agy (Hydrogen is always XHigh and starts with /swarm)
eight76 run --harness agy --model "Gemini 4 Hydrogen (XHigh)" --name <phase> \
  --cwd /root/projects/876-projects --brief <briefId> -- \
  "/swarm 876 brief: <briefId>. Call brief_context with this Brief first and follow it. Read plans/mcp-tool-surface/briefs/00-shared-rules.md, then plans/mcp-tool-surface/briefs/<file>. Split files between swarm workers with no overlaps."
```

- The Codex prompt `eight76 delegate` writes is enough. If you launch Codex by hand, use the same text without `/swarm`.
- Give each worker only its Brief, never this conversation.
- The prompt says "Call brief_context" for every phase: workers run against the installed (legacy) MCP until Phase 6.
- **Monitor** only through `delegation_status` / `delegation_wait`, `eight76 wait --any` in the background, the Execution Report, `git status` and `git diff`. Never read worker logs, transcripts or output files (user rule).

## 6. Order

```
0a ∥ 0b ─► review, commit phase 00
1 (∥ 3c starts here) ─► review, commit phase 01
2a ∥ 2b ─► wire 2b into gateway/index.ts, run flow.test.ts ─► commit phase 02
3a ─► 3b ─► full mcp suite green ─► commit phase 03 (3a+3b), commit 3c when its review passes
4a ∥ 4c ∥ 5, then 4b ─► fix Defects from 5 (follow-up Brief to the owning phase's worker) ─► commit phase 04, phase 05
6 ─► gate ─► 7
```

Commits use the form `<type>(<scope>): <summary> (phase NN)`, e.g. `feat(mcp): capture every tool as an operation (phase 01)`. No AI attribution lines.

## 7. Status and record ids

| Phase | Brief id | Worker / route | Execution id | Status    | Commit |
| ----- | -------- | -------------- | ------------ | --------- | ------ |
| 0a    |          |                |              | done | 80f47bde |
| 0b    | —        | orchestrator   | —            | done | 1e42e5f3 |
| 1     |          |                |              | done | 15be24da |
| 2a    |          |                |              | done | fd98fb42 |
| 2b    |          |                |              | done | fd98fb42 |
| 3a    |          |                |              | done | 5433f881 |
| 3b    |          |                |              | done | 5433f881 |
| 3c    |          |                |              | done | 5025bd7f |
| 4a    |          |                |              | done | d5188a71 |
| 4b    |          |                |              | done | 9a61378b |
| 4c    |          |                |              | done | d5188a71 |
| 5     |          |                |              | done (5b fixes 6f34c269) | 3521957a |
| 6     | —        | orchestrator   | —            | measured, gate met with Codex exception (6a, agy Hydrogen) | 17141004 |
| 7     | —        | orchestrator   | —            | PR opened | — |

Issue: PROJ-243 · Run: imprun_b3c3042cb48142c48d88e285a70eaab5 · Briefs 5b, 6a, docs: impbrf_4209f1b8…, impbrf_2360a4ab…, impbrf_1ea63f70…

## 8. Review protocol (every worker)

1. Read its Execution Report (`execution_report_get`).
2. `git status` and `git diff`: only its **Owns** paths changed. Anything else, revert that file with the worker's agreement (follow-up Brief), never silently.
3. Re-run the brief's verification commands yourself. Record them as observed.
4. Check verbatim text: tool definitions against `guidance/tools.json` (2a and 2b have a deep-equal test), and messages against `agent-text.md` §5. Fill every `TODO(guidance)` yourself, in `agent-text.md` first and then in code.
5. Commit in logical commits. Fixes go back as a follow-up Brief (`lineageKind: follow-up`) to the same route. After two failed attempts, fix it yourself if it's small, or escalate per §4.
6. Update §7.

## 9. Install safety

- Don't run `scripts/agent-tools/install.sh` while any worker is running (it replaces the MCP binary under them). Phase 6 step 2 checks this.
- The wrapper `/root/.local/bin/876-projects-mcp` runs `mcp/dist/index.js` **from this checkout**. Any `pnpm agent-tools:build` or `pnpm --dir mcp build` on the branch therefore changes the live MCP for every session on the host. So nobody builds `mcp/dist` between §2 step 4 and Phase 6 step 3. Workers measure from source (`measure-mcp-surface.mjs --source`).
- Until Phase 6 the installed MCP is the old one. Workers use legacy tool names (`brief_context`, `execution_report_submit`) throughout, which is correct for the installed build.
- After install, the live guidance artifacts on the API still use legacy names until the next API deploy or a manual publish (Phase 7 step 4). **Before installing, ask the user** which: publish the new guidance now (production write) or accept stale guidance text until the final deploy. `projects_context` serves the live artifact when it exists, so stale text would name tools that no longer exist.

## 10. Stop and ask the user when

- a Decision has to change, or a budget in D07 would be raised;
- Phase 0 finds an operator tool that guidance requires agents to call (D06 boundary);
- Phase 5 reports a Defect in authorization;
- a brief needs a file another running phase owns;
- installing would interrupt running workers;
- any production write: guidance publish, deploy, migration.

# Phase 6a verification report: whole-repo checks, measurements, scenarios, and gateway fixes

Branch: `feature/mcp-tool-surface` (HEAD `67bdc32c`).
Scope: `plans/mcp-tool-surface/briefs/06a-measure-and-scenarios.md`, `plans/mcp-tool-surface/briefs/06-build-install-verify.md` (Steps 1, 5, 6, 7), and `plans/mcp-tool-surface/plan.md` §2.
No `pnpm agent-tools:build`, `pnpm --dir mcp build`, `pnpm --dir cli build`, `scripts/agent-tools/install.sh`, `pnpm install`, `git commit`, or production deployment was executed by this swarm.

## Outcome

**Partial pass with written exceptions and concrete blockers.**

- **MCP surface & code budget (`plan.md` §2 targets 1–6):** Met and verified by tests (`mcp`: 98 files / 942 tests passing; `sdk`: 219 files / 2,180 tests passing; `pnpm check:instructions` passing) and by `measure-mcp-surface.mjs` (`6` tools, `6,107` chars `name+desc+input`, `0` chars `outputSchema`, `1,625` chars `instructions`).
- **Two Phase 6a code gaps closed:**
  1. Added `workflow: 'Multi-step operations you run with projects_workflow'` to `RESOURCE_SUMMARIES` in `mcp/src/gateway/summaries.ts` with a unit test in `mcp/src/gateway/summaries.test.ts`.
  2. Enforced an `8,000`-char total cap (`MAX_CONTEXT_CHARS`) for default (`view !== 'detail'`) `projects_context` results in `mcp/src/gateway/context.ts` with unit tests in `mcp/src/gateway/context.test.ts` (5-section `paths`, 6-section `include` with `handoff`, appended notices, short-section preservation, single-line overflow guard, and uncapped `view: 'detail'`).
- **Step 1 whole-repo blockers:**
  - Branch regression in `sdk/src/doc-generators.ts:126` (from `9a61378b`): `'mcp-operation'` is passed to `fingerprintJsonContract(...)` without being present in `FINGERPRINT_TYPES` (`sdk/src/fingerprints.ts`), failing `sdk` and `typecheck:all`.
  - Untouched/pre-existing failures outside branch changes: 2 `cli` daemon/worktree integration tests, `sdk/src/resources/reviews.test.ts:83` (`TS2739`), 27 root `tsc` errors across 14 untouched feature files, and 276 `apps/api` `tsc` errors (mostly pre-existing plus `sdk/src/doc-generators.ts:126`).
- **Step 5 & 6 harness gaps:**
  - `plans/mcp-tool-surface/reports/00b-harness-baseline.md` does not exist, so local CLI "before" baselines are missing for Claude Code `/context`, `agy`, and `Codex`.
  - `Codex` (`gpt-6.1-terra`) measurements and scenarios are `not-run` because weekly quota is exhausted until `2026-11-20T19:51Z` (`exit 75`).
  - `Grok` (`grok-4.7`) and `agy` (`Gemini 4 Hydrogen (XHigh)`) completed Read-only (`S3`) cleanly and reached `S1`/`S2` gateway operations with `0` write invalid-input retries (`2` read invalid-input retries, `0.36` per 5 writes total — Step 7 gate met), but live `S1`/`S2` completion was blocked by live Vercel API `docs.check` 400 (`executionId` active) and daemon 2s RPC timeout / API machine enrollment errors.

## What changed

- `mcp/src/gateway/summaries.ts`: added `workflow: 'Multi-step operations you run with projects_workflow'` in alphabetical order between `work_item_type` and `workflow_state`.
- `mcp/src/gateway/summaries.test.ts`: added assertion verifying `resourceSummary('workflow')` returns `'Multi-step operations you run with projects_workflow'`.
- `mcp/src/gateway/context.ts`: added `MAX_CONTEXT_CHARS = 8000`, `trimWithinCap`, `distributeBudget`, and `capSectionTexts` to enforce the `<= 8,000` char total cap on default (`!detail`) `projects_context` results while keeping `contextFirstLine`, headings, and appended blocks valid and keeping `structuredContent[section].text` synchronized with `content[0].text`.
- `mcp/src/gateway/context.test.ts`: added tests proving default `projects_context` stays `<= 8,000` chars (`textOf` and `allText`) when 5 sections (`paths`) or 6 sections (`include` with `handoff`) fill their section caps, when appended notices are present, when short and full sections mix, and on single-line inputs without newlines, while `view: 'detail'` stays uncapped.
- `plans/mcp-tool-surface/reports/06-verification.md`: this report.

## Decisions made

1. **8,000-char total cap in `mcp/src/gateway/context.ts`:**
   - First trims each section to `SECTION_CAPS[name]` (`assignment: 3000`, `project: 1200`, `run: 1200`, `guidance: 2000`, `docs: 1500`, `handoff: 1500`) via `trimWithinCap`. `trimWithinCap` delegates to `trimToCap` and guards against `trimToCap`'s +1 overshoot when a single line exactly fills `cap - TRIMMED_SUFFIX.length` (since `trimToCap` omits the newline before `TRIMMED_SUFFIX`), falling back to `trimToCap(text, cap - 1)` when needed (or `text.slice(0, cap)` if `cap <= TRIMMED_SUFFIX.length + 1`).
   - Computes exact non-body character overhead: `firstLine.length + 2` (`\n\n`), per-section `## <Heading>\n` (`HEADINGS[name].length + 4`) and `\n\n` joiners (`(n - 1) * 2`), plus `block.text.length + 1` for each deduplicated appended text block. Remaining budget is `Math.max(0, 8000 - overhead)`.
   - If total capped body length exceeds `budget`, `distributeBudget` performs weighted water-filling using `SECTION_CAPS[name]` as weights (`Math.floor((weight * remaining) / weightSum)`): sections already within their proportional share remain untrimmed, and larger sections are trimmed once directly from their original `built.text` to their allocated cap.
   - Both `content[0].text` and `structuredContent[name].text` use the resulting `sectionTexts` array; `contextFirstLine`, all `## Heading` lines, and `appended` content blocks remain valid and intact. `view: 'detail'` bypasses all caps.
2. **`workflow` resource summary in `mcp/src/gateway/summaries.ts`:**
   - Added `workflow: 'Multi-step operations you run with projects_workflow'` verbatim in ASCII/alphabetical order (`work_item_type`, `workflow`, `workflow_state`, `workspace`), matching existing `plan_phase` / `planning_capability` ordering.
3. **Scenario harness selection (`06a-measure-and-scenarios.md`):**
   - `agy3` Claude Sonnet 5.5 had only `0.51%` (`1%`) 5h quota remaining (reset `2026-11-17T02:35:10Z`), so `agy` scenarios used `Gemini 4 Hydrogen (XHigh)` (`83%` 5h / `37%` weekly).
   - Because `Codex` quota is exhausted (`exit 75`) and `cli/src/harnesses/command.ts` gives `grok` empty `modelFlags`, Scenario 2 delegated its worker to `target: { harness: "agy", model: "gemini-4-hydrogen-xhigh" }`.
   - `Claude Code` scenarios were marked `not-run` per `06a` to preserve scarce Claude quota (`$0` `/context` was measured directly).

## `projects_context` <= 8,000 chars answer

**Before this fix, no:** default (`view !== 'detail'`) `projects_context` could exceed `8,000` characters. `SECTION_CAPS` in `mcp/src/gateway/context-sections.ts` sum to **`8,900`** chars across the 5 default sections when `paths` are passed (`3,000 + 1,200 + 1,200 + 2,000 + 1,500`) and **`10,400`** chars across all 6 sections when `include` contains `handoff` (`+ 1,500`), before adding `contextFirstLine`, `## Heading` lines, section separators, and appended notice blocks.

**After this fix, yes:** `mcp/src/gateway/context.ts` enforces `MAX_CONTEXT_CHARS = 8000` on default (`!detail`) results, verified by unit tests in `mcp/src/gateway/context.test.ts` (including 5-section `paths`, 6-section `include` with `handoff`, appended notices, and single-line inputs).

## Checks (`command -> result -> observed`)

### Scoped gateway & lint checks (after final edits)

| Command | Result | Observed |
|---|---|---|
| `git branch --show-current` | PASS | `exit 0`: `feature/mcp-tool-surface` |
| `pnpm --dir mcp exec vitest run src/gateway/context.test.ts src/gateway/summaries.test.ts` | PASS | `exit 0`: `Test Files 2 passed (2)`, `Tests 14 passed (14)`, `12.36s` |
| `pnpm --dir mcp typecheck` | PASS | `exit 0`: `$ tsc --noEmit` |
| `pnpm --dir mcp exec eslint src/gateway/context.ts src/gateway/context.test.ts src/gateway/summaries.ts src/gateway/summaries.test.ts` | PASS | `exit 0`: 0 lint errors/warnings (only pre-existing Next.js `Pages directory cannot be found` notice) |

### Step 1 whole-repo checks (`eight76 heavy`, sequential)

| Command | Result | Observed |
|---|---|---|
| `eight76 heavy --class test -- pnpm --dir mcp test` | PASS | `exit 0`: `Test Files 98 passed (98)`, `Tests 942 passed (942)`, `135.45s` |
| `eight76 heavy --class test -- pnpm --dir cli test` | FAIL (pre-existing/untouched) | `exit 1`: `Test Files 2 failed \| 101 passed (103)`, `Tests 2 failed \| 1173 passed \| 1 skipped (1176)`, `79.32s`. Failures: `src/daemon/daemon.integration.test.ts:394` (`"warns when a launch shares a working tree"`, expected `["Another worker is active in..."]`, received `[]`) and `src/daemon/__tests__/fleet-acceptance.machine.integration.test.ts:249` (`"M2. after a phase is accepted..."`, `existsSync(worktree)` expected `false`, received `true`). `git log main..HEAD --stat -- cli/` confirmed branch did not touch `daemon.ts`, `cleanup.ts`, or either test file. |
| `eight76 heavy --class test -- pnpm --dir sdk test` | PASS | `exit 0`: `Test Files 219 passed (219)`, `Tests 2180 passed (2180)`, `60.20s` |
| `pnpm check:instructions` | PASS | `exit 0`: `Instruction hygiene passed: 54 rule files, 6 indexes, 0 local instruction files.` |
| `eight76 heavy --class check -- pnpm typecheck` | FAIL (OOM) | `exit 134`: root `typecheck` runs `typecheck:all` (`pnpm generate` + `sdk` + `.` + `apps/api` + `mcp` + `cli`); `sdk` hit default 2096 MB Node heap OOM. |
| `eight76 heavy --class check -- env NODE_OPTIONS=--max-old-space-size=3072 pnpm typecheck` | FAIL | `exit 2`: `pnpm generate` PASS; `sdk` (`@876/projects`) failed with 2 errors and halted `typecheck:all`: (1) **branch regression** `sdk/src/doc-generators.ts:126:33` (`TS2345`: `'mcp-operation'` not assignable to `FingerprintType`); (2) pre-existing (`354516e2`) `sdk/src/resources/reviews.test.ts:83:11` (`TS2739` missing `cause`, `attribution`, `evidence`). |
| `eight76 heavy --class check -- pnpm --dir mcp typecheck` | PASS | `exit 0` |
| `eight76 heavy --class check -- pnpm --dir cli typecheck` | PASS | `exit 0` |
| `eight76 heavy --class check -- env NODE_OPTIONS=--max-old-space-size=3072 pnpm exec tsc --noEmit` | FAIL (pre-existing) | `exit 2`: `Found 27 errors in 14 files` in `src/features/{guidance,projects/releases,reports}/` (branch only touched `src/features/docs/mobile-consumption.md` and a `.describe` string in `sdk/src/types/guidance.ts`). |
| `eight76 heavy --class check -- pnpm --dir apps/api typecheck` | FAIL (OOM) | `exit 134` at default 2096 MB heap; also `exit 134` at `--max-old-space-size=3072` (~3033 MB). |
| `NODE_OPTIONS=--max-old-space-size=4096` `apps/api` typecheck (`tsc --noEmit`) | FAIL | `exit 2`: `Found 276 errors in 61 files`, including `../../sdk/src/doc-generators.ts:126`. `apps/api/src/modules/docs/docs.catalog*.ts` added in `9a61378b` had 0 errors; remaining errors are pre-existing. |

### Step 5 & Step 6 measurement, quota, and cleanup checks

| Command | Result | Observed |
|---|---|---|
| `node scripts/agent-tools/measure-mcp-surface.mjs --json` | PASS | Built server (`2026-11-17 00:13:16 UTC`, `.build-revision`: `760633533f7d-dirty`): `6` tools, `6,107` `name+desc+input` chars (`6,187` w/ 80-char `title`s), `0` `outputSchema`, `1,625` instructions. |
| `node scripts/agent-tools/measure-mcp-surface.mjs --source --json` | PASS | Source server (re-verified after `gateway-coder` edits): identical JSON numbers to built output above. |
| `claude -p "/context" --model sonnet --effort low --no-session-persistence --output-format json` (+ `--strict-mcp-config` 876 ON vs all OFF) | PASS | `exit 0` (`$0` local command): 876-only ON `20.9k / 1m`, `MCP server instructions` `538`, `MCP tools (deferred)` `2.3k` (`2,338` summed); all MCP OFF `20.3k / 1m`. Default host config: `22.2k / 1m`, `MCP tools (deferred)` `4.1k` (`876-projects` 6-tool sum `2,610`). |
| `agy --model "Gemini 4 Hydrogen (XHigh)" -p "Reply OK." --output-format stream-json` (876 ON vs isolated `HOME` OFF) | PASS | ON: `12,165` input / `1,356` output / `13,521` total (`cache_read: 0`); OFF: `11,754` input / `533` output / `12,287` total (`cache_read: 0`); delta `+411` Turn-1 input tokens (`3.4%`). |
| `eight76 usage check --harness codex --account codex --model gpt-6.1-terra` | `not-run` (quota exhausted) | `exit 75`: `876-no-quota: gpt-6.1-terra` / `codex (codex, weekly) exhausted, resets 2026-11-20T19:51Z (in 3d19h)`. |
| `grok -m grok-4.7 --always-approve --output-format streaming-json -p "<prompt>"` (S3, S1, S2) | S3 PASS; S1/S2 PARTIAL | `0` write invalid-input retries across `13` writes (`0` read retries); S1/S2 stopped on live `docs.check` API 400 and daemon 2s RPC timeout. |
| `env -u PROJECTS_PARENT_SESSION agy --model "Gemini 4 Hydrogen (XHigh)" --output-format stream-json --print-timeout <180s\|240s\|300s> -p "<prompt>"` (S3, S1, S2) | S3 clean PASS; S3 bare/S1/S2 PARTIAL | `0` write invalid-input retries across `15` writes; `2` read invalid-input retries (`goal.list`/`run.list`), both recovered in 1 retry. |
| Sandbox cleanup verification (`ls plans/mcp-tool-surface/reports/scratch.md`, `git status --short`, `projects_read` `project.list`, `session.list`) | PASS | `scratch.md` deleted; 4 Briefs, 10 Issues (`SBOX-1`..`SBOX-10`), 2 Goals, and project `SBOX` (`prj_e4ca077b61414b77b6a8c45e4061b59f`) deleted (`deleted: true`); `project.list` shows original 18 projects; `session.list` (`state: "live"`) shows `0 record(s)`. |

## Step 5 measurements: before and after

### MCP surface (`00a` before vs Phase 6a after)

Before numbers are from `plans/mcp-tool-surface/reports/00a-inventory-report.md` (measured 2026-11-16 with `measure-mcp-surface.mjs`). After numbers are from `measure-mcp-surface.mjs` (`--json` and `--source --json`, identical output).

| Metric | Before (`full`, `00a`) | Before (`agent`, `00a`) | After (built & `--source`) | Reduction vs `full` | Reduction vs `agent` |
|---|---:|---:|---:|---:|---:|
| Tools | 229 | 59 | **6** | **97.4%** | **89.8%** |
| `name` chars | 3,904 | 884 | **93** | 97.6% | 89.5% |
| `description` chars | 38,201 | 11,098 | **1,201** | 96.9% | 89.2% |
| `inputSchema` chars | 216,826 | 71,607 | **4,813** | 97.8% | 93.3% |
| `name+desc+input` (`definitionChars`) | 258,931 | 83,589 | **6,107** *(6,187 w/ 80-char `title`s)* | **97.6%** | **92.7%** *(92.6%)* |
| `outputSchema` chars | 682,676 | 224,925 | **0** | **100.0%** | **100.0%** |
| `annotations` chars | 20,315 | 5,158 | **685** | 96.6% | 86.7% |
| `instructions` chars | 3,053 | 3,053 | **1,625** | 46.8% | 46.8% |

Other legacy profiles in `00a-inventory-report.md` (`name+desc+input` / `outputSchema` / `instructions`): `orchestrator` (156 tools: `189,141` / `464,133` / `6,503` — `96.8%` / `100.0%` / `75.0%` reduction), `reader` (128 tools: `88,467` / `416,131` / `963`), `minimal` (24 tools: `37,379` / `132,506` / `3,598`), `worker` (22 tools: `26,297` / `88,140` / `3,598` — `76.8%` / `100.0%` / `54.8%` reduction).

Per-tool breakdown after (`name` + `description` + `inputSchema` = `6,107` total chars):

| Tool | `name` chars | `description` chars | `inputSchema` chars | Total (`name+desc+input`) | `outputSchema` chars |
|---|---:|---:|---:|---:|---:|
| `projects_session` | 16 | 189 | 1,708 | **1,913** | 0 |
| `projects_write` | 14 | 235 | 1,001 | **1,250** | 0 |
| `projects_read` | 13 | 150 | 841 | **1,004** | 0 |
| `projects_context` | 16 | 274 | 592 | **882** | 0 |
| `projects_workflow` | 17 | 196 | 414 | **627** | 0 |
| `projects_describe` | 17 | 157 | 257 | **431** | 0 |
| **Total** | **93** | **1,201** | **4,813** | **6,107** | **0** |

### Harness token baselines (Phase 0b-style ON vs OFF)

`plans/mcp-tool-surface/reports/00b-harness-baseline.md` does not exist in the tree, git history (`git log --all --stat -- '*00b*' '*baseline*' '*harness*'`), or 876 reports on `PROJ-243`; therefore local Phase 0b "before" token numbers are `missing`.

| Harness | Before (`00b` / `plan.md` §1) | After (876 ON vs 876 OFF) | Delta / Reduction | Notes |
|---|---|---|---|---|
| **Claude Code (`/context`, `2.1.326`)** | Local `00b`: `missing` *(cloud screenshot `plan.md` §1.1: `121K` deferred for 229 tools)* | Strict 876-only ON: `20.9k / 1m`, `MCP server instructions: 538`, `MCP tools (deferred): 2.3k` (`2,338` sum: `340+179+385+712+249+473`) vs All OFF: `20.3k / 1m`. Default config (w/ `claude_ai_Claude_Docs`): `22.2k / 1m`, `MCP tools (deferred): 4.1k` (`2,610` for 876) | **~98.1%** vs `121K` cloud catalog (`~97.8%` in default config); vs local `00b`: `N/A` | `$0` local CLI `/context` (`--model sonnet --effort low`) |
| **agy (`1.5.9`, `Gemini 4 Hydrogen (XHigh)`, Turn 1)** | `missing` (`00b` not recorded) | **12,165** input tokens (ON) vs **11,754** input tokens (OFF, isolated `HOME`); `cache_read_tokens: 0` | **+411 Turn-1 input tokens** (`3.4%` overhead); before % `N/A` | Verified 1-turn probe (`12,201` in): `agy` exposes the 6 tools lazily via `call_mcp_tool` (`instructions.md` `1,625` B + per-tool JSONs under `~/.gemini/antigravity-cli/mcp/876-projects/`) |
| **Codex (`codex-cli 0.167.0`, `gpt-6.1-terra`, Turn 1)** | `missing` (`00b` not recorded) | **`not-run`** (ON & OFF skipped) | `N/A` | Weekly quota exhausted until `2026-11-20T19:51Z` (`exit 75`). `/root/.codex/config.toml` has `[mcp_servers."876-projects"] enabled = false`. Static `strings` check confirms `rmcp` parses `Tool.outputSchema`/`output_schema`; live forwarding unverified (`outputSchemaChars` is now `0`). |

## Step 6 scenarios and Step 7 retry gate

### Per-scenario results (sandbox `SBOX`, `prj_e4ca077b61414b77b6a8c45e4061b59f`)

| Harness | Scenario | Outcome | Total / MCP Calls | Writes (non-dryRun) | `projects_describe` | MCP Errors (detail) | Invalid-Input Retries (writes / all) | Tokens (Turn-1 in -> Total) |
|---|---|---|---:|---:|---:|---|---|---|
| **Grok (`grok-4.7`)** | S3 Read-only (`SBOX-2` + blocker `SBOX-1`) | **PASS** (`end_turn`, 8 turns) | 10 / 9 (`1` ctx, `4` read, `4` desc) | 0 | 4 | 0 | 0 / 0 | Turn-1: `8,044` in (`10,112` cache, `112` out); Total: `40,837` in + `162,304` cache + `1,172` out = `204,313` (`$0.1699`) |
| **Grok (`grok-4.7`)** | S1 Worker (`SBOX-3`, Brief `impbrf_df31...`) | **PARTIAL / STOPPED (~7.5m)** — created `scratch.md` + updated session `agex_00a9...`, then looped on `docs.check` API 400 | 103 / 8 (`1` ctx, `1` read, `2` desc, `1` sess, `3` wf incl. `1` dryRun) | 3 | 2 | 2 (`docs.check` API `projects/invalid-request` w/ active `executionId`) | 0 / 0 | Turn-1: `8,257` in (`10,112` cache, `245` out) |
| **Grok (`grok-4.7`)** | S2 Orchestrator (`SBOX-5..7`, `ms_3992...`, `impbrf_7c5d...` -> `agy`) | **PARTIAL / STOPPED (~10m)** — Goal + batch 2 Issues + Run + Brief + `delegate.start` (`agex_8e63...` queued, daemon 2s timeout) | 88 / 33 (`1` ctx, `9` read, `13` desc, `4` sess, `5` write, `1` wf) | 10 | 13 | 5 (`network/offline` missing guidance, `execution-not-found` on `brief.create` author `executionId`, `daemon-error` 2s RPC timeout, 2x API `invalid-request` on `session.update` w/ `workerExecutionIds`) | 0 / 0 | Turn-1: `8,237` in (`10,112` cache, `299` out) |
| **agy (`Gemini 4 Hydrogen XHigh`)** | S3 Read-only (bare prompt, inherited `PROJECTS_PARENT_SESSION`) | **TIMEOUT (180s)** — audited `AGENTS.md` presence + sessions before reading `SBOX-2` | 36 / 20 (`2` ctx, `10` read, `8` desc) | 0 | 8 | 1 (`project-not-found` on `session.list` `project: "SBOX"`) | 0 / 0 | Turn-1: `12,175` in (`616` out); Total: `59,572` in + `7,623` think + `9,638` out (`425,544` cache, `69,210` total) |
| **agy (`Gemini 4 Hydrogen XHigh`)** | S3 Read-only (clean `unset PROJECTS_PARENT_SESSION`, read-only framing) | **PASS** (`SUCCESS`, 136.5s) | 28 / 23 (`1` ctx, `14` read, `8` desc) | 0 | 8 | 0 | 0 / 0 | Turn-1: `12,289` in (`935` out); Total: `43,243` in + `5,780` think + `7,988` out (`213,678` cache, `51,231` total) |
| **agy (`Gemini 4 Hydrogen XHigh`)** | S1 Worker (`SBOX-8`, Brief `impbrf_9d36...`, `--print-timeout 240s`) | **PARTIAL (240s timeout)** — created `scratch.md`, updated session `agex_6b4b...`, hit `docs.check` API 400, timed out submitting partial `execution.report` | 40 / 30 (`2` ctx, `11` read, `10` desc, `2` sess, `5` wf) | 7 | 10 | 6 (`project-not-found` on `session.list`, `missing-caller-identity` on `execution_rollup`, 4x `docs.check` API `invalid-request`) | 0 / 0 | Turn-1: `12,520` in (`790` out); Total: `60,917` in + `8,955` think + `12,819` out (`473,398` cache, `73,736` total) |
| **agy (`Gemini 4 Hydrogen XHigh`)** | S2 Orchestrator (`SBOX-9..10`, `ms_3157...`, `impbrf_4d4f...` -> `agy`, `--print-timeout 300s`) | **PARTIAL (300s timeout)** — Goal + batch 2 Issues + Run + Brief + `dryRun` & live `delegate.start` (`agex_5d27...` queued, daemon 2s timeout) | 59 / 49 (`2` ctx, `24` read, `14` desc, `3` sess, `4` write, `2` wf incl. `1` dryRun) | 8 | 14 | 4 (`2` `validation/invalid-arguments` on **reads** `goal.list`/`run.list` w/ `filter.project` — fixed in 1 retry via first-error schema; `1` `project-not-found` on `session.list`; `1` `daemon-error` timeout) | 0 / 2 (reads only) | Turn-1: `12,503` in (`1,061` out); Total: `74,752` in + `13,288` think + `18,434` out (`710,705` cache, `93,186` total) |
| **Codex (`gpt-6.1-terra`)** | S1–S3 | **`not-run`** | — | — | — | Weekly quota exhausted until `2026-11-20T19:51Z` (`exit 75`) | — | — |
| **Claude Code** | S1–S3 | **`not-run`** | — | — | — | Skipped per brief `06a` to preserve scarce Claude budget (`$0` `/context` covered) | — | — |

### Step 7 invalid-input retry gate (`<= 1 per 5 writes`)

- **Write invalid-input retries:** Grok **`0 / 13`** writes (`0.00`), agy **`0 / 15`** writes (`0.00`) -> **`0 / 28` total writes (`0.00` per 5 writes)**.
- **All invalid-input schema errors (including reads):** `2` total across all 7 runs (both on `projects_read` `goal.list` / `run.list` using `filter.project` in Agy S2, both recovered immediately via D04's schema-in-first-error). Even counting read schema retries against writes: **`2 / 28 = 0.36` per 5 writes** (`0.67` per 5 writes in `agy` alone).
- **Gate verdict:** **MET (`<= 1 per 5 writes`)** — no follow-up schema-improvement Brief needed for gateway tool/input design.

## Plan §2 Gate (`plan.md` §2 targets 1–7)

| Target (`plan.md` §2) | Status | Observed Evidence |
|---|---|---|
| 1. **Exactly 6 MCP tools** for every caller, stable list for the whole connection | **MET** | `measure-mcp-surface.mjs` (`toolCount: 6`); `mcp/src/tool-surface-budget.test.ts` and `mcp/src/gateway/protocol.test.ts` (`tools/list is stable (D03)` across all principals/role & feature changes, `no tools/list_changed`) pass in `pnpm --dir mcp test` (98 files, 942 tests). |
| 2. **`<= 8,000` chars** of name + title + description + compact `inputSchema`; CI enforces (D07) | **MET** | `measure-mcp-surface.mjs` measures `6,107` `name+desc+input` chars (`6,187` w/ 80-char `title`s per `sizeOfTools` in `mcp/src/doctor.ts:58-72`) — **`97.6%`** less than `full` (`258,931`) and **`92.7%`** (`92.6%` w/ titles) less than `agent` (`83,589`). Enforced by `mcp/src/tool-surface-budget.test.ts:104-111` (`TOOL_SURFACE_BUDGET_CHARS = 8_000`), passing in `pnpm --dir mcp test`. |
| 3. **`<= 2,500` chars** of server instructions, no per-profile variants | **MET** | `measure-mcp-surface.mjs` measures **`1,625`** chars (`46.8%` reduction from `3,053`); enforced by `mcp/src/tool-surface-budget.test.ts:122-129` and `mcp/src/gateway/protocol.test.ts:243-248`, passing in `pnpm --dir mcp test`. |
| 4. **No `outputSchema`** on any tool; summary-first results; default `projects_context` `<= 8,000` chars | **MET** | `outputSchemaChars = 0` (`100.0%` reduction), enforced by `tool-surface-budget.test.ts:113-120` and `protocol.test.ts:239`; default `projects_context` `<= 8,000` chars now enforced in `mcp/src/gateway/context.ts` and tested in `mcp/src/gateway/context.test.ts`, passing in scoped `vitest` and full `pnpm --dir mcp test`. |
| 5. **Every operation stays reachable**; coverage test maps all `229` legacy names (0 unmapped) | **MET** | `mcp/src/tool-surface-budget.test.ts:231-254`, `mcp/src/operations/registry.test.ts:59-76` (`229` names in `mcp/src/__fixtures__/legacy-tools.json`), and `mcp/src/gateway/reachability.test.ts` all pass in `pnpm --dir mcp test`. |
| 6. **Authorization unchanged in strength** (`withToolAuthorization` etc. wrapped per operation) | **MET** | `mcp/src/gateway/security.test.ts` (all 5 routes + `36` `HIDDEN_FROM_DELEGATED`, worker scope/mixed batch, other org, revoked credential on all 6 tools, input-rejection before handlers, `confirm` checks, operator-only refusals, `projects_describe`, feature-off ops) passes in `pnpm --dir mcp test`. |
| 7. **Measured** in Claude Code `/context`, Codex, and agy before & after (`>= 90%` startup reduction in Codex & agy) | **EXCEPTION (partial)** | Claude Code `/context` (`2,338` deferred tokens 876-only / `2,610` default, `~98.1%` below `plan.md` §1.1 `121K` cloud catalog) and `agy` Turn-1 (`+411` input tokens ON vs OFF, `3.4%` overhead, lazy-loaded) were measured after. **Written exceptions:** (a) `00b-harness-baseline.md` is missing so exact local Phase 0b "before" percentages cannot be computed for Claude Code local CLI, `agy`, or `Codex`; (b) `Codex` `gpt-6.1-terra` is `not-run` due to weekly quota exhaustion until `2026-11-20T19:51Z`. |

## Not verified

- `Codex` (`gpt-6.1-terra`) Turn-1 ON vs OFF tokens, live `outputSchema` forwarding behavior, and Scenarios 1–3 (`quota exhausted until 2026-11-20T19:51Z`).
- `Claude Code` Scenarios 1–3 (skipped to preserve scarce Claude quota).
- End-to-end completion of live `S1` (`docs.check` workflow with active `executionId`) and `S2` (`delegate.start` worker completion) due to live API/daemon issues noted below.
- `06-build-install-verify.md` Steps 2–4: fleet-idle check before install, `pnpm agent-tools:build`, `scripts/agent-tools/install.sh`, `/root/.local/bin/876-projects-mcp` dropping `PROJECTS_MCP_PROFILE`, `eight76 doctor` reporting `tools: 6`, host `~/.claude/settings.json` / memory-file updates, and `eight76 mcp sync` (prohibited in Phase 6a while workers ran).
- Local Phase 0b "before" harness token baselines (`00b-harness-baseline.md` missing).

## Contradictions found

1. **Missing Phase 0b baseline report:** `06a-measure-and-scenarios.md` says "Before numbers are in `reports/00*`", but `plans/mcp-tool-surface/reports/00b-harness-baseline.md` does not exist in the checkout, git history, or 876 execution reports; only `00a-inventory-report.md` (tool-surface counts) and `plan.md` §1.1–1.2 exist.
2. **`mcp/dist` timestamp vs brief `06a`:** `06a` states `mcp/dist` was built `2026-11-16 18:42` without `6f34c269`'s fixes. `@measurer` (`#8`) observed `mcp/dist/index.js` dated `2026-11-17 00:13:16 UTC` (`.build-revision`: `760633533f7d-dirty`) already containing `6f34c269`'s fixes; subsequently at `01:29:37 UTC`, `mcp/dist/index.js` had timestamp `2026-11-17 00:47:34 UTC` (`.build-revision`: `67bdc32c5fe1-dirty`), though this swarm ran no build/install and Step 3 formal build+install verification remains pending.
3. **Branch TypeScript regression in `sdk/src/doc-generators.ts:126`:** Commit `9a61378b` calls `fingerprintJsonContract('mcp-operation', operation)`, but `'mcp-operation'` is absent from `FINGERPRINT_TYPES` in `sdk/src/fingerprints.ts`, breaking `pnpm --dir sdk typecheck` and halting root `pnpm typecheck` (`typecheck:all`).
4. **Live API / daemon issues discovered during scenarios:**
   - `docs.check` returned HTTP 400 `projects/invalid-request` on the live Vercel API whenever `executionId` was active; the same payload via `mcp-call.mjs` without an active `executionId` succeeded (`docs.check: done`).
   - `delegate.start` (`mcp/src/delegate-tools.ts:491`) calls `daemonClient.call('delegation.start', ...)` with the default `2000ms` timeout (`sdk/src/agent-daemon/client.ts:35`), and direct daemon socket probe hit `internal: Machine enrollment: Something went wrong. Please try again.` from the API.
   - `agy`/`agy3` quota constraint: `agy3` Claude Sonnet 5.5 had only `0.51%` (`1%`) 5h quota remaining, requiring `agy` `Gemini 4 Hydrogen (XHigh)` per `06a` fallback.

## TODO(guidance) list

None. `workflow: 'Multi-step operations you run with projects_workflow'` was provided verbatim by the Phase 6a brief/assignment, replacing the prior `TODO(guidance): resource summary` fallback for `workflow` in `mcp/src/gateway/summaries.ts`.

## What is left

1. Fix the branch TypeScript error in `sdk/src/doc-generators.ts:126` / `sdk/src/fingerprints.ts` (`'mcp-operation'` missing from `FINGERPRINT_TYPES`), then re-run `pnpm --dir sdk typecheck` and `pnpm typecheck`.
2. Triage/fix pre-existing failures outside branch changes if a green whole-repo check is required before merge (`cli` 2 daemon/worktree integration tests, `sdk/src/resources/reviews.test.ts:83`, root `tsc` 27 errors, `apps/api` pre-existing `tsc` errors).
3. Investigate live API/daemon scenario blockers (`docs.check` 400 when `executionId` is active; `delegate.start` 2s daemon RPC timeout / machine enrollment API error).
4. Execute `06-build-install-verify.md` Steps 2–4 once fleet is idle (`pnpm agent-tools:build`, `scripts/agent-tools/install.sh`, verify `/root/.local/bin/876-projects-mcp` and `eight76 doctor` `tools: 6`, host `~/.claude/settings.json` and memory updates, `eight76 mcp sync`).
5. Re-run Codex `gpt-6.1-terra` measurement (`outputSchema` + Turn-1 ON/OFF) and Scenarios 1–3 after `2026-11-20T19:51Z` when weekly quota resets.
6. Run Phase 7 (`07-handoff.md`: `docs.check`, 876 records, single PR into `main`).

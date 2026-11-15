# 00b import fix report

## 1. Result

**Partial.** CLI project keys now resolve through the paginated Projects list, and import failures print the API code and details. Import writes now identify their source file and operation; schema failures return `projects/plan-import-invalid` with field paths and numeric limits instead of reaching the generic HTTP validation handler. Regression checks pass. The original real-write failure remains unconfirmed: this sandbox denies Postgres connections and local HTTP listeners, and Docker access is denied. No throwaway database could be created, seeded or dropped, and no real import was performed. Work stayed in `/root/projects/876-projects` on `feature/releases-and-shared-rules`. No commit, push, merge, deployment, publication or provider change was performed.

## 2. Changes

- `apps/api/src/modules/delivery/delivery.plan-import-write.ts`: localizes returned request errors and thrown schema errors to a file and write operation; retains field/limit diagnostics and lets unexpected failures propagate.
- `apps/api/src/modules/delivery/delivery.plan-import.ts`: applies that handling to Plan, Issue, Run, phase, Brief, Decision and document writes, including the corresponding Plan/Brief/Decision updates.
- `apps/api/src/modules/delivery/delivery.plan-import.test.ts`: covers long Markdown imports, body-limit rejection, attribution of six different failed create operations, document validation and unexpected storage failures.
- `apps/api/src/modules/delivery/__fixtures__/long-plan/plan.md`: 57,649-character fixture with a 520-row Markdown table.
- `cli/src/plans.ts`: resolves project keys case-insensitively across list pages, preserves direct canonical IDs, and prints import error codes/details.
- `cli/src/plans.test.ts`: updates lookup mocks and covers key case, pagination, direct IDs, unsuccessful lookups, diagnostics and manifest preservation on failure.
- `plans/releases-and-shared-rules/reports/00b-import-fix-report.md`: this report.

## 3. Checks

- `git status --short --branch` → correct branch; initially clean → **observed**.
- Two inline `pnpm exec node --import tsx -C projects-source --input-type=module -e …` schema audits → the current folder parses to a 55-character title, 50,005-character Plan body, 29 Briefs and 11 documents; its Plan, Issue, Run, phase, Brief and Decision create inputs pass the current schemas → **observed**. File contents were consumed programmatically for the import audit, without opening the plan, other briefs or other reports for instructions. This does not verify persistence.
- `pnpm --filter @876/agent-runtime exec vitest run src/plans.test.ts` → **29 tests passed**, including the final run after edits → **observed**.
- `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.plan-import.test.ts src/modules/delivery/delivery.plan-import-reviews.test.ts src/modules/plans/plans.content.test.ts` → **57 tests passed** → **observed**. Import tests mock persistence; the long-body test applies the real Plan create schema and verifies the entire Markdown body survives. An oversized body reports `plan.md`, `body` and `100000` and does not proceed to Issue/Run/document creation.
- `NODE_OPTIONS=--max-old-space-size=2400 pnpm --filter @876/projects-api build` → Prisma generation and API bundling succeeded → **observed**.
- `pnpm check:architecture` → passed → **observed**. The API package has no `boundaries` script.
- `pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs src/modules/delivery/delivery.plan-import.ts src/modules/delivery/delivery.plan-import-write.ts src/modules/delivery/delivery.plan-import.test.ts` → exit 0, with the existing missing-pages configuration notice → **observed**.
- `pnpm --filter @876/projects-api lint` → failed with **263 errors and 67 warnings** in untouched files → **observed**; not repaired outside scope.
- `NODE_OPTIONS=--max-old-space-size=2400 pnpm --filter @876/projects-api test --maxWorkers=1` → multiple HTTP/database failures; interrupted with exit 130 after confirming sandbox socket restrictions → **could-not-run-here** for a complete suite result.
- `pnpm --filter @876/projects-api exec vitest run src/http/__tests__/result.test.ts --bail=1` → Supertest cannot obtain a listening port; uncaught `listen EPERM … 0.0.0.0` → **could-not-run-here**.
- `docker ps --format '{{.Names}} {{.Ports}}'` → Docker socket permission denied; `pg_isready -h 127.0.0.1 -p 55438` → no response; explicit Node TCP probe → `connect EPERM 127.0.0.1:55438` → **could-not-run-here** for the required database reproduction.
- Local MCP stdio connection attempt → connection closed; direct `pnpm exec node --conditions=react-server mcp/dist/index.js` → startup rejects the available credential configuration because an internal key cannot mint service tokens → **could-not-run-here**. No 876 MCP connector is exposed in this session; server guidance and PROJ-193 tracking could not be retrieved/updated.
- `pnpm exec prettier --check cli/src/plans.ts cli/src/plans.test.ts apps/api/src/modules/delivery/delivery.plan-import.ts apps/api/src/modules/delivery/delivery.plan-import-write.ts apps/api/src/modules/delivery/delivery.plan-import.test.ts` → final check passed after formatting → **observed**.
- `git diff --check` → passed → **observed**.
- Web/API/SDK `tsc` → forbidden on the main host by the shared brief → **not-run**.

## 4. Deviations

- The required local API/database reproduction and identification of the original failing write were blocked by the environment. The implementation supplies diagnostics for the next permitted reproduction; it does not establish that the original cause is fixed.
- No limit was raised without evidence. The current Plan create contract already allows 100,000 characters. The 50,000-character phase-objective/note limits do not reject the audited folder's generated inputs.
- No production import or `runbook.md` §6 update was attempted: the brief reserves those actions for the orchestrator after merge. No Plan ID was obtained.
- Required missing copy is marked in code. Validation reasons currently use structured diagnostic JSON with the existing registered error message; the CLI prints code/details as separate raw values.

## 5. TODO(guidance)

- Approved project-key lookup failure text for planning-folder commands; the missing-key branch currently returns a literal `TODO(guidance)` marker.
- Approved planning-folder CLI error-code/details output format.
- Approved file, write-operation and field/limit validation error text.

## 6. Findings

- Folder import persists successive objects rather than the entire import atomically. A later failure can leave earlier writes in place. This behavior was preserved.
- MCP's existing project-key resolver searches only its first 100-project page. CLI pagination was fixed within this brief; MCP was left untouched.
- Repository-wide API lint and HTTP test failures prevent claiming a clean full verification result.
- Untracked `02-projects-and-units-report.md` and `13-rule-drift-report.md` appeared in the reports directory during this task. Their contents were not read and the files were not changed.

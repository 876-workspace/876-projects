# Phase 6 report: write-time checks

2026-11-16 · Claude Opus worker · Brief `briefs/06-write-time-checks.md`. I did not use the 876 MCP (no `brief_context`, `execution_report_submit` or `session_end`), so the report is in this file. Nothing is committed.

## Summary

`lintDocsUnit(input, template, depth)` runs DW-01..DW-14 and DW-06e and returns findings shaped `{ unitKey, ruleId, section, severity, match, message, fixHint }`, errors first. `docs_write` runs it on every unit before anything is stored:

- A unit with an error is refused and not stored. The other units in the batch are still stored.
- Each refusal is recorded on the Execution. From the second refusal of the same unit in one Execution, the result carries the escalation line.
- The MCP `docs_write` result lists each unit's findings under it, errors first, before the existing "Next:" line.
- `docs_check` now prints the shared checklist once.
- Readiness ("Needs rewriting" in Maintain) runs the same function.

## Files changed

- `apps/api/src/modules/docs/docs.content-contracts.ts`: `lintDocsUnit`, `DocsUnitLintInput`, `DOCS_UNIT_ESCALATION_LINE`. `lintUnitWarnings` is now the readiness entry point: it returns `lintDocsUnit` findings except DW-03. The old D34-only body is removed, and its placeholder, change-note and thin-quickstart checks became DW-04, DW-05 and DW-10. `lintPatchSections` is unchanged because the patch route and `validateBatch` still use it.
- `apps/api/src/modules/docs/docs.units.repository.ts` (write path only): lints each unit in `prepare`. A refused unit goes to `errors[]` with `findings` and an optional `escalation`. `recordRefusal()` counts and records refusals on the Execution. `published[].findings` replaces `published[].warnings`.
- `mcp/src/docs-unit-tools.ts`: `formatDocsWrite` prints findings per unit, errors first, plus the escalation line. `formatDocsCheck` prints each repeated template block (the checklist) once.
- `sdk/src/types/docs-units.ts`: **not owned by this phase, see Deviations.** It adds `DOCS_UNIT_CHECK_IDS`, `docsUnitFindingSchema` and `DocsUnitFinding`, plus `errors[].findings` and `errors[].escalation`. `published[].findings` replaces `published[].warnings`, and `docsUnitWarningSchema` is removed (clean cut, no shim).
- Tests:
  - new `apps/api/src/modules/docs/__tests__/docs.lint-docs-unit.test.ts`;
  - updated `apps/api/src/modules/docs/__tests__/docs.units.repository.test.ts`;
  - updated `mcp/src/docs-unit-tools.test.ts`.

## Decisions applied

- **D09:**
  - errors: DW-01, DW-02, DW-06e, DW-11, and DW-08 in title, summary, `purpose` and `rule`;
  - every other check is a warning;
  - escalation after the second refusal.
- **D06:** title rules and banned words, quoted from `agent-text.md` §1.
- **D05:** DW-08 skips `detail`-tier and `maintainer`-tier fields and headings whose fields are all non-reader. "How it's built" and "Open questions" count as non-reader headings.
- **PD-D07:** missing fields stay warnings, and `missingFields` still drives requirements.
- **PD-D20:** the "Next:" line stays last.

Installed verbatim from `guidance/agent-text.md` §8: the messages for DW-06e, DW-06, DW-08, DW-11 and DW-02, and the escalation line. Tests assert the exact text for DW-06e, DW-06, DW-08, DW-11, DW-02 and the escalation line.

## How it works now

- **The check.** Every page written through `docs_write` is checked before it is saved:
  - Fenced code is never read as prose. Only DW-02 (secrets) looks inside fences, because a real key is a leak even in an example.
  - Five kinds of problem refuse the page: work notes, secrets, a method or path in the title, code in the title, summary, `purpose` or `rule`, and headings the page kind does not have.
  - Everything else is saved and reported as a warning with a fix.
- **Refusals in a batch.** A refused page is skipped, and the rest of the batch is saved.
- **Escalation.** When the write carries an Execution, the refusal is stored as an activity event on that Execution (`entityType 'execution'`, `eventType 'docs.unit-refused'`, metadata `{ projectId, unitKey, ruleIds }`). The second refusal of the same unit in that Execution also stores `docs.unit-escalated` and returns the escalation line. No table was added, and no agent is started.
- **Readiness.** Maintain's "Needs rewriting" flag now uses the same checks, except missing fields, which readiness already shows as incomplete.

### Rule details

| Rule | What it checks |
| ---- | -------------- |
| DW-01 (error) | The same patterns as `lintPatchSections`, with the same changelog exemption, so a unit that passes `lintDocsUnit` cannot fail the batch-wide `validateBatch` later |
| DW-02 (error) | `sk/rk/pk_live_`, `ghp_`, `AKIA`, private-key headers and `Bearer` tokens (not `<…>`, `YOUR_` or `EXAMPLE`) in the title, summary, every field string and every section body. Also `keys[].value`, or `keys[].default` when `secret: true` |
| DW-03 (warning) | `missingDocsFields` at the Project's depth |
| DW-04 (warning) | Placeholder sections and field strings (TBD, n/a, a short "See …", "…") |
| DW-05 (warning) | Change-note phrases, delivery deixis, "was added", "currently", and ticket ids such as PROJ-238. ISO-8601, UTF-8 and similar names are not treated as tickets. Decision records are skipped |
| DW-06e (error) | An uppercase HTTP method or a `/path` in the title or `sidebarLabel`. "Delete a draft invoice" passes |
| DW-06 (warning) | Shape per kind:<br>• how-to and quickstart: a verb first, not a gerund, article or "How"<br>• concept, workflow and business-rule: not "How to"<br>• data-model: "The … object"<br>• endpoint: an operation verb<br>• sdk-method: a verb first<br>Also banned words, code identifiers, all-caps words outside an acronym list, and more than 65 characters |
| DW-07 (warning) | `rule` and the "Rule" section: 2 sentences or 45 words. `purpose`, "In plain words" and "Overview": 5 sentences or 110 words. Endpoint and sdk-resource `description`: 2 sentences or 45 words |
| DW-08 | Error in title, summary, `purpose` and `rule`; warning in other reader fields and sections. Matches repository paths, file names, `#symbol`, `line N`, `z.` schema code, function calls and `===`. Module, symbol and runbook pages are exempt. Inline code is ignored on cli-command and quickstart pages |
| DW-09 (warning) | `type` and a description of at least 4 words that is not the name, but only where the template's type signature lists `type` or `description` |
| DW-10 (warning) | At standard or extensive depth: quickstart, sdk-method and symbol (plus endpoint at extensive) need a fenced block with a language tag, or an `example` field. Business-rule needs a number in the worked example. The D34 thin-quickstart check runs at every depth |
| DW-11 (error) | A heading not in `template.sections`. Always allowed: "How it's built", "How it is built" and "Maintainer details". Workflow pages may add a section per status, and integration pages may write "Connect <provider>", as their installed shapes allow |
| DW-12 (warning) | Template order, `#` inside a section, skipped levels, duplicate headings |
| DW-13 (warning) | Section prose that repeats the summary or a field shown in the same section |
| DW-14 (warning) | "we" or "our", "will" (not on how-to pages), filler words, and sentences over 35 words (45 in `purpose`, `rule`, "Rule" and "In plain words") |

## Checks

| Command | Result | Status |
| ------- | ------ | ------ |
| `cd apps/api && npx vitest run --maxWorkers=2 src/modules/docs/__tests__/docs.lint-docs-unit.test.ts src/modules/docs/__tests__/docs.units.repository.test.ts` | 2 files, 48 tests passed | observed |
| `cd apps/api && npx vitest run --maxWorkers=2 src/modules/docs src/modules/projects` | 41 files passed, 10 skipped (DB suites); 505 tests passed, 82 skipped | observed |
| `cd mcp && npx vitest run --maxWorkers=2 src/docs-unit-tools.test.ts src/docs-init-tool.test.ts src/docs-collector-tools.test.ts src/tool-snapshot.test.ts` | 4 files, 26 tests passed | observed |
| `cd sdk && npx vitest run --maxWorkers=2 src/types src/resources/docs.test.ts src/docs-templates.test.ts` | 10 files, 291 tests passed | observed |
| `cd mcp && npx tsc -p tsconfig.json --noEmit` | 3 errors, all in files this phase did not touch (`src/format.test.ts` ×1 and `src/handlers.delivery.test.ts` ×2: `subjectType`/`subjectId`, `docsTier1Gate`); none in docs files | observed |
| Scoped API `tsc` (scratch tsconfig in `/tmp`, since deleted) over `docs.content-contracts.ts`, `docs.units.repository.ts`, `project-docs.service.ts` and both test files, 2407 files in the program | 110 errors, none in these five files. They are elsewhere, for example `docs.changes*.ts` (`displayId`, which suggests a stale generated Prisma client) and `reviews.service.ts` | observed |
| `npx eslint` on the seven changed source and test files | exit 0 | observed |
| Docs Postgres suite (`pnpm test:api:docs-db`) | — | not run (not named in the brief; needs the docs test database) |

The fixtures cover each item the brief asks for:

- **Every rule:** a passing and a failing fixture for each DW rule, including DW-06e.
- **Batch:** a batch with one bad unit stores the other.
- **Escalation:** the second refusal returns the escalation line and records `docs.unit-escalated`.
- **Fences:** code inside fences never triggers DW-08.
- **Plan Done-when:**
  - a "GET /api/delivery/fleet" title is refused with DW-06e and a fix hint;
  - a path in `purpose` is refused with DW-08 (error severity, and the write path refuses any error).

## Deviations

1. **I edited `sdk/src/types/docs-units.ts`, which this phase does not own.** `docsWriteUnitsResultSchema` is a plain `z.object`, so the API's `parse` and the SDK client strip any field the schema does not declare. Without the schema change, findings and the escalation line could not reach `docs_write`. The change is small and no other Wave 2 phase owns the file. Please review it, or move it under Phase 6 in plan §7.
2. **DW-11 out-of-order headings are reported as DW-12 warnings.** The brief makes DW-11 an error, and report C made order a DW-11 warning, so order now sits with the other heading-structure warnings.
3. **Report C's messages drop the `[{unitKey} / {section}]` prefix.** The unit and section are already fields of the finding and appear on the MCP line. The rest of report C's text is unchanged.
4. **Text that no source specifies was written by me and needs your review** (rule 8 and orchestrator-writes-agent-text). That covers:
   - every `fixHint` text;
   - the refusal message "The page failed the documentation checks and was not stored." (error code `projects/invalid-request`, 400, reused rather than a new registry entry);
   - the DW-12 detail texts;
   - the DW-10 thin-quickstart message, split from the existing MCP sentence ("The quickstart has fewer than two steps or no expected result." plus a fix hint of "Write the steps a newcomer follows and what they see when it works.").

   The DW-06 `{kindRule}` sentences are quoted from §1. All of these are in `docs.content-contracts.ts`.
5. **Left out of report C:**
   - DW-06's trailing-punctuation and sentence-case subchecks: §1 has no installed rule sentence for `{kindRule}`, and sentence case cannot tell proper nouns apart;
   - DW-03's "error on Zod type shape": template types are free-form strings;
   - DW-04 and DW-14 severity upgrades: the brief says every rule other than the five errors is a warning;
   - `lintPatchSections`' "new" and thin- or oversize-section warnings: they are noisy and not in report C. They remain on the patch route.
6. **DW-06e also checks `fields.sidebarLabel`,** because it is the menu label D06's rules apply to.

## Left for others / needs

- **needs** `apps/api/src/modules/projects/project-docs.service.ts` and `apps/api/src/modules/docs/index.ts`: call `lintDocsUnit` (with the page's title and summary) instead of `lintUnitWarnings`, then delete `lintUnitWarnings`. Readiness then also checks titles and summaries. Today it sees only kind, fields and sections, so title and summary checks do not run in readiness.
- **Old pages in Maintain.** Pages written under the old templates will now show "Needs rewriting" when their headings are not in the new template (DW-11) or they break other rules. This is the D09 effect. Nothing stored changes (D02). Readiness shows only the flag, not the findings. A per-finding list in Maintain would need a web change (Phase 2 or 10 territory).
- **Replays are not counted.** An identical retry of a refused batch is a batch replay: `publishBatch` returns the stored result, so it does not count as a second refusal. A changed retry counts.
- **Refusals without an Execution are not recorded.** A `docs_write` without an Execution id gets findings but no count and no escalation.
- **Phase 8:** guidance can now describe the error and warning split and the escalation line.
- **Phase 10:** the DB integration suite (`docs.units.integration.test.ts`) was not run here. The activity-event JSON-path count (`metadata: { path: ['unitKey'], equals }`) is only mocked in unit tests.

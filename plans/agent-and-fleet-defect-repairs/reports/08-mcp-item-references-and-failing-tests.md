# MCP item references and failing tests

## Summary

A create call that names its parent record now works, and a list read with `fields` keeps its count
when nothing matches. All 17 failing tests are repaired. The `@876/projects-mcp` suite passes
(1290 of 1290) and its typecheck passes.

Two of the failures were code defects (refs refused on `plan.get` and on three documentation reads)
and two were missing text. The rest were out-of-date tests. No authorization code or tool policy
changed.

## Changes

### PROJ-1170 — item `ref` on create

- **Cause.** `inputFor` in `mcp/src/gateway/write.ts` copied an item's `ref` only for actions other
  than `create`, so it was dropped.
- **Fix.** A create action with a `ref` parameter receives the item's `ref`. An input that already
  names the same value (`ref`, `issue`, `issueId` or `issue_id`) is accepted, and a different value
  is refused. Any other create action refuses an item `ref`, including on a dry run. A single
  create no longer prints the parent ref as the new record's ID.

### PROJ-1171 — list read with `fields` and no matches

- **Cause.** `selectFields` kept only the fields it found, so an empty list became `{}`.
- **Fix.** On `list`, `search` and `history` reads, `fields` also keeps the top-level count and
  paging fields and any empty list. A `get` with `fields` is unchanged.

### PROJ-1121 (MCP part) — the 17 failing tests

| Test | Wrong side | Evidence and repair |
| --- | --- | --- |
| `fleet.test.ts`, pressure wording (5) | Test | d51474581 split memory pressure from CPU pressure on purpose and updated the SDK test. Expected text updated. |
| `usage-tools.test.ts`, balance wording (1; one `fleet.test.ts` case above also needed it) | Test | b7d1d22e4 shows US dollar limits as `$used of $limit`. Expected text updated. |
| `session.test.ts`, delegation (2) | Test | 310405fbc (merged in #475) made `delegate.start` build a launch recipe instead of calling the daemon. The test now mocks the recipe and Rex launch, as `delegate-tools.test.ts` does. |
| `session.test.ts`, ending a running child (1) | Test | The API and SDK return `processStatus`. The mock still returned a `process` object, which the code stopped reading in d1715b197. With the right shape the refusal is asserted and passes. |
| `registry.test.ts`, Customers policy (1) | Test | 59fad52f3 let a worker use a capability its launcher granted, and `tool-authorization.test.ts` asserts that rule. The test granted `documentation.manage` and expected a refusal. It now uses a worker without the grant and still expects `auth/forbidden-capability`. |
| `registry.test.ts`, catalog inventory (1) | Test | Later commits added catalog entries out of order and new operations without updating the hard-coded list. The test now compares both sides sorted, and the list is current. |
| `registry.test.ts`, ref parameter (1) | Code | f04cea9c1 made `planId` optional on `plan.get`, so the catalog stopped deriving it and reads by ref were refused. Added `refParam: 'planId'`. The same test then showed that `docs_error.get`, `docs_publication.get` and `docs_reference.get` had one identifying field and no `refParam` (0ac9f216a, 7bc8fbeba); added `code`, `publication` and `entity`. `docs_coverage.get` and `docs_policy.get` take only a project, so they joined the list of reads without a ref. |
| `agent-session-tools.test.ts` (1) | Test | f52b470c9 made `executionStatus` required and the API always sends it. Added it to the fixture. |
| `describe.test.ts`, `knowledge-tools.test.ts` (2) | Code | Ten resources had no summary. Wrote them. |
| `server.test.ts` (1) | Code | About 100 operation parameters had no description; the test stops at the first. Wrote them all in the owning Zod schemas, including the member directory query in the SDK (ADR 0014). |
| `security.test.ts` (1) | Test | `docs.write` was opened to proposing workers as Run drafts in #428, and `docs.annotate_error` in d9a92375c (merged in #436, and named in that phase's Brief). The test records both, and a new case checks that a worker with no documentation capability is still refused. |

One further test changed because of PROJ-1171: the `run_step` field projection in
`gateway/defects.test.ts` now expects `totalCount` and `hasMore`.

## Changed files

- Behaviour: `mcp/src/gateway/write.ts`, `messages.ts`, `projection.ts`, `read.ts`,
  `mcp/src/operations/catalog.ts`
- Descriptions and summaries: `mcp/src/schemas.ts`, `custom-field-tools.ts`, `claim-tools.ts`,
  `delegate-tools.ts`, `gateway/summaries.ts`, `sdk/src/project-directory.ts`
- Tests: `mcp/src/gateway/write.test.ts`, `read.test.ts`, `session.test.ts`, `security.test.ts`,
  `defects.test.ts`, `mcp/src/operations/registry.test.ts`, `mcp/src/fleet.test.ts`,
  `usage-tools.test.ts`, `agent-session-tools.test.ts`

Files other phases are changing: `mcp/src/operations/catalog.ts` (four added `refParam` lines) and
`mcp/src/agent-session-tools.test.ts` (one added fixture line).

## Verification

| Command | Result | Status |
| --- | --- | --- |
| `pnpm --filter @876/projects-mcp exec vitest run` before changes | 17 failed, 1257 passed | Observed |
| `write.test.ts` and `read.test.ts` with new tests, before the fix | 11 failed, 39 passed | Observed |
| `pnpm --filter @876/projects-mcp exec vitest run` after changes | 131 files, 1290 tests passed | Observed |
| `pnpm --filter @876/projects-mcp typecheck` | Passed | Observed |
| `pnpm --filter @876/projects typecheck` | Passed | Observed |
| `pnpm --filter @876/projects exec vitest run` | 2 failed, 2936 passed | Observed |
| The same two SDK test files with `sdk/` identical to `origin/main` (817c15379) | 2 failed, 12 passed | Observed |
| `pnpm --filter @876/projects-mcp lint` | 2 errors in `claim-tools.test.ts` and `reconciliation-candidate-tools.test.ts`, neither changed here | Observed; not compared with `origin/main` |
| `docs.check` | Module requirements resolved as no impact; two overview pages open | Observed |
| Typecheck of `apps/api` and `cli` | Only description text changed in the SDK | Not run |

The two SDK failures are in `knowledge-files.test.ts` (the glossary has 68 terms, over the limit of
25) and `product.test.ts` (the permission catalog differs from the product vocabulary).

## Deviations

- The `ref` description on `projects_write` still says "omit for create". `guidance/tools.json`
  fixes that text and two tests compare against it, so it was left alone.
- The Brief gave no wording for the two new refusals, the summaries or the descriptions, so this
  phase wrote them. The refusals are `<operation> takes no item ref. Remove ref and put identifiers
  in input.` and `The item ref and input name different records. Name the record once.`
- `mcp/src/operations/catalog.ts` says it is generated, but its inventory is not in this
  repository. The four `refParam` lines were added by hand, and the out-of-order entries were left.

## Known limitations

- The same Issue written two ways (key in the item `ref`, `iss_` ID in input) is refused as two
  records.
- On `issue_dependency.create`, the item `ref` fills the `ref` endpoint parameter; the API decides
  whether it matches the edge.
- A list read whose `fields` include no identifying field can still report `0 record(s)` in its
  first line. This predates the change.
- The overview pages for `@876/projects-mcp` and `@876/projects` are still missing. They span
  phases, so they are left to the orchestrator.

## Left to do

- Update the `ref` wording in `guidance/tools.json` and `write.ts` together.
- Publish the two overview pages.
- Fix the two SDK test failures and two lint errors that this phase did not touch.

# Session auth and MCP test fixes

Corrective Brief (PROJ-302) for test failures that appeared on the combined branch. Do not redo any phase and do not overwrite any phase report.

## Objective

Make these tests pass. Fix the code where the branch broke real behaviour, and fix the test where the test is stale. All of them pass on the base commit `e71b86408`, or did not fail there.
- `apps/api/src/http/__tests__/session-auth.test.ts`: 3 tests (my-work scoped to the session caller, composed surfaces, notifications scoped to the session caller). My Work changed in phases 2 and 6.
- `mcp/src/knowledge-tools.test.ts`: "exposes all 7 knowledge resources through projects_describe…". Phase 12 added a `metric` resource and phase 9 moved the report reads.
- `mcp/src/operations/registry.test.ts`: "picks the first required string ref parameter".

These fail on the base commit too, so leave them alone: `mcp/src/server.test.ts` "registers an inputSchema…", `mcp/src/gateway/session.test.ts` (PROJ-218), and `registry.test.ts` "enforces the canonical Customers policy…".

## Rules

- Touch only the files these tests need. Another worker is building saved and pinned reports (`src/features/reports`, `src/app/(app)/reports`, saved views), so leave those alone.
- Run only these test files, directly: `cd apps/api && ../../node_modules/.bin/vitest run <file>`, `cd mcp && ../node_modules/.bin/vitest run <file>`. No typecheck and no `eight76 heavy`. Don't commit.
- Write `plans/projects-insights/reports/12a-session-auth-and-mcp-test-fixes.md` with each failure's cause and fix.

## Failure output
```
 FAIL  src/http/__tests__/session-auth.test.ts > session tier > keeps my-work scoped to the session caller
AssertionError: expected 500 to be 403 // Object.is equality

- Expected
+ Received

- 403
+ 500

 ❯ src/http/__tests__/session-auth.test.ts:505:30
    503|       sessionHeaders()
    504|     )
    505|     expect(forbidden.status).toBe(403)
       |                              ^
    506|     expect(calendarService.getMyWork).not.toHaveBeenCalled()
    507|
--
 FAIL  src/http/__tests__/session-auth.test.ts > session tier > serves composed surfaces to any one of the listed permissions
AssertionError: expected 500 to be 200 // Object.is equality

- Expected
+ Received

- 200
+ 500

 ❯ src/http/__tests__/session-auth.test.ts:528:29
    526|       sessionHeaders()
    527|     )
    528|     expect(response.status).toBe(200)
       |                             ^
    529|     expect(calendarService.getMyWork).toHaveBeenCalledWith(ORG, USER, [
    530|       'delivery',
--
 FAIL  src/http/__tests__/session-auth.test.ts > session tier > keeps notifications scoped to the session caller
AssertionError: expected 500 to be 403 // Object.is equality

- Expected
+ Received

- 403
+ 500

 ❯ src/http/__tests__/session-auth.test.ts:554:30
    552|       sessionHeaders()
    553|     )
    554|     expect(forbidden.status).toBe(403)
       |                              ^
    555|     expect(automationService.listNotifications).not.toHaveBeenCalled()
    556|
 FAIL  src/knowledge-tools.test.ts > knowledge MCP resources (Phase 3) > exposes all 7 knowledge resources through projects_describe without adding any new top-level MCP tool
AssertionError: expected 'describe: all\n\nResources you may us…' not to contain 'TODO(guidance)'

- Expected
+ Received

- TODO(guidance)
+ describe: all
+
+ Resources you may use (read: projects_read · write: projects_write):
+ acceptance_criteria — Acceptance criteria on an Issue — read: get, list · write: create, update, delete
+ access_request — A worker's request for access to an Issue or capability — read: get · write: create, grant
+ activity — Recent activity in a project — read: list
+ authorization — The user's recorded authorization for a piece of work — read:  · write: create
+ behaviour_change — A change in how the software behaves — read: get, list · write: create, update
+ brief — A worker assignment on a Run step — read: get, list · write: create, update, delete
--
 FAIL  src/operations/registry.test.ts > operation registry > enforces the canonical Customers policy on a hosted write action
AssertionError: expected '{"error":{"code":"validation/invalid-…' to contain 'auth/forbidden-capability'

Expected: "auth/forbidden-capability"
Received: "{"error":{"code":"validation/invalid-arguments","message":"Invalid input for document_register.create: subjectType: accepted values: customer, engagement, project, change_order, agreement, deliverable, e.g. \"engagement\", got missing; subjectId: expected string, e.g. \"text\", got missing; docType: expected string, e.g. \"text\", got missing; title: expected string, e.g. \"text\", got missing\nInput schema:\n{\"type\":\"object\",\"properties\":{\"subjectType\":{\"type\":\"string\",\"enum\":[\"customer\",\"engagement\",\"project\",\"change_order\",\"agreement\",\"deliverable\"],\"description\":\"Kind of Customers record the document is filed against.\"},\"subjectId\":{\"type\":\"string\",\"minLength\":1,\"description\":\"ID of the Customers record the document is filed against.\"},\"docType\":{\"type\":\"string\",\"minLength\":1,\"description\":\"Document type, such as agreement, specification or handover.\"},\"title\":{\"type\":\"string\",\"minLength\":1,\"description\":\"Title shown in the register.\"},\"storageFileId\":{\"description\":\"Storage file ID when the document is an uploaded file.\",\"anyOf\":[{\"type\":\"string\"},{\"type\":\"null\"}]},\"projectsDocId\":{\"description\":\"Projects Docs page ID when the document is a Docs page.\",\"anyOf\":[{\"type\":\"string\"},{\"type\":\"null\"}]},\"vaultPointer\":{\"description\":\"Pointer to a document held in an external vault.\",\"anyOf\":[{\"type\":\"string\"},{\"type\":\"null\"}]},\"status\":{\"description\":\"Lifecycle status of the document.\",\"type\":\"string\",\"enum\":[\"requested\",\"received\",\"draft\",\"approved\",\"final\"]},\"audience\":{\"description\":\"Who may see the document, including client contacts.\",\"type\":\"string\",\"enum\":[\"internal\",\"client\",\"restricted\"]},\"required\":{\"description\":\"Whether the document is required before handover.\",\"type\":\"boolean\"}},\"required\":[\"subjectType\",\"subjectId\",\"docType\",\"title\"],\"additionalProperties\":false}"}}"

 ❯ src/operations/registry.test.ts:106:56
    104|       )
    105|       expect(result.isError).toBe(true)
    106|       expect(JSON.stringify(result.structuredContent)).toContain(
       |                                                        ^
    107|         'auth/forbidden-capability'
    108|       )

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/3]⎯

 FAIL  src/operations/registry.test.ts > registrar helpers > picks the first required string ref parameter
AssertionError: expected [ 'change_tour.get', …(13) ] to deeply equal [ 'change_tour.get', …(12) ]

- Expected
+ Received

@@ -3,10 +3,11 @@
    "code_attribution.get",
    "code_pull_request.get",
    "github_issue.get",
    "github_issue.update",
    "knowledge_source.update",
+   "metric.get",
    "plan_exhibit.get",
    "planning_capability.get",
    "preference.get",
```

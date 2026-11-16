# Screenshot fixtures (Phase 0, 2026-11-16)

These were built from the owner's four screenshots of `876-projects.vercel.app` (PROJ, 2026-11-16). They were not read from the live API: the read was refused by this session's permission check. Workers shape them to the real page-detail and menu schemas inside their own test files. Never use live data in tests.

## F1: Fleet endpoint page (`unit-6e24e2705d950fc7…`)

- Kind `endpoint`. Title `GET /api/delivery/fleet`. Status draft (trust line "Not yet checked against the code").
- Summary or purpose: "Next.js BFF endpoint returning organization fleet machine status, protected rules, suspended routes, and account quota state."
- Fields: `method: "GET"`, `path: "/api/delivery/fleet"`.
- `auth`: "Authenticated Next.js API session verified via requireApiAccess in src/lib/auth/api-permission.ts."
- `permissions`: `["module:delivery", "permission:delivery.view", "feature:projects-agents"]`.
- `dataScope`: "Scoped to the authenticated caller's single organization (auth.orgId), optionally narrowed to one machine via ?machine."
- Request prose: "`GET /api/delivery/fleet` accepts an optional `machine` query parameter (`z.strictObject({ machine: z.string().min(1).optional() })`) and forwards the request abort signal (`request.signal`) to `projects.delivery.fleet.retrieve(auth.orgId, …)`."
- Further prose: "Enforces `requireApiAccess({ module: 'delivery', permission: 'delivery.view', feature: AGENTS_FLAG })` where `AGENTS_FLAG` is `'projects-agents'`. Rejects unauthenticated callers with `401` and unauthorized callers with `403`."
- Example: `curl -i 'http://localhost:3000/api/delivery/fleet'`. No response example.
- Variant F1b, the same page with structured `params: [{ name: "machine", in: "query", type: "string", required: false, description: "Only return this machine." }]`. This is for Phase 4's parameter-table test.
- Expected after this plan: placed in For maintainers › Web app routes (D07); label "Retrieve fleet status" when the resource is "Fleet", or the title in Other operations; no Zod or paths in the reader tier; no localhost.

## F2: Sign-in page covering several operations

- Kind `endpoint`. Title "Sign-in methods and OIDC sign-in endpoints". Menu shows a `GET, POST` badge.
- Summary: "GET /v1/auth/methods lists enabled sign-in methods; POST /v1/auth/oidc/begin and /complete run OIDC."
- Structured operation pairs: `GET /v1/auth/methods`, `POST /v1/auth/oidc/begin`, `POST /v1/auth/oidc/complete`.
- Expected: three menu items with anchors ("List sign-in methods" or the computed/summary label, "Start an OIDC sign-in", "Complete an OIDC sign-in" where the label rules produce them); page unchanged.

## F3: Business-rule page "Execution rule evaluator"

- Kind `business-rule`. Status draft. Fields include `status: "observed"`, `rule`, `triggers`, `inputs`, `outcome`, `edgeCases`, `enforcedAt: ["apps/api/src/modules/delivery/delivery.execution-policy.ts#evaluate…"]`, `openQuestions`.
- Reader today shows: "Not yet checked against the code", "Rule observed in code", "Triggers, input and outcome", "Edge cases", "Where it's enforced", a file list.
- Expected: reader tier shows the rule, when it applies and the cases. `enforcedAt` appears only in How it's built. `openQuestions` and rule status are maintainer only. There is no trust text for readers.

## F4: API reference set menu (PROJ, today)

Groups and items, in screen order:
- **API**: `GET /api/delivery/fleet` (badge GET).
- **AUTH**: "Sign-in methods and OIDC sign-in endpoints" (badge GET, POST).
- **INTERNAL**: "POST extension job and extension router mounts" (badge POST).
- **MCP**: "MCP tools/call (JSON-RPC tool handler)" (badge MCP TOOLS/CALL).
- **ORGANIZATIONS**: "GET guidance version" (badge GET), "Delivery HTTP Router and Controller" (badge GET, POST, PATCH, DELETE).
- The set shows 27 pages in total, per the hub card.

Expected:
- no all-caps groups and no method badges;
- the `/api/…` route and the extension mounts go to For maintainers;
- the MCP handler is not in the API reference;
- "GET guidance version" becomes "Retrieve the guidance version" or goes to Other operations;
- the router and controller page goes to For maintainers or Other operations;
- generated `integration.json` operations appear as "List all projects", "Create a project" and so on, after Phase 9.

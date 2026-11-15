# @876/projects

The public Projects SDK for web, MCP, CLI and third-party applications.
Every resource request, authentication call and credential exchange uses
the Projects API. External providers are owned by `src/server/providers/`.

```ts
import {
  createProjectsClient,
  createProjectsServiceCredential,
} from '@876/projects'

const baseUrl = 'https://projects-api.example.com'
const projects = createProjectsClient({
  baseUrl,
  credential: createProjectsServiceCredential({
    baseUrl,
    secretKey: process.env.PROJECTS_SECRET_KEY,
  }),
})

await projects.issues.list('organization-id')
await projects.runs.runs.retrieve('organization-id', 'run-id')
```

The Runs namespace uses the `/runs` API namespace. The existing `delivery`
client and `/delivery` routes remain available for compatibility.

Browser authentication uses `createProjectsClient({ baseUrl: '/api' }).auth`
through the same-origin web adapter. Never send a service credential to a browser.
Native user sessions can use the explicit `@876/projects/session` entrypoint.

The package publishes compiled ESM and TypeScript declarations from `dist/`.
Repository tooling uses the `projects-source` export condition. Build with
`pnpm --filter @876/projects build`; `pnpm pack` runs this build automatically.
The package license is AGPL-3.0-only. No dependency requires this workspace.

## Publication verification

Run the export-policy tests and verify an actual packed artifact before release:

```bash
pnpm --filter @876/projects exec vitest run src/publication.test.ts
node scripts/verify-sdk-package.mjs
```

The verifier builds and packs only the SDK, inspects every export target, then
installs the tarball into an isolated temporary consumer using the public npm
registry for dependencies. It checks compiled ESM imports and the
`projects-source` condition with a TypeScript-aware loader. It does not publish
the package or run migrations.

`public-exports.json` classifies every exported subpath. Runtime-neutral clients
are separate from Node utilities. The folded `shared/*` contracts remain a
transitional hosted surface until migration phase M6; their availability does
not imply complete product decoupling. Wildcard source exports have an explicit
file allowlist. Test files, private test helpers and fixture directories are
excluded from the artifact; exported RichDoc example fixtures remain available.

Contracts from the folded internal packages live under `src/shared/`;
there are no provider implementations or web components in the SDK.
See [development](../docs/development/README.md) for repository commands.

# `@876/projects`

Typed client and wire contracts for the 876 Projects data service.

First-party hosts use `host.<capability>.<resource>.<method>()` for the bounded
platform, Workspace, Account access, Storage, Billing projection, and Time
operations. `host.withContext()` binds the original user session and organization;
`createProjectsServiceCredential()` exchanges a service key at the Projects API.
All requests stay on the Projects origin. See the [Phase 4b endpoint and authority
contract](../docs/architecture/standalone-phase-4b.md).

## Entrypoints

Work structure contracts include semantic Task validation, effective Task
classification, native todo identity reconciliation and derived activity. Task
titles, content and activeForm reject plan-position wrappers while preserving
domain language such as deployment phase transitions.

`delivery.sessions.recordAuthorization` and `currentAuthorization` persist/read
session-scoped permission evidence. Grants accumulate; `revokes` and
`liftProhibitions` explicitly remove authority and restrictions. Integrating
without a merge prohibition is required for merge decisions. Verification
implied by implementation still respects an explicit verification prohibition.

`agentSessions` starts, updates, lists and ends tracked agent sessions. Sessions use server activity timestamps; native todo hooks update their RunTasks. `docs.checkUnits` reports source coverage and templates, and `docs.writeUnits` publishes atomic, idempotent documentation batches. Manual authoring uses `docs.patch` for section drafts followed by publication.

`runtime.registerObserver` and scoped credentials support the retained OTLP/event transport. Telemetry bindings and projections do not determine agent-session liveness.

Authority is selected by the import path, never by a `.admin` segment on a
resource. The backing service is the authorization boundary; the entrypoint
makes the intended caller visible and limits the typed surface.

| Import                    | Caller                             | Credential                 |
| ------------------------- | ---------------------------------- | -------------------------- |
| `@876/projects`           | the base client                    | supplied by the caller     |
| `@876/projects/service`   | a first-party 876 app or backend   | scoped server credential   |
| `@876/projects/operator`  | 876 administering any organization | scoped operator credential |
| `@876/projects/contracts` | types and Zod schemas only         | —                          |

`service` and `operator` currently resolve to the same credential class. Treat
the names as caller intent; do not claim they carry distinct keys until the
owning service enforces that.

## Usage

```ts
// Console — operating on another organization's workspace.
import { create876ProjectsOperatorClient } from '@876/projects/operator'

const projects = create876ProjectsOperatorClient({
  baseUrl: process.env.PROJECTS_API_URL,
  internalKey: process.env.PROJECTS_INTERNAL_KEY!,
})

const { data, error } = await projects.issues.list(organizationId, {
  status: 'in-progress',
  limit: 25,
})
```

```ts
// A first-party app, having resolved the organization from its own session.
import { create876ProjectsServiceClient } from '@876/projects/service'

const projects = create876ProjectsServiceClient({ baseUrl, internalKey })
const created = await projects.projects.create(organizationId, {
  name: 'Console Revamp',
})
```

```ts
// Types and schemas, with no client.
import { ISSUE_STATUSES, type Issue } from '@876/projects/contracts'
```

## RichDoc documents

`@876/projects/richdoc` owns the portable rich-document contract
(`{ schema: '876.richdoc', version: 1, blocks: [...] }`). It is
renderer-independent: zod only, no React, editor packages, or browser and
server runtimes. Raw `richDocSchema` parsing enforces structure; the canonical
entry points below also enforce version dispatch, unknown-type detection,
unique IDs, nesting depth, and document totals.

```ts
import {
  migrateRichDoc,
  parseRichDoc,
  regenerateRichDocIds,
  validateRichDoc,
  validateRichDocComment,
} from '@876/projects/richdoc'

const { success } = validateRichDoc(snapshot)
const doc = parseRichDoc(snapshot) // throws RichDocError with typed issues
const current = migrateRichDoc(snapshot) // version dispatch, ids preserved
const copy = regenerateRichDocIds(doc) // duplicate flow: fresh ids
const comment = validateRichDocComment(snapshot) // compact comment profile
```

Thirty-two block types cover writing (paragraph, headings 1–3, bulleted,
numbered and checklist lists, quote, divider, callout, code, table, image,
attachment, bookmark), project records (reference, decision, risk, assumption,
acceptance criteria, verification check, dependency, code and file reference),
visual planning cards (timeline, architecture, mermaid, comparison,
before/after, implementation sequence, API sample, UI mockup, change summary)
and one `interactive-html` artifact reference (artifact ID plus immutable
version and fallback metadata; never executable source). Inline content is an
876-owned node/mark model (bold, italic, strike, link, inline code, mentions);
unknown block types, versions, and fields fail visibly with `richdoc/*` issue
codes instead of being discarded. V1 bounds: 1000 blocks, list depth 6 and
1000 items per list, 20000 chars per text run, 200000 serialized chars and
524288 bytes per document, https-only media URLs.

## RichDoc interchange

The same subpath owns Markdown interchange, semantic plain text, the safe
static HTML renderer, normalized block diff and the engine-agnostic adapter
interface. No new dependencies: conversion is a purpose-built subset
implementation because no portable Markdown parser exists to reuse
(`packages/ui` renders React-bound `react-markdown`; `sanitize-html` serves
other services).

```ts
import {
  diffRichDocs,
  exportMarkdown,
  importMarkdown,
  richDocToPlainText,
  richDocToStaticHtml,
} from '@876/projects/richdoc'

const imported = importMarkdown(markdown) // { doc, losses }
const exported = exportMarkdown(doc) // { markdown, losses }
const text = richDocToPlainText(doc) // search/notification safe
const html = richDocToStaticHtml(doc) // escaped, no script/SVG/handlers
const diff = diffRichDocs(before, after) // { added, removed, moved, changed }
```

Interchange never silently drops content: `RichDocLoss` entries
(`markdown/unsupported-block`, `markdown/unsupported-inline`,
`markdown/degraded`, `markdown/export-loss`) disclose HTML blocks, math,
footnotes, frontmatter, demoted headings, normalized lists and every export
that degrades a block to prose. Portable `876:<type>/<id>` links round-trip
references and dependency targets; mentions use `@[label](user:<id>)` tokens.
Plain text and HTML export artifact title/description/preview only — never
executable source. `RICHDOC_SPIKE_MARKDOWN` plus `createRichDocSpikeDoc`
publish the round-trip guarantees the B1 editor spikes share: zero-loss
import, structural equality modulo IDs, byte-stable export and lossless
re-import.

## Comment profile

`validateRichDocComment` enforces the compact subset accepted for Issue
comments and Discussion posts: paragraph, bulleted/numbered lists,
checklist, quote, code, reference, image, attachment, and callout — at most
50 blocks. Headings, tables, planning cards, project records, and
`interactive-html` are rejected, and reference blocks may only target
`issue`, `phase`, or `software-entity` (`richdoc/comment-reference-not-allowed`
for Run links). `richDocMentionedUserIds` derives notification identities
from validated mention nodes (deduped, author excluded). Servers validate
every write; the editor additionally filters menus, toolbars, reference
targets, and Markdown conversion to the same subset.

## HTML artifacts

`planArtifacts.*` manages versioned HTML visualizations pinned from Plans:
create a shell, PUT one `text/html` file (≤ 1 MiB) to a short-lived signed
URL, then publish an immutable version (`uploadSessionId`, `fallbackText`,
and `searchableSummary`; optional OCC `expectedVersion`). Versions are dense,
sha256-verified, and never rewritten; revoke keeps pins addressable with
their stored fallback. Plans pin exact `(artifactId, version)` pairs, which
the API validates at write time against the same tenant/project. Content
serves behind permission/revocation checks with a header CSP
(`sandbox allow-scripts`, scripts-only) and `private, no-store`; static
export, bodies, and search projections carry title/description/fallback and
the explicit summary only — never executable source.

## Releases

A Release belongs to a release unit and carries a `0.x.y` version. `releaseUnits`
manages units and reads `status` (pending changes, proposed version, consumers
and the current version per environment) and `rollback`. `changeEntries` records
and lists a unit's changes (`list(org, project, unit, { unreleased: true })`).
`releases.prepare` proposes the version and creates the draft; `releases.update`
moves it to `candidate`, then `released`, with the commit, tag, artifact and bill
of materials. `deployments.record` and `deployments.update` track each deploy;
`deployments.current(org)` lists what is deployed across the organization.
Updates and removals send `expectedRevision`. Publishing needs `releases.publish`
and production deployments need `deployments.promote`.

## Capabilities

`planningCapabilities` reports exactly the implemented surface:
`supportedDocumentFormats` (`markdown`, `richdoc`), `supportedBlocks` (the
32 `RICHDOC_BLOCK_TYPES`), `interactiveHtml` with real byte bounds, and
`richComments`. MCP's `planning_capabilities_get` mirrors the same object —
only implemented features are advertised.

## Conventions

- Resources are plural: `tenants`, `projects`, `issues`, `labels`, `comments`.
- Verbs are `create`, `retrieve`, `list`, `search`, `update`, `delete` — only the
  supported subset is exposed. `tenants.ensure` is a workflow verb, deliberately
  not CRUD.
- An alternate-key lookup goes through `retrieve`, not `retrieveBy*`:
  `issues.retrieve(orgId, 'CONSOLE-12')` and `issues.retrieve(orgId, 'iss_…')`
  are the same method.
- Every call returns `{ data, error }`. Expected failures are values; do not
  rethrow them.
- Timestamps are Unix seconds as `number`.

## Delivery provenance contracts

The canonical delivery chain is Issue → Run → Step/Brief →
Execution → Execution Report → Verification and development
evidence. Executions record workers; reports record their claims. A report
claim does not replace an independently recorded verification check.

`@876/projects/contracts` exports the report, event, active-work and AI-delivery
analytics schemas and types. Report operations are implemented end to end:
`delivery.reports.*` (global/run-scoped list, retrieve, finalize),
`delivery.executions.reports.*` (history, create) and `delivery.runs.activity()`
for the run timeline. Delivery events record the same lifecycle for live and
historical inspection.

Report lifecycle (`partial`, `final`, `superseded`) is independent of result
(`completed`, `partial`, `failed`). A final failed report is valid. Historical
reports may have a null result when the original data did not record one.
Report-library summaries omit `bodyMarkdown`; report detail contracts retain
it. Pagination uses the existing list envelope.

Execution attribution keeps model vendor, harness and gateway route distinct.
Provider snapshots and acceptance actor/time fields are nullable so historical
unknowns remain unknown. During the additive rollout, the execution and
development-link parsers default newly introduced nullable fields to null when
reading older API responses. Existing execution report fields remain a
compatibility projection until all consumers migrate to first-class reports.

Projects stores structured provenance and useful reports. Git remains source
history; agent transcripts, chain-of-thought and raw process logs are outside
the Delivery domain.

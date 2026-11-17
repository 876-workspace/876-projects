# Agents, instructions and Progressive Docs — shared contract

Plan (reviewed and approved 2026-10-24): https://claude.ai/artifact/RubtsujmzKpGrj2vBack7Q

Every worker reads this file first. It fixes names, shapes and rules so work in
separate worktrees merges cleanly. Do not change it; if something here cannot
work, stop and report why.

## Ground rules for every worker

- W7 works in `/root/projects/876-projects` on `feat/agents-docs-v2`.
- Never use the Supabase or Linear MCP servers, never run `prisma migrate deploy`
  or anything against a remote database, never push, never deploy.
- Match surrounding code: naming, comment density, error catalog usage
  (`src/server/http/errors.ts`), route/controller/service/repository
  split, zod schemas, vitest tests next to the code.
- Full replacement, with no compatibility aliases or redirects. The database is empty. Remove superseded engines and drop only unused storage. Keep git reconciliation, work authorization, delegated launch, transcript capture and runtime/OTLP ingestion.
- Before you finish: `pnpm --filter <each package you touched> typecheck` and
  `pnpm --filter <pkg> test` must pass. Commit on your branch with conventional
  commits (`feat(agents): …`). Do not add any AI attribution lines
  (Co-Authored-By, session links, "Generated with") to commits.

## Naming

| Concept                  | User-facing                      | Code                                         |
| ------------------------ | -------------------------------- | -------------------------------------------- |
| Agent activity           | **Agents** (page title "Agents") | `agent-sessions`, `AgentSession`             |
| One agent's tracked work | agent session                    | `AgentSession` (backed by `Execution`)       |
| Orchestrator → sub-agent | orchestrator / workers           | `parentId`, `rootId`, `depth`                |
| Goal                     | **Goal** / Goals                 | DB, API routes, SDK, permissions keep `goal` |

## Agent sessions (W1 API, W2 MCP, W3 UI)

An agent session **is an `Execution` row** (`prisma/schema/delivery.prisma`).
Its id is the execution id. A root session owns a new `Run` on an `Issue`.
A child session is a child `Execution` (`parentExecutionId`, `delegationDepth + 1`)
on its parent's `Run`. Plan tasks are `RunTask` rows assigned to that execution.

### Migration (W1 only)

`prisma/migrations/20261026090000_agent_sessions/` adding to
`projects_executions` (nullable, no backfill needed):

- `session_title TEXT`
- `session_stage TEXT` (one of `AGENT_SESSION_STAGES`)
- `session_note TEXT`
- `session_outcome TEXT` (one of `AGENT_SESSION_OUTCOMES`)
- `identity_sources JSONB` — `{ harness, harnessVersion, model, reasoningEffort }` each `'observed' | 'reported'`

Mirror the columns in `delivery.prisma` (`sessionTitle`, `sessionStage`, …).
Existing `harnessKey`, `harnessVersion`, `rawModelIdentifier`/`modelKey`,
`reasoningEffort`/`rawReasoningEffort`, `role`, `reportSummary`,
`lastServerActivityAt`, `startedAt`, `finishedAt`, `status` are reused.

### Types — `sdk/src/types/agent-sessions.ts` (W1 writes, others import)

```ts
export const AGENT_SESSION_STAGES = [
  'planning',
  'implementing',
  'verifying',
  'reviewing',
  'blocked',
  'waiting',
] as const
export type AgentSessionStage = (typeof AGENT_SESSION_STAGES)[number]
export const AGENT_SESSION_OUTCOMES = [
  'completed',
  'failed',
  'cancelled',
  'handed_off',
] as const
export type AgentSessionOutcome = (typeof AGENT_SESSION_OUTCOMES)[number]
export type AgentSessionState = 'active' | 'idle' | 'stalled' | 'ended'
export const AGENT_SESSION_ACTIVE_MS = 2 * 60_000
export const AGENT_SESSION_IDLE_MS = 15 * 60_000
export type AgentIdentitySource = 'observed' | 'reported'
export type AgentSessionTaskStatus =
  'pending' | 'in_progress' | 'done' | 'skipped'

export interface AgentIdentityField {
  value: string | null
  source: AgentIdentitySource | null
}
export interface AgentSessionIdentity {
  harness: AgentIdentityField
  harnessVersion: AgentIdentityField
  model: AgentIdentityField
  reasoningEffort: AgentIdentityField
  role: string | null
}
export interface AgentSessionTask {
  id: string
  title: string
  status: AgentSessionTaskStatus
  position: number
}
export interface AgentSession {
  id: string
  rootId: string
  parentId: string | null
  depth: number
  projectId: string
  issueId: string
  issueKey: string | null
  runId: string
  goalId: string | null
  title: string
  stage: AgentSessionStage
  state: AgentSessionState
  outcome: AgentSessionOutcome | null
  summary: string | null
  note: string | null
  identity: AgentSessionIdentity
  taskCounts: { total: number; done: number }
  currentTask: string | null
  tasks?: AgentSessionTask[]
  startedAt: string // ISO
  lastActivityAt: string | null // ISO
  endedAt: string | null // ISO
  children?: AgentSession[]
}

/** Pure; used by API and UI. ended if outcome/finishedAt; else by lastActivityAt age. */
export function agentSessionState(
  input: {
    endedAt: string | null
    lastActivityAt: string | null
    startedAt: string
  },
  now?: number
): AgentSessionState

export interface StartAgentSessionInput {
  title: string // ≤ 200 chars
  plan?: string[] // ≤ 50 steps, each ≤ 300 chars → RunTasks (pending)
  stage?: 'planning' | 'implementing' // default 'implementing'
  projectId?: string
  projectKey?: string // either; required for a root session
  issueKey?: string // ONLY when the user explicitly names existing work; otherwise a new Issue is always created
  goalId?: string // goal id; links the new Issue
  parentSessionId?: string // child session: no new Issue/Run; nests under parent
  summary?: string // optional Issue description lead
  identity?: {
    harness?: string
    harnessVersion?: string
    model?: string
    reasoningEffort?: string
    role?: string
    source?: AgentIdentitySource // default 'reported'
  }
}
export interface UpdateAgentSessionInput {
  stage?: AgentSessionStage
  note?: string // ≤ 1000
  tasks?: { title: string; status: AgentSessionTaskStatus }[] // full replacement; match existing by normalized title to keep ids
  identity?: StartAgentSessionInput['identity'] // an 'observed' value always overwrites 'reported'; never the reverse
}
export interface EndAgentSessionInput {
  outcome: AgentSessionOutcome
  summary: string /* ≤ 2000 */
}
export interface ListAgentSessionsQuery {
  rootId?: string
  projectId?: string
  state?: 'live' | 'ended' | 'all' // live = active|idle|stalled; default 'live'
  harness?: string
  limit?: number // roots; default 50, max 200
}
export interface AgentSessionStartResult {
  session: AgentSession
  url: string // app link to the Agents page focused on this session
  workerBrief: string // worker tracking instructions
}
```

### Rules

- **Never search or reuse by title.** A root start without `issueKey` always
  creates a new Issue (through the existing issue creation service, with the
  normal identifier/numbering) and a new Run. With `issueKey`, it creates a new
  Run on that Issue. There is no fuzzy matching anywhere in this path.
- A child start requires `parentSessionId`; project/issue/run come from the
  parent. Depth limit: reuse the existing delegation max depth.
- Start is one DB transaction: Issue (if any), Run, Execution (`status:
'running'`, `startedAt`, `lastServerActivityAt`), RunTasks.
- **Liveness is server-decided.** Requests carrying header
  `x-876-agent-session: <executionId>` touch `lastServerActivityAt`
  (throttled: at most once per 15 s per session, in-memory), via a small
  Express middleware mounted for all authenticated routes. Unknown or foreign
  ids are ignored silently. No leases, no heartbeat endpoint.
- End sets `status: 'completed' | 'failed' | 'cancelled'` (handed_off →
  `completed`), `finishedAt`, `sessionOutcome`, `reportSummary`. Ending a root
  completes its Run; ending a root with live children leaves the children
  alone.
- Identity: the MCP sends the harness from the MCP `initialize`
  `clientInfo` as `source: 'observed'`; model/effort usually `reported`.

### HTTP (W1) — internal-key + `requireModules('delivery')`, like `harness-session.routes.ts`

| Method | Path                                         | Body / query              | Response                                                                                |
| ------ | -------------------------------------------- | ------------------------- | --------------------------------------------------------------------------------------- |
| POST   | `/delivery/agent-sessions`                   | `StartAgentSessionInput`  | `AgentSessionStartResult` (201)                                                         |
| GET    | `/delivery/agent-sessions`                   | `ListAgentSessionsQuery`  | `{ sessions: AgentSession[] }` roots with `children` (recursive), newest activity first |
| GET    | `/delivery/agent-sessions/:sessionId`        | —                         | `AgentSession` with `tasks` and `children`                                              |
| POST   | `/delivery/agent-sessions/:sessionId/update` | `UpdateAgentSessionInput` | `AgentSession` with `tasks`                                                             |
| POST   | `/delivery/agent-sessions/:sessionId/end`    | `EndAgentSessionInput`    | `AgentSession`                                                                          |

Errors use the error catalog with new codes under an `agent-sessions/` namespace
(`agent-sessions/not-found`, `agent-sessions/ended`, `agent-sessions/project-required`,
`agent-sessions/issue-not-found`, `agent-sessions/depth-exceeded`).

### SDK (W1) — `sdk/src/resources/agent-sessions.ts`

`client.agentSessions.start(input)`, `.list(query)`, `.retrieve(id)`,
`.update(id, input)`, `.end(id, input)`, following the existing resource
pattern (see `resources/delivery.ts`). The SDK accepts an optional
`agentSessionId` request option or client-level default that sets the
`x-876-agent-session` header on every request.

### MCP (W2)

New tools (file `mcp/src/agent-session-tools.ts`), short
descriptions, small zod schemas:

| Tool             | Input                                                                                                                               | Notes                                                                                                                                                                                   |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `projects_session start`  | `title`, `plan?`, `stage?`, `project?` (key or id), `issue?`, `goal?`, `parent?`, `model?`, `reasoningEffort?`, `role?`, `harness?` | `harness` defaults to observed `clientInfo`. Remembers the returned id as this MCP process's **current session** (root only — a call with `parent` never replaces the current session). |
| `projects_session update` | `session?`, `stage?`, `note?`, `tasks?`                                                                                             | `session` defaults to current                                                                                                                                                           |
| `projects_session end`    | `session?`, `outcome`, `summary`                                                                                                    | clears current if it was current                                                                                                                                                        |
| `projects_read resource session`  | `root?`, `project?`, `state?`                                                                                                       | compact text tree                                                                                                                                                                       |

- Every outgoing API request from the MCP sets `x-876-agent-session` to the
  current session (or the explicit `session` argument).
- Harness detection: map `clientInfo.name` → harness key (`claude-code`,
  `codex`, `opencode`, `cursor`, `cline`, `kilo-code`, `gemini-cli`, `windsurf`,
  `zed`, `vscode`, `muse`; unknown → lower-kebab of the raw name). Keep the raw
  name and version.
- Every caller sees the same six tools (`projects_context`, `projects_read`,
  `projects_write`, `projects_describe`, `projects_workflow`, `projects_session`);
  authorization is per operation. Session tracking is `projects_session` with
  `start`, `update` and `end`; documentation is the `docs.check` and `docs.write`
  workflows.
- One instruction text for every caller, from one source file;
  tests: word budget, no reference to any repo path that does not exist, no
  words "mandatory", "never skip", "fallback", "disclose".
- Remove the per-result tracking reminder block for the `agent` profile;
  instead, a single line when a write tool runs with no current session:
  `No 876 session yet — call projects_session start when you begin implementation.`

## Progressive Docs (W4)

### Templates — `sdk/src/docs-templates.ts`

```ts
export const DOCS_UNIT_KINDS = [
  'overview',
  'architecture',
  'module',
  'endpoint',
  'data-model',
  'symbol',
  'component',
  'cli-command',
  'config',
  'error',
  'event',
  'job',
  'concept',
  'how-to',
  'decision',
] as const
export type DocsUnitKind = (typeof DOCS_UNIT_KINDS)[number]
export interface DocsTemplateField {
  name: string
  type: string
  required: boolean
  description: string
}
export interface DocsTemplate {
  kind: DocsUnitKind
  title: string
  modeledOn: string
  mode: DocsMode
  fields: DocsTemplateField[]
  sections: string[]
}
export const DOCS_TEMPLATES: Record<DocsUnitKind, DocsTemplate>
/** One compact text block (~60-120 tokens) for agents. */
export function compactDocsTemplate(kind: DocsUnitKind): string
export const DOCS_PROJECT_TYPES = [
  'web-app',
  'service-api',
  'library-sdk',
  'ui-kit',
  'cli',
  'mobile-desktop',
  'game-engine',
  'data-pipeline',
  'infrastructure',
  'embedded',
] as const
export type DocsProjectType = (typeof DOCS_PROJECT_TYPES)[number]
export interface DocsContainerProfile {
  path: string
  name: string
  type: DocsProjectType
  prototype: boolean
  signals: string[]
}
export interface DocsProjectProfile {
  containers: DocsContainerProfile[]
  classifiedAt: string
  detectorVersion: string
}
/** unit key: `${kind}:${container}/${name}` */
export function docsUnitKey(
  kind: DocsUnitKind,
  container: string,
  name: string
): string
```

Fields and sections per kind follow the plan's template table (Stripe/OpenAPI
for endpoint, Radix/shadcn/Tailwind for component, clig.dev for CLI, Firebase
for error, Nygard for decision, …).

### Migration — `20261026100000_docs_units`

- `projects_docs_pages`: `unit_kind TEXT`, `unit_key TEXT`, `source_anchors JSONB`
  (`[{ path, symbol?, hash? }]`), `unit_status TEXT` (`stub|draft|verified|stale`);
  unique `(tenant_id, project_id, unit_key)` where `unit_key` is not null.
- `DocsProjectConfig`: `profile JSONB` (`DocsProjectProfile`), `repo_writes BOOLEAN NOT NULL DEFAULT false`.
  (Check the actual table/model names in `docs.prisma` and follow them.)

### HTTP (internal-key, `requireModules('docs')`, existing docs router style)

| Method | Path                              | Body                                                                                                                                                                                  | Response                                                                                                                                                                                                                             |
| ------ | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| POST   | `/docs/projects/:projectId/check` | `{ paths: { path, hash? }[] (≤ 200), profile?: DocsProjectProfile }`                                                                                                                  | `{ profile: DocsProjectProfile \| null, repoWrites: boolean, covered: { path, units: { unitKey, kind, title, status, stale }[] }[], missing: { path, suggestedUnitKey, kind }[], templates: Partial<Record<DocsUnitKind, string>> }` |
| POST   | `/docs/projects/:projectId/units` | `{ batchId, units: { unitKey, kind, title, summary, fields, sections: { heading, markdown }[], sources: { path, symbol?, hash? }[], confidence: 'observed' \| 'inferred' }[] (≤ 8) }` | `{ published: { unitKey, pageId, status }[], replayed: boolean }`                                                                                                                                                                    |

- `check` saves `profile` only when none is stored. It returns no page bodies.
  `stale` = a stored anchor for that path has a different hash. `missing` uses
  path conventions only (routes → endpoint, `components/` → component, `bin`/cli → cli-command,
  `errors.ts` → error, `.env.example` → config, `prisma/schema` → data-model, else module).
  `templates` contains compact templates only for kinds in `missing`.
- `units` publishes through the existing atomic publication path (idempotent
  on `batchId`, workspace-observation evidence, provenance per section with
  `origin: confidence === 'observed' ? 'code-derived' : 'agent-inferred'`).
  New unit pages are placed under the container's page (create it as a module
  stub when absent).

### MCP (W4 writes `mcp/src/docs-unit-tools.ts`; W2 lists them in the `agent` profile)

- the `docs.check` workflow with `{ paths, project? }`: hashes files locally (sha256 of content,
  first 16 hex), and on the first call for a project with no stored profile,
  classifies from manifests only (workspace config + manifests ≤ depth 3; never
  reads source files) and sends the profile. Returns compact text.
- the `docs.write` workflow with `{ units, project? }`: generates `batchId` (stable hash of the
  payload), posts units.

## Goals (W5)

UI copy, navigation, empty states, page titles: Goal(s) → Goal(s).
MCP: use `goal_*` tool names (`projects_read resource goal`, `projects_read resource goal`, `projects_write resource goal action create`,
`projects_write resource goal action update`) as the canonical names in the `agent` profile; remove the old tool names. Tool descriptions say Goal. Do not rename
Prisma models, API routes, SDK methods, permission namespaces or URLs.

## Addendum A (2026-10-24): roles, worker brief, harness integration

### Roles

- **Orchestrator** (root session). Calls `projects_session start` with the plan. Before
  delegating, it **pre-creates each worker's session**: `projects_session start` with
  `parent=<root>`, `title`, `role: 'worker'` and the worker's harness/model/effort
  (`identity.source: 'reported'`). It pastes the returned `workerBrief` into the
  worker's task prompt. When a worker finishes, the orchestrator updates/ends
  the worker session from the worker's reply if the worker did not. At the end
  it runs the `docs.check` workflow / the `docs.write` workflow once over all changed paths, then
  `projects_session end`.
- **Worker**. Never calls `projects_session start` when it was given a session id. Uses
  `projects_session update(session=<id>)` and `projects_session end(session=<id>, …, changedPaths)`.
  Does not write docs unless its brief says so. Without MCP access it ends its
  final reply with the plain-text trailer from the brief.

### Contract changes

- `AgentSessionStartResult.workerBrief: string`
  (≤ 600 chars), built by the API for **child** sessions (root sessions return a
  brief template the orchestrator can reuse with `{sessionId}`):

  ```
  876 tracking — your session: <childId> (parent <rootId>).
  If you have the 876-projects MCP: projects_session update(session="<childId>", tasks=[…]) as your steps start/finish; projects_session end(session="<childId>", outcome, summary, changedPaths) when done. Do not call projects_session start. Do not write docs.
  If you don't: end your final reply with
  876: OUTCOME=<completed|failed> CHANGED=<comma-separated paths> SUMMARY=<one line>
  ```

- `EndAgentSessionInput.changedPaths?: string[]` (≤ 500, each ≤ 500 chars),
  stored in `Execution.runtimeConfiguration.changedPaths` (merge, no migration).
  `AgentSession.changedPaths?: string[]` returned on retrieve.
- `StartAgentSessionInput.identity.role`: `'orchestrator' | 'worker' | string`;
  a root start defaults to `orchestrator` only when the root later gets a
  child; otherwise null.
- One tool list for every role. A worker's authority over `projects_session`
  (own subtree) and the `docs.check` workflow is enforced per operation, not
  by a smaller tool list. Role defaults are guidance documents (agent, worker,
  orchestrator).
- MCP resources `876://rules/orchestrator` and `876://rules/worker` expose the
  same text for users who want to reference it from AGENTS.md / CLAUDE.md.
- Tool results carry at most one `next:` hint line (e.g. after `projects_session start`:
  `next: keep using your own todo tool; send plan progress with projects_session update`).
- Input leniency (all `session_*` and `docs_*` tools): accept a single string
  where an array is expected, numeric strings for numbers, case-insensitive
  enums, and `snake_case` aliases of camelCase keys. Validation errors name the
  field and list accepted values in one line.
- `projects_read resource session` text output parses worker trailers? No — trailer parsing is
  done by the orchestrator agent, not the server.

### W6 harness integration (after W1 + W2)

`cli`, published as the npm package **`eight76`** with bin
`eight76` (npm names cannot start with a digit; keep the internal workspace
name `@876/agent-runtime`; the only bin is `eight76`):
`eight76 setup` (discover installed harnesses,
ask which, write MCP entry + hooks), `eight76 login` (device flow; until a device
flow endpoint exists, prompt for a platform key and validate it by token
exchange), `eight76 doctor`. Shared credential file
`~/.config/876/credentials.json` (0600: `{ apiKey, apiUrl, projectsApiUrl,
organizationId, userId, projectKey? }`), read by the MCP config loader when env vars are
absent. Hooks (Claude Code, Codex, OpenCode, Cursor, Gemini CLI where the
harness supports them): SessionStart → observed identity; PostToolUse on the
native todo tool → `projects_session update(tasks)` for the bound session (or start one
from the todo list if none); PostToolUse on `projects_session start` → bind native
session id ↔ 876 session in `~/.876/sessions/<nativeId>.json`; SubagentStart /
SubagentStop → child session start/end; Pre/PostCompact → re-inject one line;
SessionEnd → end if still open. Hooks never block and time out in ≤ 2 s.

## W7 replacement storage and retained features

Migration `20261026120000_drop_legacy_runtime` removes guard admission evidence/segments, harness certifications and commit attestations/provenance, plus Docs area sessions, reflex state, obligations, attestations and waivers. It removes seeded Goal issue types; Goals are the Goal entity. No remaining code may reference dropped storage.

HarnessSession, work authorization and DelegationToken remain for authorized delegated launch and transcript capture. Runtime observer identities, scoped ingestion credentials, session bindings, events and projections remain transport infrastructure for OTLP; they do not determine agent-session liveness. Agent sessions use server activity timestamps.

`eight76 login --project <key>` saves an optional default project. Login prompts for it interactively. Hook auto-start prefers PROJECTS_PROJECT_ID / PROJECTS_PROJECT_KEY, then the saved default.

# Live record contract

## Objective

The SDK defines the live records once: their fields, states, limits, expandable paths and requests. The API, command line, MCP and web import them in later phases.

Read `../guidance/02-worker-setup.md` first: where to work, what you may run and what other workers hold.

## Scope

| File | Change |
| --- | --- |
| `sdk/src/types/live-records.ts` | New: types, constants and the text cutter |
| `sdk/src/resources/live.ts` | New: response schemas and the client methods |
| `sdk/src/http.ts` | Lists in a query |
| `sdk/src/client.ts` | `live: createLiveResource(runtime)` beside `agentSessions` (line 134) |
| `sdk/src/index.ts`, `sdk/src/contracts.ts` | Export the types file |
| `.agents/rules/express-api.md` | The naming exception |
| `sdk/src/resources/live.test.ts`, `sdk/src/http.test.ts` | Tests |

Read `../plan.md` and every file in `../decisions` first.

## Current behaviour

- `LiveAgent` in `sdk/src/live-view.ts:14` is the present nested shape. It stays until Phase 5 removes it with its last caller. Do not import from it, except the type `LiveScope`, which moves to the new file and is re-exported from `live-view.ts`.
- `buildClientQuery` (`sdk/src/http.ts:368`) takes one value for each key.
- `sdk/src/resources/agent-sessions.ts` shows how responses are parsed: `openEnum` (line 49) accepts new values, and objects are `.loose()`, so an older tool still reads a newer API.

## Requirements

### 1. Types

`sdk/src/types/live-records.ts`:

```ts
export type LiveScope = 'mine' | 'team'
export const LIVE_STATES = ['queued', 'running', 'finished', 'failed'] as const
export type LiveState = (typeof LIVE_STATES)[number]
export type LiveHealth = 'active' | 'idle' | 'stalled'

export interface LiveAgentCounts {
  queued: number
  running: number
  finished: number
  failed: number
  total: number
}
export interface LiveTodoCounts { done: number; total: number }

export interface LiveList<T> {
  object: 'list'
  url: string
  has_more: boolean
  data: T[]
}
/** A list that can be followed: `cursor` goes to `changes`. */
export interface LiveCursorList<T> extends LiveList<T> { cursor: string | null }

export interface LiveProject { object: 'project'; id: string; key: string; name: string }
export interface LiveGoal { object: 'goal'; id: string; key: string; name: string }
export interface LiveIssue { object: 'issue'; id: string; key: string; title: string; status: string }
export interface LiveBrief { object: 'brief'; id: string; key: string; title: string }
export interface LiveUser { object: 'user'; id: string; name: string | null }
export interface LiveReport {
  object: 'execution_report'
  id: string
  status: string
  result: string | null
  title: string
  summary: string // at most 600 characters
  submitted_at: number
}

interface LiveSession {
  id: string
  title: string
  state: LiveState
  health: LiveHealth | null
  outcome: AgentSessionOutcome | null
  stage: AgentSessionStage
  project: string | LiveProject
  run: string
  user: string | LiveUser | null
  harness: string | null
  model: string | null
  effort: string | null
  machine?: string | null // absent when the viewer may not see it
  account?: string | null // absent when the viewer may not see it
  agent_counts: LiveAgentCounts
  todo_counts: LiveTodoCounts
  current_todo: { id: string; title: string } | null
  activity: { text: string; kind: AgentActivityKind; at: number } | null
  started_at: number | null // null while queued
  last_active_at: number | null
  ended_at: number | null
  todos?: LiveList<LiveTodo> // only when expanded
}
export interface LiveOrchestrator extends LiveSession {
  object: 'live.orchestrator'
  goal: string | LiveGoal | null
  issues: (string | LiveIssue)[]
  issue_keys: string[]
  agents?: LiveList<LiveAgentRecord> // only when expanded
}
export interface LiveAgentRecord extends LiveSession {
  object: 'live.agent'
  parent: string
  orchestrator: string
  issue: string | LiveIssue | null
  issue_key: string | null
  brief: string | LiveBrief | null
  role: string | null
  queue: { reason: string | null; detail?: string | null; since: number } | null
  report: string | LiveReport | null
}
export interface LiveTodo {
  object: 'live.todo'
  id: string
  agent: string
  title: string
  status: AgentSessionTaskStatus // pending, in_progress, done or skipped
  done: boolean
  position: number
  started_at: number | null
  completed_at: number | null
  updated_at: number
}
export interface LiveDeleted {
  object: 'live.orchestrator' | 'live.agent'
  id: string
  deleted: true
}
```

`LiveAgent` is taken until Phase 5, so the interface is `LiveAgentRecord` until then. Phase 5 renames it to `LiveAgent`.

Rules of the values:

| Field | Rule |
| --- | --- |
| `health` | Null unless `state` is `running` |
| `outcome` | Null unless `state` is `finished` or `failed`. It can be null there too |
| `issues`, `issue_keys` | Same order and length, at most 5. Empty for a session without an Issue |
| `parent` | Id of the direct parent, also when the viewer cannot read that parent |
| `queue` | Null unless `state` is `queued`. `detail` is absent when the viewer may not see it |
| `current_todo` | The first todo in progress by position, else null |

### 2. Constants

```ts
export const LIVE_LIMITS = {
  orchestrators: { default: 10, max: 50 },
  agents: { default: 20, max: 100 },
  todos: { default: 50, max: 50 },
  changes: { default: 50, max: 100 },
  /** Records of an expanded list, and the highest limit of a request that expands one. */
  expanded: 10,
} as const
export const LIVE_SIZES = {
  orchestrator: 1_600, agent: 1_600, todo: 600,
  orchestratorsOfExample: 6_000, agentsPage: 24_000,
} as const
export const LIVE_TEXT = { title: 120, activity: 120, todoTitle: 300, reportSummary: 600 } as const
export const LIVE_CURSOR_MAX_AGE_SECONDS = 3_600

/** Cuts at the limit, the "…" included. */
export function liveText(value: string, max: number): string
```

`liveText` must not cut a surrogate pair in half.

### 3. Paths of `expand[]`

```ts
export const LIVE_AGENT_EXPAND = ['project', 'issue', 'brief', 'report', 'user', 'todos'] as const
export const LIVE_ORCHESTRATOR_EXPAND = [
  'project', 'goal', 'issues', 'user', 'todos', 'agents',
  ...LIVE_AGENT_EXPAND.map((path) => `agents.data.${path}` as const),
] as const
```

A list request writes them with `data.` in front (`data.goal`, `data.agents.data.todos`), a request for one record without it. `agents.data.todos` also expands `agents`. Export one function that the API uses, and test it:

```ts
/** The paths without the leading `data.`, or the first path that cannot be expanded. */
export function parseLiveExpand(
  input: readonly string[],
  allowed: readonly string[],
  list: boolean
): { paths: ReadonlySet<string>; invalid: null } | { paths: null; invalid: string }
```

### 4. Lists in a query

`query` in `ClientRequestInit`, `buildClientQuery` and `resolveClientUrl` also takes `readonly string[]`. A list `expand: ['a', 'b']` becomes `expand[]=a&expand[]=b` in the URL (encoded by `URLSearchParams`), and an empty list adds nothing. All other values stay as they are.

### 5. Client

`createLiveResource(runtime)`, mounted as `projects.live`:

```ts
live.orchestrators.list(org, query?, options?)      // Result<LiveCursorList<LiveOrchestrator>>
live.orchestrators.retrieve(org, id, query?, options?)
live.orchestrators.agents(org, id, query?, options?) // Result<LiveCursorList<LiveAgentRecord>>
live.agents.retrieve(org, id, query?, options?)
live.agents.todos(org, id, query?, options?)         // Result<LiveList<LiveTodo>>
live.changes(org, query, options?)                   // Result<LiveCursorList<LiveOrchestrator | LiveAgentRecord | LiveDeleted>>
```

The query types have the names of the plan's table "Requests" in snake_case, for example `{ starting_after?: string; expand?: readonly string[] }`. Ids go through `encodeURIComponent`. The schema of `changes` first looks for `deleted: true`, then at `object`. A record with an unknown `object` is kept as it is, not refused.

### 6. Naming exception

In `.agents/rules/express-api.md`, after "Zod is the contract source", add a short paragraph: the paths under `/delivery/live` use snake_case for fields and parameters, because the owner chose that format on 2026-12-25; no other new path does.

## Constraints

- No conversion between spellings in any layer.
- No version field.
- The types file has no imports that pull server code into the browser: `sdk/src/contracts.ts` is used there.

## Out of scope

The API, and any caller.

## Verification

Tests to write:

- `parseLiveExpand`: a list path without `data.`, a record path with it, an unknown path, `agents.data.todos` that also gives `agents`.
- `buildClientQuery` with a list, an empty list and a plain value together.
- `live.changes` parses a live record, a deleted one and an unknown field without an error.
- `liveText` at the limit, one over, and with an emoji at the cut.

Commands: `pnpm --filter @876/projects exec vitest run` with the changed test files and `src/client.test.ts`, then `pnpm --filter @876/projects typecheck` and `pnpm check:instructions`.

## Deliverables

The code, the tests, a changeset for `@876/projects` (minor), and `plans/live-view-data/reports/02-live-record-contract.md`.

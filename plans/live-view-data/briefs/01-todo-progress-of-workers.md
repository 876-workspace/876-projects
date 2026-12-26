# Todo progress of workers

## Objective

The current todo of a worker follows its work. A Claude worker is told how to send its todos and is reminded when they are old. A Codex plan without a status shows its first open item as the current one.

Read `../guidance/02-worker-setup.md` first: where to work, what you may run and what other workers hold.

## Scope

| File | Change |
| --- | --- |
| `sdk/src/agent-types.ts` | A second todo line for Claude Code |
| `cli/src/daemon/launch/worker-prompt.ts` | Choose the line by coding tool |
| `cli/src/native-worker-command.ts` | Pass the coding tool |
| `sdk/src/agent-session-state.ts` | One field in `SessionState` |
| `cli/src/integration/hook-normalize.ts`, `hook-run.ts` | The reminder |
| `cli/src/integration/hook-todos.ts` | New: the pure part of the reminder |
| `cli/src/daemon/taps/codex-stream.ts` | Status of Codex items |
| The tests beside these files | |

Read `../plan.md`, `../research/01-why-todos-stay-on-the-first-item.md`, `../decisions/D07-todos-of-claude-workers.md` and `../guidance/01-todo-lines-for-workers.md` first.

## Current behaviour

- `SHARED_AGENT_LINES.todo` (`sdk/src/agent-types.ts:161`) is in every launch prompt, through `buildLaunchPreamble` (`cli/src/daemon/launch/worker-prompt.ts:100`). It tells Claude workers to use a tool that `claude -p` does not have.
- `buildLaunchPreamble` gets `harness` from `cli/src/daemon/delegations.ts:937`. The calls in `cli/src/native-worker-command.ts:131` and `cli/src/daemon/run-command.ts:578` must be checked: the first does not pass it.
- `handleNotices` (`cli/src/integration/hook-run.ts:594`) runs after every tool of Claude Code. It is synchronous, so its text reaches the agent, and it reads only a local file for a session that does not delegate. Its event already has `toolName`, `toolInput` and `agentId` (`hook-normalize.ts:201`).
- `mapTodoItems` (`cli/src/daemon/taps/codex-stream.ts:112`) gives an item `completed` or `pending` when it has no `status`. The recorded stream `cli/src/daemon/taps/__fixtures__/codex-exec.jsonl`, lines 13 to 15, shows that real items have only `text` and `completed`.

## Requirements

### 1. Launch prompt

Add `todoWithSession` to `SHARED_AGENT_LINES` with the text "Launch prompt, Claude Code" from the guidance file, word for word. `todo` keeps its text.

| Coding tool | 876 tools in the route | Line in the prompt |
| --- | --- | --- |
| Claude Code | Yes | `todoWithSession` |
| Claude Code | No (`includeBriefBody`) | None: it has neither tool |
| Any other, or unknown | Either | `todo` |

Compare with `harnessCatalogKey(harness) === 'claude-code'` (`sdk/src/ai-catalog/seed/harnesses/harness-names.ts:78`), so that every spelling of the tool matches. Pass `harness` in every call of `buildLaunchPreamble`. The rule is the same for every agent type.

### 2. Clock of the todo list

Add to `SessionState`:

```ts
  /** When this session last sent its todo list, for the reminder of launched Claude workers. */
  todoList?: {
    /** Time (ms) of the last list, or of the first tool use when there is no list yet. */
    at: number
    /** Title of the todo in progress in that list. */
    current?: string
    /** False until a list was sent. */
    sent: boolean
    remindedAt?: number
  }
```

New file `cli/src/integration/hook-todos.ts`, without input or output:

```ts
export const TODO_REMINDER_MS = 15 * 60_000

/** What one tool use does to the clock, and the reminder it earns, if any. */
export function todoReminder(
  previous: SessionState['todoList'],
  use: { list: { title: string; status: string }[] | null },
  now: number
): { next: NonNullable<SessionState['todoList']>; text: string | null }
```

| Previous | Tool use | Next | Text |
| --- | --- | --- | --- |
| None | Not a list | `{ at: now, sent: false }` | None |
| Any | A list with items | `{ at: now, sent: true, current }`, without `remindedAt` | None |
| Any | An empty list | `{ at: now, sent: false }` | None |
| Younger than 15 minutes | Not a list | Unchanged | None |
| 15 minutes or older, `remindedAt` absent or at least 15 minutes ago | Not a list | `remindedAt: now` | Reminder |
| 15 minutes or older, `remindedAt` less than 15 minutes ago | Not a list | Unchanged | None |

`current` is the first item in progress. Without one, the reminder names the first pending item, and without that it uses the text for no list. The two texts are in the guidance file. `{minutes}` is rounded down.

### 3. Reminder in the hook

In `handleNotices`, before the notices of children:

- Only for harness `claude-code`, when `isLaunchedEnv(deps.env)` (`sdk/src/agent-lineage.ts:27`) and the event has no `agentId`. Interactive sessions and sub-agents never see it.
- The list of the use is `toolInput.tasks` when the tool is `projects_session` and `tasks` is an array. Export `isProjectsTool` from `hook-normalize.ts` for this. For `TodoWrite` it is `mapNativeTodos(toolName, toolInput)`. For `TaskCreate` and `TaskUpdate`, treat the use as a list with the items of `state.tasks`. This keeps the reminder quiet if a later version of Claude Code gets its own tool back.
- Decide inside `updateState` (`sdk/src/agent-session-state.ts:152`), which holds the lock of the session. Two hooks that run at the same moment then give one reminder. Write only when `next` differs from what is stored.
- A worker with a live tap can have no stored state. Use `{ harness }` as the base of `updateState`.
- No network call. If the file cannot be read or written, return no reminder and let the notices go on.
- Return the reminder and the notices as one `contextOutput(harness, 'tool', ...)`, the reminder first, with a line break between them. Change `noticeContext` as little as possible: it can return the block, and its three callers wrap it.

### 4. Codex items

In `mapTodoItems`, when no item of the list has a `status` and at least one is not completed, the first that is not completed becomes `in_progress`. A list in which any item has a `status` stays as it is.

| Items | Result |
| --- | --- |
| `{completed: true}`, `{completed: false}`, `{completed: false}` | completed, in_progress, pending |
| `{completed: true}`, `{completed: true}` | completed, completed |
| `{completed: true}`, `{status: "pending"}` | completed, pending |

## Constraints

- The hook stays fast: one read of the state file as today, and a write only when the clock changes.
- Do not guess progress from files or commits.

## Out of scope

- Switching on the native tools of Claude Code with an environment variable. The orchestrator tries that after the plan.
- The server. It stores what it gets.

## Verification

Tests to write:

- `hook-todos.test.ts`: the table above as cases, with a fixed `now`.
- `hook-notices.test.ts`: a launched Claude worker with a list of 16 minutes ago gets the reminder once, and the next tool use gets none. A sub-agent event, an interactive session and a Codex session get none. Follow the setup of the file, which uses a temporary home folder.
- `codex-stream.test.ts`: replay the three `todo_list` lines of the fixture and check the statuses.
- `worker-prompt.test.ts`: one case for Claude Code with the new line and without the old one, and one without 876 tools and without any todo line. The exact prompts at lines 30, 51 and 151 name no tool, so they keep the old line.

Commands: `vitest run` in `cli` and `sdk` for the changed test files, then `pnpm --filter @876/projects typecheck` and `pnpm --filter @876/agent-runtime typecheck`.

## Deliverables

The code, the tests, a changeset for `@876/projects` and `@876/agent-runtime` (patch), and `plans/live-view-data/reports/01-todo-progress-of-workers.md`.

# Context without repeats

## Objective

An orchestrator always knows, in a few lines, which machines, accounts and models it can use. Each fact comes once, and `projects_context` stays within 10,000 characters.

## Scope

- `mcp/src/gateway/context.ts`: `buildContext`, from the line `const quota =` to its end
- `mcp/src/gateway/session.ts`: `handleSession`
- `sdk/src/fleet-digest.ts`: `accountEntries`, `renderLines`
- `mcp/src/gateway/context.test.ts`, `session.test.ts`, `sizes.test.ts`, `sdk/src/fleet-digest.test.ts`

Read D01 and D07 first. Phase 2 gives accounts their observed plan and models.

## Current code

`buildContext` adds three descriptions of the same accounts and machines:

| Part | Holds | When |
| --- | --- | --- |
| `fleet` | `{ text, data: { revision, changed, lines } }`; `lines` is the text again | Orchestrators and agents, without `include` or with a `fleet` revision |
| `quota` | `{ text, data }`; `data` has every window with its raw fields and `windowLines`, the same again as text | Without `include` |
| `fleetContext` | Every account with every window, and every machine | Always, except for workers |

None of them names the models that an account can run.

## Requirements

### 1. One fleet part

Remove `quota` and `fleetContext` from the summary answer. `fleet` becomes the only part:

```ts
type FleetAnswer = {
  revision: string
  /** full: everything. changes: only what differs from what this session was told. none: nothing did. */
  kind: 'full' | 'changes' | 'none'
  machines?: { name: string; online: boolean; running: number; slots: number | null; freeGb: number }[]
  accounts?: {
    name: string                      // "agy2"
    tool: string                      // "agy"
    plan: string | null               // "free"
    /** Model families it can run now; null when not known. */
    models: string[] | null           // ["Gemini Helium", "Gemini Hydrogen"]
    state: 'ready' | 'low' | 'out' | 'signed-out' | 'unknown'
    /** The fullest limit, such as "weekly 88% used". */
    tightest: string | null
    /** When it can work again, or when the tightest limit resets. ISO time. */
    resetsAt: string | null
    note?: string                     // only when the reading is old or failed
  }[]
  gone?: string[]
  more: string
}
```

- Build it from `deps.readFleetContext` and the digest. Take each state from the existing functions. Do not calculate a second one.
- `low` means less than 10% left.
- Accounts are ordered: `ready`, `low`, `unknown`, `out`, `signed-out`.
- The text has one line per machine and account, made from the same object: `agy2 (agy, free): ready, weekly 4% used; runs Gemini Helium, Gemini Hydrogen`.
- `more` is `projects_context {"include":["fleet"],"view":"detail"}`. This returns every window, once.

### 2. The caller does not have to remember a revision

- The MCP server keeps what each session was told last, in `fleetCursors`. Key it by the session as well as by the revision.
- The first answer of a session is `full`. Later ones are `changes` or `none`, without the `fleet` input.
- With `none`, the part is left out.
- `fleet: "full"` asks for everything again. An agent needs this after its own context was shortened.
- This holds for every call of `projects_context` by an orchestrator or agent, also with `include`. Workers get no fleet part.
- When the fleet cannot be read: `{ revision: "unknown", kind: "full", note: "Fleet could not be read." }`. What the session was told stays unchanged.

### 3. Changes that count

In `fleet-digest.ts`, an account's `value` decides whether it changed. Today it has the state, the remaining share in steps of 10%, the reset and "stale". Change it to: state, plan, sorted model families, reset time in steps of five minutes, and the step of the remaining share: above 30%, 10 to 30%, below 10%. A line for a changed account ends with the reason when the plan or the models changed: `(was pro; Gemini Neon gone)`.

A machine's memory counts as changed only when it crosses the lower limit for a new worker. Search for the constant that the queue uses.

### 4. No text inside the data

A section's data is its data and not `{ text, data }`. When a section has only text, its data is `{ text }`. Search for readers first: `git grep -nE "structuredContent.*(assignment|guidance|project|docs)" -- mcp cli`. Change each, and list them in the report. A section that failed is `{ unavailable: "<reason>" }`.

### 5. A limit for the data

When the data is longer than `ANSWER_LIMITS.context`, shorten in this order until it fits:

1. `guidance.optional`, then `guidance.recommended`: only the names.
2. `docs`: 5 pages.
3. `fleet.accounts`: accounts that are `out` or `signed-out` become one line, `out: ["codex until 26 Dec 21:58"]`.

Never shorten the assignment, the report contract, a required rule, or an account that is ready.

### 6. Session

`start` adds the same `fleet` part, `full`. `update` adds `changes`, if there are any. `end` adds nothing, and answers with `sessionId`, `key`, `outcome`, `url` and warnings. The limit `session` in `limits.ts` applies without the fleet part. Correct the case in `sizes.test.ts` for this.

## Cases

| Call of an orchestrator | Fleet part |
| --- | --- |
| First context or session start | `full` |
| Second context, nothing changed | None |
| `agy2` went from Pro to free since | `changes` with `agy2`, its models and the reason |
| `include: ["assignment"]`, one account is out since | `changes` with this account |
| `fleet: "full"` | `full` |
| Two sessions through one server | Each gets its own changes |
| Worker | None |

## Constraints

- Change only what this Brief names. Do not reformat or move other code.
- Do not commit, push, stash, switch branches or start other agents. The orchestrator commits after a review.
- No compatibility paths and no version fields.
- Follow `.agents/rules/testing.md`. Never weaken a test to make it pass. If an old test expects the old answer, change it and name it in the report.
- If a line named here has moved, search for the function name. If the function is gone, stop and write that in the report.
- Guidance texts and required rules keep their content.
- Private accounts of other people stay hidden, as in `delivery.fleet-access.ts`.

## Out of scope

Hooks and waits (Phase 4).

## Verification

- Each row as a test. One test that no string of 40 characters or more occurs twice in the data of the fixed answer.
- `fleet-digest.test.ts`: a plan change, a lost model, 31% to 29%, 58% to 52% which is no change.
- Remove `it.fails` from the cases of phase 3 in `sizes.test.ts`.
- The changed test files, and the typecheck of `sdk`, `mcp` and `cli`.

## Deliverables

The code, the tests, a changeset, and `plans/leaner-agent-calls/reports/03-context-without-repeats.md` with the sizes before and after.

# Filters in plain words

## Objective

A person or an agent types what they look for, and sees the filter that it became.

## Scope

Read D01 first.

- `sdk/src/issue-filter-words.ts`, new, beside `sdk/src/issue-list-filters.ts`
- `apps/api/src/modules/issues/issue-filter-references.ts`, and one route for names
- `src/design-system/views/record-search.tsx`, `src/components/ui/views/use-resource-view.ts`
- `cli/src/operator/issues.ts`, `mcp/src/schemas.ts` (`issuesListSchema`), `mcp/src/handlers.ts`

## Requirements

### 1. Parser

```ts
export type IssueWords = {
  /** The input of `issueListQuery`: the same filters as the command line. */
  filters: z.infer<typeof issueListFilters>
  order?: 'priority' | 'created' | 'updated' | 'completed'
  /** Words that were not understood, in their order. They search the title. */
  rest: string
  /** Where each condition came from, for the display. */
  parts: { text: string; start: number; end: number; field: string }[]
}
export type WordNames = {
  types: Named[]; statuses: Named[]; labels: Named[]; teams: Named[]
  people: Named[]; goals: Named[]; cycles: Named[]; releases: Named[]; projects: Named[]
}
export function readIssueWords(text: string, names: WordNames, now: Date): IssueWords
```

It is a pure function. It never throws, and it never changes a condition that it did not read.

### 2. Words

| Words | Filter |
| --- | --- |
| open, active | `state: open` |
| closed, done, finished, completed | `state: completed` |
| canceled, cancelled | `state: canceled` |
| in progress, started | `state: started` |
| not started, todo, to do | `state: unstarted` |
| bug, bugs, and each type by name, also in the plural | `type` |
| urgent, high priority, low priority, no priority | `priority` |
| my, mine, assigned to me | `assignee: me` |
| created by me, I created | `creator: me` |
| assigned to Ana, by Ana, Ana's | `assignee`, `creator`, `assignee` |
| unassigned, nobody | `assignee: none` |
| no label, no goal, no cycle | `none` for the field |
| blocked, not blocked | `blocked` |
| label billing, labelled billing, #billing | `label` |
| in Launch, goal Launch, release 2.1, team Web | The field whose record has that name |
| this cycle, current cycle | `cycle: active` |
| today, yesterday, this week, last week, this month, last 3 days | A date |
| since Monday, since 3 December | A date |
| due this week, overdue | `dueBefore`; `overdue` also sets `state: open` |
| newest, oldest, by priority | The order |

Rules:

- Longest match first. Text in quotation marks is never read: it is searched.
- Upper and lower case are the same. Filler words ("issues", "from", "that are", "the", "with", "and") are dropped, only beside a word that was understood.
- A date belongs to the state in front of it: "closed last week" is `completedAt`, "created last week" and "new this week" are `createdAt`, "updated today" is `updatedAt`. With no such word it is `createdAt`, and for `state: completed` it is `completedAt`.
- "last week" is the calendar week before this one, in the person's time zone. Use the ranges in `sdk/src/views/dates.ts`. `issueListFilters` has only "since", so add `createdBefore`, `updatedBefore` and `completedBefore` to it, for the command line and the agent tools too.
- A name that fits several records of one field becomes a condition with all of them. A name that fits several fields is not read, and stays in `rest`.
- "not" is understood only in "not started" and "not blocked".

| Text | Result |
| --- | --- |
| `open bugs from last week assigned to me` | state open, type bug, created last week, assignee me |
| `urgent unassigned` | priority urgent, assignee none |
| `closed this week by priority` | state completed, completed this week, order priority |
| `login error bugs` | type bug, rest "login error" |
| `"open bugs"` | rest "open bugs" |
| `bugs in Launch or Billing` | type bug, rest "in Launch or Billing" |

### 3. Names

The web app has types, statuses, labels and teams from `/view-fields`. People, goals, cycles, releases and projects are searched. Add `POST /issues/read-words` with `{ text, project? }`: it finds the names that the text may mean among records the caller may read, runs `readIssueWords` with them, and answers `IssueWords`. All three interfaces use this route, so that they agree. A name of a record that the caller cannot read stays in `rest`, and nothing says that it exists.

### 4. Web app

- The search of the Issue lists takes the words. While a person types, a line below shows what was understood: `Open · Bug · Created last week · Assigned to me`, and `Search for "login"` for the rest.
- Enter applies it: the conditions join the filter in the address as chips that can be changed, and the rest stays in the search. The view stays as it is; "open" in the view "Completed" replaces the state, with the line saying so.
- Escape, or Shift and Enter, searches for the text as typed.
- The placeholder is `Search, or type "open bugs from last week"`.
- The press of `/` focuses it, when no other field has the focus. If the key is used already, keep the existing use and leave this out.
- Without conditions in the text, the search works as today, also without the route.

### 5. Command line and agent tools

- `eight76 issues list "open bugs from last week"`: the first line says what was understood.
- `issue.list` gets `words`, which can stand beside other filters. A named filter wins over a word for the same field. The answer starts with `Read as: state open, type bug, created last week.`

## Constraints

- No model, no request to another service, and no stored text.
- The filter in the address stays the only state of the list.

## Out of scope

Languages other than English, "or", and other lists.

## Verification

- A test of the parser for each row of both tables, for a name that is also a word ("Open" as a label), a text of 500 characters, and only spaces.
- An API test: a private goal is not named and not used.
- A component test: Enter, Escape, and a change of the text while an answer is on its way.
- Screenshots at 390 and 1440 pixels, light and dark.
- The typecheck of `sdk`, `apps/api`, `cli`, `mcp` and the web app.

## Deliverables

The code, a changeset, and `reports/03-filters-in-plain-words.md`.

# Match counts

## Objective

Beside each value of a filter a person sees how many Issues it gives.

## Scope

Read D02 first.

- `apps/api/src/platform/views/list-counts.ts`, `apps/api/src/modules/issues/issue-view-fields.ts` (`ISSUE_GROUP_COLUMNS`), `issue-view-reads.ts` (`counts`, `countByColumn`)
- `sdk/src/list-views.ts`, `sdk/src/resources/issues.ts`
- `src/design-system/views/filter-panel.tsx`, `filter-value-input.tsx`, `option-picker.tsx`, `relation-picker.tsx`, `src/components/ui/views/use-resource-view.ts`

## Requirements

### 1. API

- The request for counts by group exists. Add `without=<field>`: conditions on that field are left out of `filter`. Only conditions in the outermost "and" group are left out. When the field also stands inside an "or" group, answer without numbers: `data: []` and `partial: true`.
- Add `creator` to the columns that can be grouped, and two fields that need their own query:

| Field | How |
| --- | --- |
| `label` | Group the table of Issue labels, joined to the Issues that match |
| `none` for each field that can be empty | The row with the value null, which exists already |

- `status` groups by key, as today. Archived values are counted only when the filter names them.
- Access comes from `buildWhereClause`, as for the list. Never count without it.
- One request counts one field. No request for all fields.

### 2. Web app

- When the values of a field open, ask for its counts with the filter as it is in the builder. Wait 200 ms after a change. Cancel the request before.
- Show the number at the right of the value, in the muted text colour, with `tabular-nums`. Values that give 0 stay, and come last.
- While it loads, no number and no moving layout. After an error, no number and no message.
- A search of values (projects, goals) shows numbers for the values on the screen.
- The builder shows the total of the whole filter beside "Apply": `Apply · 29`.
- The label for a screen reader: "Bug, 29 issues".

### 3. Speed

The answer for a project with 10,000 Issues takes less than 300 ms in the database. Read the query plan for `type`, `assignee` and `label`. Add an index only when it is needed, and say why.

## Constraints

- Keep the look of the pickers. Use existing tokens.
- Other lists keep working without numbers.

## Out of scope

Charts, and counts in the command line.

## Verification

- Database tests: the number equals the length of the list for each field, a private project is not counted, a label on two Issues, "none", and a field inside an "or" group.
- A component test: numbers appear, an error shows none, and an old answer does not replace a new one.
- Screenshots at 390 and 1440 pixels, light and dark.
- The typecheck of `sdk`, `apps/api` and the web app.

## Deliverables

The code, a changeset, and `reports/02-match-counts.md`.

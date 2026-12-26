# Ready-made views

## Objective

Five common lists are standard views of Issues, for people and agents.

## Scope

- `sdk/src/views/resources/issues.ts`, and `sdk/src/views/resources/standard-view.ts` for the shape
- `apps/api/src/modules/issues/issue-view-reads.ts`, for the counts of the views
- The list of views in the header of the Issue lists
- `mcp/src/gateway/summaries.ts`, for the example

## Requirements

Add after `started`, with `standardView`:

| Id | Label | Conditions | Sort |
| --- | --- | --- | --- |
| `open-bugs` | Open bugs | `type` has any `bug`, and open categories | Priority |
| `urgent` | Urgent and high | `priority` is any of `urgent`, `high`, and open categories | Priority |
| `unassigned` | Unassigned issues | `assignee` is empty, and open categories | Newest first |
| `created-this-week` | New this week | `createdAt` relative `this-week` | Newest first |
| `closed-this-week` | Closed this week | `category` is any of `completed`, and `completedAt` relative `this-week` | `completedAt`, newest first |

- Use `OPEN_CATEGORIES`. The week follows the viewer's time zone, as `relative` does today.
- An organization can rename or archive the type `bug`. When it has no type with the key `bug`, `open-bugs` is left out of the list of views, and its address shows the existing message for an unknown view.
- The picker shows the views in this order: Active, My issues, Created by me, Open bugs, Urgent and high, Unassigned, In progress, New this week, Closed this week, Completed, Canceled, All.
- The counts request takes at most 20 views (`LIST_VIEW_COUNTS_MAX_VIEWS`). Check that 12 standard views and the pinned ones stay below it, and count the pinned ones first.
- An agent uses them by name: `view: "open-bugs"`, and `eight76 issues list --view open-bugs`. Test one call of each.

## Constraints

- No new operator and no new field.
- The default view stays Active.

## Out of scope

Views of other lists.

## Verification

- Tests: the conditions of each view, an organization without the type `bug`, and the order.
- The tests of `sdk/src/views` and `issue-view-query`, and the typecheck of `sdk`, `apps/api` and the web app.

## Deliverables

The code, a changeset, and `reports/01-ready-made-views.md`.

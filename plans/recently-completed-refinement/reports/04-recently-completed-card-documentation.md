# Recently completed card documentation

## Summary

The page "Recently completed on Home" is published to project PROJ as a draft. It covers what counts as completed, the four row types, grouping, contributors, team and model, the time window and count line, tabs and pins, and visibility.

| Field | Value |
| --- | --- |
| Title | Recently completed on Home |
| Kind | feature |
| Unit key | `feature:home/recently-completed` |
| Page ID | `dpg_01a2a8977ca976ccb8d715634be07bab` |
| Revision | `drv_01a2a8977cea71aa885d73f6f6e4838f` |
| Page key (slug) | `unit-e0440042cea9f5de6d1fd7dcdfc4d759`, computed from the server's key rule, not read back |
| Status | draft |

## Changes

- One documentation page in 876 Projects.
- This report. No code and no documentation files in the repository.

The `feature` page kind allows only fixed section headings, so the task-first headings are subheadings inside them.

## Verification

| Check | Result |
| --- | --- |
| `docs.write` | Published, no errors, findings or missing fields |
| `eight76 docs check --changed --base c21809ca6 --project PROJ` | Exit 0, "No documentation changes are required for these paths." |
| `docs.check` through MCP | Not completed: refused for project key `PROJ`, then timed out twice with the project ID |
| Page read back | Not observed: `docs_page` search and `eight76 docs search` return nothing for the draft |
| Rendered page | Not run |

The page describes behaviour read from the code. The card was not run.

## Where the code differs from the plan

The page describes the code.

1. D04 gives admins one tab per team. The code gives every viewer, admins included, only the teams they belong to (`resolveCompletedView` in `home-dashboard.service.ts`).
2. `composeCompletedRows` removes the issues of every completed goal in the window, including a goal whose own row does not make the five places. With three or more goals or releases and enough other work, that goal and its issues are both absent from the card.
3. "View all" on a rollup opens all completed issues for the goal or project, not only those in the card's window.
4. A goal row's issue count includes all the goal's completed issues, not only those in the window.

Item 2 looks like a defect. Items 3 and 4 may be intended.

## Left

- Confirm the draft page in 876 Projects and its slug.
- Decide whether items 1 and 2 need follow-up work.

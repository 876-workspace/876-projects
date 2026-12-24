---
title: Recently completed card that leads with the work
---
Owner, 2026-12-24: refine the Home Recently completed card, do not rebuild it. Same place on Home, same container, same compact list. The owner's full proposal, with the reasoning behind every choice and the ChatGPT ideas it kept or dropped, is in [research/owner-refinement-proposal.md](research/owner-refinement-proposal.md). No deploy until the owner asks.

## Summary

Today a row reads "Claude Opus 5.6 closed 16 issues in 876 Billing", with a green tick, a harness mark and a model mark. A project shows once per model, so Billing appears twice. Tabs are Everyone, My projects, Mine and See all.

After this plan:

1. Rows lead with the work: "16 issues completed in 876 Billing", a goal name, or an issue title. The project mark replaces the tick. The harness mark goes; the model logo and name stay.
2. Rows group by goal, else project, else the issue. Closer, model and harness are never part of the key. One or two completions stay as titled rows, so the list mixes titles and rollups.
3. Line three puts the time and model on the left and contributor faces or the team on the right. The left side never wraps; the right side truncates first.
4. Tabs depend on the viewer: admins get Everyone, Mine and their teams; members get For you, Mine and their teams. Pins and the default tab live in the existing `views.personal` preference.
5. Completed goals and released releases become their own rows with up to two reserved places. A goal row absorbs its issues. A quiet day widens the window to seven days and says so.
6. The name stays Recently completed.

## What the checks found

The owner's proposal asked six read-only questions first. They were answered against production on 2026-12-24 (read-only transaction):

| Question | Answer | Effect |
| --- | --- | --- |
| Do issues have a team, and do teams have members? | No. 0 active teams; 0 of 568 issues closed in the last 7 days have a team; 0 project–team links. | Team tabs ship but appear for nobody until teams exist. See D10. |
| How many of last week's closes are assigned to the owner, and how many have a goal? | 556 of 568 are assigned to one user; 472 of 568 (83%) have a goal. | Mine is not nearly empty, the reverse of the proposal's worry. Goal grouping will carry most rows. |
| Why does CORE-181 show no closer? | Its `closed` event is `system` / `run-finalize`. The completed execution that did the work was assigned elsewhere, so the run-finalize lookup finds none. The issue's own events name the agent (`agex_…` status change 1.5 h earlier). | Phase 1 falls back to the issue's last agent actor. See D09. |
| Does `Run.createdByUserId` name the human behind agent work? | Only 61 of 169 Runs in 14 days have it. | Mine uses it where present but does not depend on it. See D11. |
| Are any releases `released`? | No release rows exist at all. | Release rows are built and tested on fixtures; they show nothing until releases are published. See D08. |
| Can sweeps stamp many `completedAt` values at once? | The largest bursts (11–16 per second) are `run-finalize` closing a delivered plan's Issues, which is real completed work. In 30 days closes came only from agents (1414), run-finalize (89) and people (16). Imports and GitHub sync do not set `completedAt` at all (open bug "Issues closed by GitHub sync or an import get no completion time"). | No bulk filter now. See D12. |

Only one person is a project member today (20 rows, 1 user). Faces will mostly be the owner's until more people join.

## Decisions

New Decisions supersede the feed plan's D04 and D07 and the grouping plan's D01, and extend the feed plan's D02 and D06. The old plans are not edited. Feed plan: `plans/home-recently-completed-feed/`. Grouping plan: merged and removed, last at commit `4cba96114`.

| Decision | Summary |
| --- | --- |
| [D01](decisions/D01-group-by-goal-then-project.md) | Group by goal, else project, else issue; one or two stay as titled rows |
| [D02](decisions/D02-work-first-row-anatomy.md) | Rows lead with the work; project mark replaces the tick; no harness mark |
| [D03](decisions/D03-contributors-team-and-models.md) | Faces are contributors, not the whole team; models stack only when logos differ |
| [D04](decisions/D04-tabs-per-viewer.md) | For you, Mine and one tab per team; Everyone for admins |
| [D05](decisions/D05-tab-pins-in-view-preferences.md) | Tab pins and default tab stored in `views.personal` under `home.completed` |
| [D06](decisions/D06-quiet-day-window.md) | 24 hours, widened to seven days when fewer than three rows |
| [D07](decisions/D07-visibility-for-every-row-type.md) | Every row type, face and count applies the viewer's read access |
| [D08](decisions/D08-goal-and-release-rows.md) | Goals and releases as own rows with two reserved places |
| [D09](decisions/D09-run-finalize-closer-fallback.md) | Run-finalize closes take the issue's last agent actor |
| [D10](decisions/D10-team-tabs-without-team-data.md) | Team tabs ship but stay hidden until teams exist |
| [D11](decisions/D11-mine-with-partial-run-creators.md) | Mine uses the Run creator where recorded |
| [D12](decisions/D12-no-bulk-close-filter-yet.md) | No bulk-close filter until a sweep source stamps completions |
| [D13](decisions/D13-keep-the-name.md) | Keep the name Recently completed |
| [D14](decisions/D14-contract-replaces-rows.md) | New row contract replaces the old row shape; `projects` stays accepted |

## Phases

| Phase | Brief | Depends on |
| --- | --- | --- |
| 1 Work-first rows grouped by goal or project | [01](briefs/01-work-first-rows-grouped-by-goal-or-project.md) | — |
| 2 Completed work tabs for each viewer | [02](briefs/02-completed-work-tabs-for-each-viewer.md) | Phase 1 |
| 3 Goal and release rows and the quiet-day window | [03](briefs/03-goal-and-release-rows-and-the-quiet-day-window.md) | Phase 1 |
| 4 Recently completed card documentation | [04](briefs/04-recently-completed-card-documentation.md) | Phases 1–3 |

Phases 1 to 3 touch the same files, so they run one after another (1, 2, 3) on `feature/recently-completed-refinement`, each reviewed and committed by the orchestrator before the next starts. Phase 4 is the documentation phase.

Hiding the harness without regrouping would show identical twin rows, so the logo change and the grouping change ship together in Phase 1.

## Owner decisions

The orchestrator proceeds with these defaults unless the owner says otherwise.

| Question | Default |
| --- | --- |
| Add a For you tab? | Yes |
| Faces: contributors or whole team? | Contributors |
| Project mark where the tick was? | Yes |
| Preview line under rollups? | Yes |
| Extra faces as "…" or "+2"? | +2 |
| Drop "by agents" from Home? | Yes; it stays in the API |
| Widen to seven days when quiet? | Yes |
| Everyone for members? | In the overflow menu only |
| Rename? | No |

## Risks

- Team tabs and team names on the right show nothing until teams are created. The owner must create teams for the per-team view he asked for (D10).
- With one assignee for 98% of closes, For you, Mine and Everyone look alike for the owner today. That is correct, not a bug.
- `@876/projects` is a published SDK; the row shape changes. A changeset is required (D14).
- Goal rows absorbing issues can hide which issues finished; the goal row's expanded list shows them.

## Verification

Each phase runs only its own test files (API module tests, SDK schema tests, `src/features/home`). The orchestrator reviews every diff in full, runs the phase's tests, and takes 390 px and desktop screenshots in light and dark of the card against a local dev server before committing. No deploy.

## Out of scope

Personal and organization preference settings, a My preferences page, project, initiative and cycle completions, a completed activity page, reuse on team and project pages, GitHub release sync, followed work, new-since-last-visit markers, digests and reactions. Each is filed as its own Issue under this Goal's follow-ups (see [runbook.md](runbook.md)).

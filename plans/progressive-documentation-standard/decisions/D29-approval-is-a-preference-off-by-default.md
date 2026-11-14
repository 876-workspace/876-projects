---
id: D29
status: accepted
date: 2026-11-14
---

# D29: Approval is an organization preference, off by default; a written page is current at once

## Context

The owner, 2026-11-14: some people "want structure to the documentation as it relates to an approval system … but for our documentation purposes perhaps this can be an organization preference … where the documents written are finalized, they don't have to be approved, they don't have to wait for me." He chose: approval **off for every organization by default**; organizations that want it turn it on.

What the code does today:

- `docs_write` stores each page with `unitStatus: 'draft'` and publishes its revision at once (`apps/api/src/modules/docs/docs.units.repository.ts`, the `finalize` step; publication boundary `workspace-observation`).
- Nothing sets a written page to `verified`. Only generated pages are created `verified` (`docs.generators.repository.ts`). Merge reconciliation promotes a Run's draft *revisions* (`docs.merge.ts`) but never changes a page's `unitStatus`.
- Readiness maps `draft` to "Under review" (`apps/api/src/modules/projects/project-docs.service.ts`, `classifyUnitReadiness`). Project progress counts only `verified` as current (`project-progress.service.ts`, `DOCS_CURRENT_STATUS`).
- So every written page waits for a review that nothing can perform. PROJ shows "Current 0 · Under review 26".
- D15 defines the trust line from `unitStatus`: `draft` is "Not yet checked against the code", `verified` is "Checked against the code on {date}". That is about evidence, not approval.

## Decision

- New preference `docs.approval`, values `off` and `on`, default `off`, scopes organization, team and project, group `docs` (text in `guidance/agent-text.md` §1). An organization that requires approval can lock it with the existing preference lock, so a team or project cannot turn it off. There is no personal scope: a reader's preference never changes what is published.
- **Approval and verification are separate facts.**
  - `unitStatus` keeps its D02/D15 meaning: whether the page was checked against merged code. It never decides whether a reader sees the page or whether it counts as current.
  - Approval decides only whether a newly written revision is shown to readers.
- **Off**: a written page is published and current immediately. Its trust line still says whether it was checked against merged code.
- **On**: `docs_write` saves each page's new content as a revision awaiting approval. Readers keep seeing the previous published revision; a page that has none is not shown to readers. A person who holds `docs.maintain` approves it from Maintain; approval publishes the revision and records who approved it and when. Agents cannot approve. Merge reconciliation never publishes a revision that awaits approval.
- Search is rebuilt only when a revision is published (`docs.revisions.repository.ts`), so content awaiting approval is never in search results, the menu or related links.
- Section `reviewState` (`unreviewed` on all 118 PROJ sections) is evidence about how a section was produced. It is not approval and is never shown to readers (D32).
- A documentation requirement (`docs_check`) closes when the page is written, whether or not it awaits approval: approval is a reader-side control, not a documentation gap.
- **Readiness has four states, with plain labels**, computed by one function in `apps/api/src/modules/docs` and used everywhere readiness or progress is counted:

| State | Label | When |
| ----- | ----- | ---- |
| `current` | Up to date | written, not stale, and nothing awaits approval |
| `needs-update` | Out of date | `unitStatus` is `stale` |
| `missing` | Not written | no page, or a page that is a stub |
| `awaiting-approval` | Awaiting approval | approval is on and a revision awaits approval |

- `under-review`, "Current", "Needs update", "Missing" and "Under review" are removed outright; every caller moves to the new keys and labels.
- With the preference unset, PROJ's 26 written pages become Up to date on the first read after the change. No data migration is needed for that.

## Revisions

- 2026-11-14, after comparing with the ChatGPT plan (`research/2026-11-14-chatgpt-plan-comparison.md`): added the lock, the search rule and the section review state. Not adopted: an `optional` approval value, a separate `autoPublish` switch, and publishing only at the merge or release boundary (follow-up option `docs.publishAt: merge`, after Phase 18 makes merge reconciliation reliable).

## Why

The owner's documentation is written by agents from the code; holding it for a person he does not have makes it useless. Teams that publish documentation to others can still require a person to approve it. Keeping verification out of approval stops the merge-check bug (Phase 18) from hiding pages, and keeps the trust line honest.

## Rejected

- Approval on by default and off for 876: every new organization would see the same stuck "Under review" state until someone found the setting.
- Setting written pages to `verified` on write: the trust line would claim a check against merged code that never happened.
- Approval as a permission only: whether to approve is a team's policy; who may approve is the permission. Both are needed and are kept apart.

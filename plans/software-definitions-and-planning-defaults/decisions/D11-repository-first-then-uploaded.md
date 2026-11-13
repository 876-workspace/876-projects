---
id: D11
status: accepted
date: 2026-11-13
---

# D11: Plans are written in the repository first and uploaded to 876; this is the default

Answers the open question in `plans/preferences-and-planning-records/plan.md` §16 ("default `planning.repoStorage` for your own projects").

## Context

`planning.repoStorage` has the values `ask`, `during-work`, `permanent`, `never` and defaults to `ask` (`sdk/src/preferences/catalog.ts`). It can be set per organization, team and project, and it is enforced. The owner (2026-11-13): "Make this the default planning structure when using 876 Projects. These will be written in the codebase then uploaded to 876 Projects. Org preferences."

Agents read a folder of files in one sweep and write files faster and more reliably than they make a long series of tool calls. The folder is also what survives when 876 is unreachable.

## Decision

- The default of `planning.repoStorage` becomes `during-work`. Its description is rewritten to lead with that value (`guidance/planning-records.md` §4). The `detailed-engineering` profile no longer sets it.
- "During work" means: written on the work branch; uploaded with `plan_import` when the plan and decisions are written, each time a phase is accepted, and when the delivery is complete; removed from the repository only after the final import reports no problems, in a separate pull request, with the user's agreement.
- Organizations, teams and projects change the value in preferences. Repository instructions and the user's direct instructions still win over the default (existing principle 1 of the preferences plan); an enforced `never` still wins over an agent's wish.
- 876 stays the authoritative store for records. The folder is the working copy during the delivery.
- 876's own organization keeps the default. Nothing Cloud-specific is needed for it.

## Why

It is what the owner's own runs already do, and it matches how agents work best. `ask` made every agent stop with a question whose answer was almost always yes.

## Rejected

- `permanent` as the default: plans would accumulate in every repository and compete with Docs as the description of the software.
- Keeping `ask` and setting `during-work` only for 876's organization: the owner asked for a product default.

## Amendments

- 2026-11-13: `during-work` stays the default, and it applies only when an agent writes a Plan and neither the user nor the repository says where plans go. It never causes a plan to be written where none would have been.

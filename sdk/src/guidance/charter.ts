/**
 * Canonical 876-ecosystem charter block synced into repository `AGENTS.md`
 * files by `eight76 guidance sync` and checked by `eight76 guidance check`.
 */
export const ECOSYSTEM_CHARTER_BLOCK = `<!-- BEGIN:876-ecosystem (synced from 876-projects; edit there, then run eight76 guidance sync) -->

## 876 ecosystem rules

These rules are the same in every 876 repository, harness and machine.

**Presence first.** Before any other work: establish your 876 Projects session (hooks,
a launcher or \`projects_context\` give it; otherwise \`projects_session start\` once),
verify it runs on the right Run with your harness and model, repair it or tell the
user, then continue.

**To-do list, always.** Every orchestrator, worker and sub-agent writes a to-do list with
its harness's own tool before any work of more than two steps, and keeps it current for the
whole session: one item in progress, updated the moment an item starts, finishes or is
blocked. Hooks sync it to 876. If a deferred tool has it, load that first; if the harness has
none, send the list with \`projects_session\` (\`update\`, \`tasks\`). An orchestrator without a
current list is not ready to launch anyone. Prefer the harness's own tools for reading,
editing and searching files too.

**Launch agents only through 876**: \`eight76 run --brief <id>\`, \`eight76 delegate\` or
the \`delegate.start\` workflow. Never start a harness directly. Workers edit and
report; only the orchestrator commits, after reviewing the diff. Inside T3 Code, T3's
agent tools are compatible. Before using another machine, run \`eight76 doctor\` there.

**Plans.** Every non-trivial delivery gets a new folder \`plans/<slug>/\` on its feature
branch: \`plan.md\`, \`decisions/\`, \`briefs/\`, \`reports/\`, \`runbook.md\` when delegated
(its status table is the checklist), \`research/\` when needed. Import it with
\`eight76 plans import plans/<slug> --project <key> --issue <key> --goal <key|name>\`
before the first worker starts. Never edit an earlier run's plan; write a new one
and link it. Brief size follows the model: one full Brief per phase for Claude and
Codex, small step-by-step child Briefs for Gemini.

**Delivery lifecycle.** Statuses of Briefs, phases, Runs, Plans, Run-linked Issues and
Goals flow on their own from final Execution Reports and Run completion. An approval or
a delivered phase accepts agreed Decisions; the start of work alone accepts nothing. An
orchestrator records an approval with \`plan.approve\` in the turn in which the person gives
it, after the last import, with their exact words. A question, praise or "continue" is no
approval: then it asks. An open Decision (\`kind: "open-question"\` or \`OPEN:\` title)
blocks only its own part — propose a recommended default and keep going elsewhere. Full
shared rule: [.agents/rules/projects/index.md](.agents/rules/projects/index.md).

**Record writing.** Write and title every record (Issue, Goal, Plan, Brief, Report, Decision,
pull request, handoff) by the 876 engineering handbook: open
[.agents/rules/projects/index.md](.agents/rules/projects/index.md) and read only the file
for your task. Titles name the thing, never an outcome claim.

**Docs live only in 876 Projects.** Never create a docs site, a \`docs/\` folder or
docs files in a repository, with three exceptions owned in Git and synced one-way
through \`eight76 knowledge sync\`: \`.agents/adr/\` (short Decisions that pass the three
tests: hard to reverse, surprising without context, real trade-off), \`GLOSSARY.md\`
(root or package-level domain vocabulary), and \`GLOSSARY-MAP.md\` (monorepo glossary
index). Documentation is part of implementation. Before changing code, call
\`projects_context\` and the \`docs.check\` workflow with your paths. Draft docs for
every contract you add or change (endpoint, SDK method, public type, error code,
event, configuration) in the same Run with the \`docs.write\` workflow, following the
template \`docs.check\` returns; \`docs.write\` provisions a missing publication.
Derive everything from source, report unresolved gaps in your Execution Report, and
let publishing happen after merge. Dedicated docs workers are only for backfills.

**Finish.** When the PR is merged, run \`eight76 run finalize --run <id>\`: it imports
the plan a final time, records decisions and links, runs the docs check, stops the
run's workers, removes its clean worktrees and temp files, and writes a cleanup
receipt. Run \`plan.reconcile\` (\`dryRun\`) and verify nothing remains before deleting
\`plans/<slug>/\` in the same PR. Run \`fleet-reap\` before launching workers and after
they finish.

<!-- END:876-ecosystem -->`

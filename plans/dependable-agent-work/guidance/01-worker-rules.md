# Rules for every phase

- Work from Git only, on the branch of your row in `duet-tasks.md`. Do not report to 876 Projects and do not ask for a key. Skip every hook or repository rule that asks for a session, an Issue or a handoff there.
- Read `plan.md`, your Brief, the Decisions it names, and the matching rows of `.agents/rules/api/index.md` and `.agents/rules/code/index.md`.
- Confirm the cause in the code before you change it. The line numbers in the Briefs were taken on 2026-12-31 from the branches of `dependable-agent-tools`, so they can be off by some lines. Search for the name. If the cause is another one, follow the code and say so in the report.
- The project is before launch: no adapters, aliases, version fields or compatibility code. Delete what you replace.
- Stay in the Scope of the Brief. If you need another file, make the smallest change and name it in the report.
- Tests: only those that catch a realistic mistake. The Brief names the cases that matter. Run them on the old code once and see them fail.
- Run the changed test files, the database tests the Brief names with a real PostgreSQL, and the typecheck of each changed package. `pnpm generate` comes first.
- Rights never get wider. A failed check of rights or rules is never a yes. A session, record or launch of somebody else stays out of reach.
- Pull request: into `feature/dependable-agent-work`, title as a Conventional Commit without an Issue key, body with `## Summary` and `## Verification`. The Summary ends with `Issues: <keys>` and `Plan: plans/dependable-agent-work`. No AI attribution anywhere.
- Finish with `reports/<brief file name>`: summary, cause, changes, your own decisions, each check with its real result, what was not run, known limitations.

## Defects and gaps you notice

Write down every defect and every gap you notice in any code you read, also when it has nothing to do with your phase and was there long before your change.

- **What counts:** bugs, missing checks of rights, wrong error handling, lost data, race conditions, secrets or personal data in the wrong place, slow or repeated queries, missing tests, wrong documentation, and features that are half built or miss a part. Most of this code was written by AI, so expect some. A comment that calls a gap intended is not proof: write the gap down unless a Decision in the repository confirms it.
- **Where:** `plans/dependable-agent-work/findings/<brief file name>` on your own branch. Write each one when you see it, not at the end, and push it with your next commit.
- **For each one:** `file:line`; what is wrong and who notices it; what should happen; whether you ran it or only read it; how sure you are. Look at the code around it for a check elsewhere first. If you cannot settle it, write "Not confirmed" and what would settle it. Never present a guess as a fact.
- **Do not repair them.** Repair only what your own change caused or what your phase needs. Do not search code your phase does not touch: this is about what you see on the way.
- **Urgent ones** (security, wrong money, lost data) also go to the top of the pull request at once. Never paste a real key, token or personal data.
- Write "None" when you saw none by the end.

## Our own workers

Phases 3, 5 and 7 to 15 are done by workers that `eight76` starts, each in its own worktree. For them these points replace the ones above:

- Edit, check and report. Do not commit, push, switch branches, open a pull request, merge, deploy or start another agent. The orchestrator reads the diff and does the rest.
- Use 876 Projects as the launch tells you, and end with an execution report. Write the report and the findings files of the phase as well.
- Keep a to-do list with your own tool, with one step in progress.
- Use only a database that you made for this phase on this machine, with a name that ends in `_test` and the number of the phase. Never use an address from a `.env` file. Remove it at the end.
- Up to four workers share the machine. Run single test files directly, up to five at a time. Run suites, database suites and typechecks through `eight76 heavy`, where only one runs on a machine at a time, so start each one once, at the end. Never run the whole repository.
- Carry out the whole phase. Do not stop for a question that the Brief or a Decision answers.

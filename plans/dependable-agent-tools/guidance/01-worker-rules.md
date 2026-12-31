# Rules for every phase

- Work from Git only, on the branch of your row in `duet-tasks.md`. Do not report to 876 Projects and do not ask for a key. Skip every hook or repository rule that asks for a session, an Issue or a handoff there.
- Read `plan.md`, your Brief, the Decisions it names, and the matching rows of `.agents/rules/api/index.md` and `.agents/rules/code/index.md`.
- Confirm the cause in the code before you change it. The line numbers in the Briefs are those of `main` at `5cfd65ee8`. If the cause is another one, follow the code and say so in the report.
- The project is before launch: no adapters, aliases, version fields or compatibility code. Delete what you replace.
- Stay in the Scope of the Brief. If you need another file, make the smallest change and name it in the report.
- Tests: only those that catch a realistic mistake. The Brief names the cases that matter. Run them on the old code once and see them fail.
- Run the changed test files, the database tests the Brief names with a real PostgreSQL, and the typecheck of each changed package. `pnpm generate` comes first.
- Rights never get wider. A session, record or launch of somebody else stays out of reach.
- Pull request: into `feature/dependable-agent-tools`, title as a Conventional Commit without an Issue key, body with `## Summary` and `## Verification`. The Summary ends with `Issues: <keys>` and `Plan: plans/dependable-agent-tools`. No AI attribution anywhere.
- Finish with `reports/<brief file name>`: summary, cause, changes, your own decisions, each check with its real result, what was not run, known limitations.
- Write every other defect you notice in `findings/<brief file name>`: `file:line`, what is wrong, what should happen, read or run, and how sure you are. Do not repair it. Write "None" when you saw none. Security, wrong money and lost data go to the top of the pull request.

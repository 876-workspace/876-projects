# Rules for every phase

- Read `plan.md`, your Brief, the Decisions it names, `research/01-gaps-from-the-tool-to-the-card.md`, and the matching rows of `.agents/rules/api/index.md` and `.agents/rules/code/index.md`.
- Confirm the cause in the code before you change it. The line numbers are from `1fd8c450e` of 2027-01-02 and can be off by some lines. Search for the name. If the cause is another one, follow the code and say so in the report.
- The project is before launch: no adapters, aliases, version fields or compatibility code. Delete what you replace.
- Stay in the Scope of the Brief. If you need another file, make the smallest change and name it in the report.
- Tests: only those that catch a realistic mistake. The Brief names the cases that matter. Run each new test on the old code once and see it fail.
- Rights never get wider. A failed check is never a yes.
- Work in the worktree you were given. Edit, check and report. Do not commit, push, merge, deploy or start another agent.
- Keep a to-do list with your own tool, with one step in progress.
- Use only a database that you made for this phase, with a name that ends in `_test` and the number of the phase. Never use an address from a `.env` file. Remove it at the end.
- Do not restart or stop the agent service of the machine. Start your own with a home folder of its own.
- Run suites, database suites and typechecks through `eight76 heavy`, each once, at the end.
- Carry out the whole phase. Do not stop for a question that the Brief or a Decision answers.
- Finish with `reports/<brief file name>`: summary, cause, changes, your own decisions, each check with its real result, what was not run, known limitations, and "Defects noticed".

## Defects noticed

Write down every defect you see in any code you read, related or not: `file:line`, what is wrong, what should happen, who notices it, ran or read, and how sure you are. Look for a check elsewhere first. Write "Not confirmed" with what would settle it, and "None" when there are none. Do not repair them, except what your phase needs. Name security, wrong money and lost data at the top of the report.

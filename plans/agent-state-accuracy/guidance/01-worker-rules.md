# Rules for workers

- Work only in the folder your launch opened, on its branch. Do the whole phase. Edit and report. Do not commit, push, merge, deploy or launch agents.
- Start your 876 session as the launch prompt says. If 876 refuses a call, keep working and say so in the report.
- Read D01 and the rows of `.agents/rules/api/index.md` and `.agents/rules/code/index.md` that match your files.
- Other phases run at the same time in other folders. Stay in your Scope. If you need a file outside it, make the smallest change and name it in the report.
- Find the cause before you change code, and write it in the report with the file and line.
- The project is before launch: no adapters, aliases, new version fields or migrations that rewrite data. Delete what you replace.
- No change to how a screen looks. No AI attribution anywhere.
- Tests: only those that would catch a realistic mistake. The Brief names the cases that matter.
- Run the changed test files, then the typecheck of each changed package, one at a time, with `NODE_OPTIONS=--max-old-space-size=8192`. Never the full suite, `eight76 check --changed`, or a build.
- Database tests use a scratch database of your own on 127.0.0.1:55439, with a name that ends in `_test`. Port 5432 holds live data: never connect to it.
- Never stop, restart or signal a daemon or another agent's process on this machine.
- Finish with the report the Brief names: summary, cause, changes, decisions you made, each check with its real result, what was not run, known limitations.

# Rules for the worker

- Do what the Brief says and nothing else. Its line numbers are of `main` at `988345e0b`. Search for the quoted code when a line has moved.
- Read the named function in full before you change it. Follow the style of the file.
- Change only files in Scope. When the repair needs another file, stop and say so in the report.
- If the defect is already repaired, change nothing and say where in the report.
- Write a test that fails without your change. Run it before and after, and give both results in the report. Never weaken, skip or delete a test to make it pass.
- No new dependency, no migration, no renamed route, tool, field or error code, unless the Brief says so.
- No `any`, no cast to silence the compiler, no commented-out code.
- At most 2 test workers. Other people use this machine. Never run a full suite, a build, a deploy, or a live service or database.
- If the Brief names a typecheck and it runs out of memory, set `NODE_OPTIONS=--max-old-space-size=6144`.
- Do not commit, push, or change Git state.
- End with the report the Brief names: Summary, Changes, Changed files, Verification with real results, Deviations, Known limitations. Write "Not run" for what you did not run.

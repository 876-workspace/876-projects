# Shared rules

- Read `AGENTS.md`, the rule rows it routes to, and the files your Brief names. Nothing else is required reading.
- Workers edit and report. Never commit, push, deploy, change Git state, or connect to hostbox or Neon.
- Reuse the owner of a behaviour before adding one. Your report lists what you searched.
- No compatibility code, version fields, delivery labels in names, or new MCP tools. Pre-launch: replace and delete.
- Every read and write is scoped by tenant, and every test file for a tenant-owned record uses a second organization that must not see or change the first.
- User-visible text follows plain English and the repository's copy rules.
- Heavy checks go through `eight76 heavy`; run scoped suites. Report real output; say not-run when not run.
- Report to the path in the Brief and submit `execution.report`.

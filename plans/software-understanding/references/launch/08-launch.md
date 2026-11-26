# Launch note for Phase 8

Read `plan.md` (sections 1, 5 and 6), `decisions/` (D02, D12 and D15 bind), `briefs/00-shared-rules.md` and `briefs/08-daily-review.md`. Read the code they name before writing any: `apps/api/src/modules/software/software.change-tour.ts`, `apps/api/src/modules/docs/docs.changes.ts`, `software.reconcile.ts`, `docs.reconcile.ts`, the Phase 3 models `BehaviourChange` and `DocsPageRead` in `apps/api/prisma/schema/knowledge.prisma`, the Phase 6 module pages in `src/features/software/`, and the existing inbox in the notifications module. Then do all of Brief 08. Work in `/root/projects/876-projects`, branch `feature/software-understanding`.

- **No schema changes.** Another worker is finishing a database migration in this tree. Do not edit `apps/api/prisma/` or any migration, and do not edit repository files it changes (see `git status`; leave each file you did not create alone unless Brief 08 needs it). If a column or table is missing, do without it and name it in the report.
- Make no MCP calls, no commits, no Git state changes, no pushes or deploys. Start no other agent.
- DATABASES, local only. In every shell, before anything else: `export PROJECTS_DATABASE_URL=postgresql://postgres:localtest@127.0.0.1:55444/projects_test PROJECTS_DIRECT_DATABASE_URL=postgresql://postgres:localtest@127.0.0.1:55444/projects_test`. Never use `.env` values or any host other than 127.0.0.1. Never run `migrate dev`, `db push`, `reset` or `migrate deploy`. Never stop or remove a container.
- Item 2: the server decides "always for review" from the entity and the statement's risk; an agent's label can raise it but never lower it. Test exactly that.
- Item 5's "Stop generating" records the choice. It does not delete pages.
- The verification step "The orchestrator runs it for 22 to 24 November" is the orchestrator's job. Instead, provide a fixture or seed that shows a full day.
- Order: 1 and 2 (recording and the server's risk rule), 3 and 4 (Review page and inbox item), 0 and 0b, 5. Update `reports/08-daily-review-report.md` after each item so that a stop leaves an accurate report.
- Checks: the touched API folders and the web feature folders, one at a time with `--maxWorkers=1` and `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`, through `eight76 heavy`. Typechecks with `NODE_OPTIONS=--max-old-space-size=6144`; `apps/api` has 248 older errors, add none; root web, sdk, mcp and cli have 0. The host has 7 GB and two other workers: one heavy command at a time. Never delete, skip or loosen a test. Browser checks: say not run if no browser.

End with the 876 report line from your prompt.

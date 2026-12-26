# Inbox states on current main

Issue: PROJ-876 · Report: `plans/inbox-item-states-landing/reports/01-inbox-states-on-main.md`

## Objective

The change in pull request #453 (`origin/feat/inbox-item-states-and-agent-kinds`) works on current `main`.

## Base

This worktree is on the release branch `chore/projects-release-merge`, which holds `main` and everything that ships with this change. Read "`main`" below as this worktree before the merge. More files can conflict than the table lists: keep the behaviour of both sides, and name each one in the report. `delivery.runtime-service.ts` now also closes finished Runs when a session ends; keep that call.

## Requirements

- [ ] Run `git merge --no-commit --no-ff origin/feat/inbox-item-states-and-agent-kinds`.
- [ ] Six files conflict. Solve them like this:

| File | Rule |
| --- | --- |
| `agent-session.work-state.test.ts` and `agent-session.work-state.ts` | `main` has the newer version, from #454. Keep `main`'s, and make this change use its type |
| `automation.routes.test.ts`, `automation.service.test.ts`, `sdk/src/resources/notifications.test.ts` | `main` removed many tests on purpose. Keep `main`'s version and add only the cases that cover this change |
| `delivery.runtime-service.ts`, `sdk/src/contracts.ts` | Keep both sides |

- [ ] Rename the migration folder `20261215120000_notification_inbox_states` to `20261225090000_notification_inbox_states`, and change every mention of the old name. Do not change its SQL unless `schema/workflow-automation.prisma` on `main` now differs from what it expects.
- [ ] Compare the merged files with the pull request. Nothing of its code may be lost. Check that each of these still calls the agent notifications: `updateExecution`, the runtime terminal path, `completeRun`, Decision create and update, and the sweep in `src/workers/automation.ts`.
- [ ] The routes `GET /notifications`, `GET /notifications/counts`, `POST /notifications/:id/done`, `/undone`, `/snooze`, `POST /notifications/done` and the read route touch only the caller's own notifications in the caller's tenant. Name each query and its filters in the report.
- [ ] The sweep must not write to a person again when it runs a second time. Name the test that shows it.
- [ ] Change no screen.

## Verification

- `pnpm --filter @876/projects-api run generate`, then `pnpm --filter @876/projects-api exec vitest run src/modules/automation src/workers src/modules/agent-sessions`
- `pnpm --filter @876/projects-api exec vitest run src/modules/delivery src/modules/collaboration`
- `pnpm --filter @876/projects exec vitest run src/resources/notifications.test.ts`
- `node scripts/check-database-schema.mjs`
- `pnpm --filter @876/projects typecheck`, then `NODE_OPTIONS=--max-old-space-size=8192 pnpm --filter @876/projects-api typecheck`

## Constraints

- Follow `AGENTS.md`. Change nothing the requirements don't name.
- Don't commit, push or start other agents. Leave the merge uncommitted.
- Port 5432 on this machine is a live database. Never connect to it. Try the migration only on a new database of your own on 127.0.0.1:55438.
- If a requirement can't be met as written, stop that part and say why in the report.

## Deliverables

The uncommitted change, and the report with one row per check: the command and the result you saw.

Read /root/parity-brief.md first and follow it. If the disk fills (ENOSPC), commit what you have and report it rather than deleting anything.

Slice: I2 Initiatives UI (Issue PROJ-124). Worktree: /root/wt-p2, branch wk/i2. Run `pnpm generate` first. No migrations expected. Your 876 session: agex_b82cfae800264d8186dac2777ce82742.

Read the plan's I2 and I1 sections in docs/projects/work-graph-parity/plan.md, then `.agents/rules/frontend/index.md` and its matching rows, and the Next.js guide in node_modules/next/dist/docs/ for routing. Model the pages on src/app/(app)/projects/(list) and src/features/projects/project-list.tsx. Consume the merged SDK resource `client.initiatives` (projects, children, reparent, rollup, rollups, labels, updates, resources) and `savedViews`, through the same BFF and data patterns the neighbouring pages use. Server code is finished: do not change it unless you find a defect, and report any defect.

Build:
1. `/initiatives` list with status, health, priority, owner, lead Team, label, target date, Project and parent filters; group by status, health, owner, lead Team, priority; sort by priority, target date, health, progress, recently updated; bulk rollups in one call through `/initiatives/rollups`. Saved views as tabs through `savedViews` with `subjectType: initiative`, plus defaults Active, At risk, Off track, Planned, Completed, Owned by me.
2. `/initiatives/new` and an edit surface: only a name is required.
3. `/initiatives/[id]` detail: header with inline status, priority, owner, lead Team, dates with precision, labels, description; every edit sends expectedRevision, and on 409 keeps the user's draft and shows the conflict. Progress: percentage, `null` shown as "No progress data" and never 0%, measurable and unknown counts, Active Projects health rollup in words and colour. Projects section: attach, detach, reorder, "Create Project" using `projects/new`. Sub-initiatives tree with breadcrumbs and reparent; show the server's rejection for cycles and depth. Updates: composer, history, drafts with Publish for `projects.edit`, comments, provenance. Health only changes by publishing an Update, so never render a bare health control. Resources. Activity.
4. Project overview: show its Initiatives as chips linking to each Initiative, from the overview payload. A Project with none shows nothing.
5. Timeline view over existing Gantt primitives, only if they fit without forking; otherwise leave it out and say so.
6. Add the navigation entry only when list, create and detail work. Find how the app nav registers Projects, and gate it the same way with module `projects`.
7. Mobile at 390px: compact cards showing health, status, progress, owner, target date, active Project count, latest update age. 44px targets, no hover-only actions, status and health never by colour alone, tabs with proper semantics.
8. Component tests: null progress, 409 draft retained, draft publish, permission gating, reparent error display, filters, mobile cards.

Do not launch other agents or CLIs. Finish the whole slice and commit on wk/i2, in focused commits. Verify with `pnpm exec tsc --noEmit` under the lock and tests by path with `vitest.config.ts`. Say plainly if nothing was checked in a real browser. Submit your Execution Report before ending.

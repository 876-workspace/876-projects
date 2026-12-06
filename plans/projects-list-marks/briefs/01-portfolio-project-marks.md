# Show the project mark in the portfolio table row and board card

Phase: 1
Issue: PROJ-380
Report: `plans/projects-list-marks/reports/01-portfolio-project-marks.md`
Depends on: nothing.

Read `plan.md` first.

## Objective

Every project on the projects list page shows its mark, its image logo, stock icon or initials, to the left of its
name, in the table layout and the board layout, on desktop and phone widths.

## Scope

Worktree `/root/wt/projects-list-marks`, branch `feature/projects-list-marks`, repository `raheemja/876-projects`.
Do not commit.

## Current code (verified 2026-12-06 at origin/main, rc.21 plus PR #30)

- The page is `src/app/(app)/projects/(list)/page.tsx` -> `ProjectsData`
  (`src/features/projects/components/projects-data.tsx`) -> `ProjectsPortfolioView`
  (`src/features/projects/portfolio/projects-portfolio-view.tsx`, test `projects-portfolio-view.test.tsx`).
- In that file the table row component (around line 695) renders the name cell as
  `<div className="flex items-center gap-2"><Link ...>{project.name}</Link></div>` with `const { project, progress } = item`.
  The board card (around line 745) renders `<Link ...>{project.name}</Link>` above `<span>{project.key}</span>`.
  Neither uses `ProjectMark`. This is why the live list shows no marks.
- `ProjectMark` is `src/features/projects/project-mark.tsx`:
  `ProjectMark({ name, identity, className })`, where `identity` is `{ icon: ProjectIcon } | null`. It draws the
  image with a fallback to the stock icon or initials, and the test is `project-mark.test.tsx`.
- Other users to copy the call from: `src/features/projects/overview/project-overview.tsx` (line 263,
  `<ProjectMark name={project.name} identity={project.identity} />`) and `src/features/home/home-dashboard.tsx`
  (around line 287). The older `project-list.tsx` `ProjectCell` passes `className` through `avatarClassName`; the
  portfolio view does not use it.
- `PortfolioProjectItem` comes from `@876/projects/project-reads` (`sdk/src/project-reads.ts`,
  `projectPortfolioSchema`). Whether `item.project` carries `identity` is not yet verified.

## Requirements

- First check that `item.project.identity` is present in the portfolio payload: read `projectPortfolioSchema` and the
  API's portfolio serializer (`apps/api/src/modules/projects/`, search for `portfolio`). If `identity` is missing,
  return it from the API and add it to the SDK schema, using the same serializer that the project `get` and `list`
  reads use for `identity`. Do not add a second identity computation.
- Table row: render `ProjectMark` before the name link inside the existing flex wrapper, at the row's text-height
  size (look at how the other call sites size it with `className`), `shrink-0`, with the name still truncating.
- Board card: render the mark before the name and key block in a flex row; keep the health or status badge on the
  right.
- The mark is decorative beside the visible name, so it must not add a second link or a second accessible name for
  the project (`ProjectMark` already sets `alt` to the project name for images; if that makes screen readers repeat
  the name next to the link, pass the existing decorative option if it has one, otherwise leave it).
- Tests in `projects-portfolio-view.test.tsx`: a project with an image icon renders an image with the logo url, a
  project without one renders the fallback, in the table layout and in the board layout.

## Constraints

- pnpm only; no new dependencies; no edits to `pnpm-lock.yaml`.
- No heavy commands on this machine (hz-main is shared): no build, no full typecheck, no full test suite. Run only
  `pnpm exec vitest run src/features/projects/portfolio` and, if you changed the API or SDK, the single test file for
  the serializer you touched, each only if it finishes within a few minutes. The orchestrator runs the rest.
- No version fields, no compatibility aliases, no docs files.

## Out of scope

Marks on other lists (issues, goals, cycles); new icons; releasing or deploying.

## Verification

- `git status` lists only the paths you changed.
- The scoped tests pass.

## Deliverables

The change and a report at the Report path: Summary, Changes, Changed files, Verification (table), Deviations,
Known limitations.

# Projects De-frame Workspace Plan

## Overview

Address reviewer feedback: "The current result is interpreting the reference screenshot's presentation frame as application chrome. That's why it feels like the entire application is sitting inside one enormous rounded card. Then, inside that, individual pages add their own padding, width constraints, cards, tabs, forms, etc., so everything gets pushed farther inward."

## Root Cause Analysis

1. **Shell and Canvas**:
   - Upstream tokens defined `--projects-canvas` (#dcdcde, an outer mock canvas color) and `--projects-radius-shell` (28px).
   - In `tokens.css`, `html { background: var(--projects-canvas); }` sets the dark canvas tone (#dcdcde) at the root.
   - On desktop, `body` was given `--projects-frame` (#f7f7f5), while mobile had no `body` background override, revealing the dark gray canvas.
   - The app chrome was designed as if it were a presentation frame / mockup floating on a canvas.

2. **Page Width Constraints & Centering**:
   - Major pages (`(app)/page.tsx`, `(app)/notifications/page.tsx`, `(app)/issues/[issueRef]/_components/issue-page-component-composition.tsx`, etc.) added `mx-auto max-w-[1200px]`, `max-w-[1280px]`, or `max-w-3xl`, creating an inner box inside the shell inset.

3. **Excessive Cards & Nested Chrome**:
   - Quiet data tables (`ProjectsTable`) designed for hairline borders were repeatedly wrapped in `<ProjectsCard padding={false}>` (which adds a 22px rounded border, white background, and card framing).
   - Pages and feature components (Home, Projects, Issues, Cycles, Phases, Reports) wrapped sections, forms, and tables in `<ProjectsCard>`, pushing content inward with stacked gutters and rounded borders.

## Implementation Steps

1. **Shell and Canvas Normalization**:
   - Ensure the app root uses a clean, full-viewport background (`--projects-frame`) without exposing the presentation canvas color (`#dcdcde`) on `html` or mobile `body`.
   - Ensure the sticky sidebar and main panel sit cleanly in the full workspace.

2. **Remove Unnecessary Page Max-Width Constraints**:
   - Remove `mx-auto max-w-[1200px]` from [page.tsx](<file:///root/projects/876/apps/projects/src/app/(app)/page.tsx>).
   - Remove `mx-auto max-w-[1280px]` from [issue-page-component-composition.tsx](<file:///root/projects/876/apps/projects/src/app/(app)/issues/[issueRef]/_components/issue-page-component-composition.tsx>).
   - Remove `mx-auto max-w-3xl` from [notifications/page.tsx](<file:///root/projects/876/apps/projects/src/app/(app)/notifications/page.tsx>).

3. **De-card Tables and Sections across Core Routes**:
   - **Projects List**: Remove `<ProjectsCard padding={false}>` from [projects-data.tsx](file:///root/projects/876/apps/projects/src/features/projects/components/projects-data.tsx) and [page.tsx](<file:///root/projects/876/apps/projects/src/app/(app)/projects/(list)/page.tsx>) fallback; use quiet table container with hairline borders.
   - **Issues List**: Remove `<ProjectsCard padding={false}>` from [issues-data.tsx](file:///root/projects/876/apps/projects/src/features/projects/components/issues-data.tsx) and [page.tsx](<file:///root/projects/876/apps/projects/src/app/(app)/issues/(list)/page.tsx>) fallback.
   - **Cycles**: Remove `<ProjectsCard>` from [cycle-list-data.tsx](file:///root/projects/876/apps/projects/src/features/projects/components/cycle-list-data.tsx), [cycles/page.tsx](<file:///root/projects/876/apps/projects/src/app/(app)/cycles/page.tsx>) fallback, [cycle-header.tsx](file:///root/projects/876/apps/projects/src/features/projects/components/cycle-header.tsx), [cycle-issues.tsx](file:///root/projects/876/apps/projects/src/features/projects/components/cycle-issues.tsx), and [cycle-issue-picker.tsx](file:///root/projects/876/apps/projects/src/features/projects/components/cycle-issue-picker.tsx).
   - **Phases**: Confirm and complete uncommitted changes in [phase-list-data.tsx](file:///root/projects/876/apps/projects/src/features/projects/components/phase-list-data.tsx), [phases/page.tsx](<file:///root/projects/876/apps/projects/src/app/(app)/phases/page.tsx>), [phase-filter-bar.tsx](file:///root/projects/876/apps/projects/src/features/projects/components/phase-filter-bar.tsx), [phase-detail.tsx](<file:///root/projects/876/apps/projects/src/app/(app)/phases/[phaseId]/_components/phase-detail.tsx>), [phase-comments.tsx](file:///root/projects/876/apps/projects/src/features/projects/components/phase-comments.tsx), and [phase-custom-fields-form.tsx](file:///root/projects/876/apps/projects/src/features/projects/components/phase-custom-fields-form.tsx).
   - **Project Detail**: Flatten `<ProjectsCard>` on Project Health and Work table in [project-detail-data.tsx](<file:///root/projects/876/apps/projects/src/app/(app)/projects/[projectId]/_components/project-detail-data.tsx>).
   - **Home Dashboard**: Flatten `<ProjectsCard>` wrappers in [home-dashboard.tsx](file:///root/projects/876/apps/projects/src/features/home/home-dashboard.tsx) into quiet, document-divided sections.
   - **Reports**: Flatten `<ProjectsCard padding={false}>` on report tables ([ai-delivery-data.tsx](file:///root/projects/876/apps/projects/src/features/reports/components/ai-delivery-data.tsx), [budget-variance-table.tsx](file:///root/projects/876/apps/projects/src/features/reports/components/budget-variance-table.tsx), [project-health-table.tsx](file:///root/projects/876/apps/projects/src/features/reports/components/project-health-table.tsx), [time-report-table.tsx](file:///root/projects/876/apps/projects/src/features/reports/components/time-report-table.tsx), [workload-table.tsx](file:///root/projects/876/apps/projects/src/features/reports/components/workload-table.tsx), [work-report-panel.tsx](file:///root/projects/876/apps/projects/src/features/reports/components/work-report-panel.tsx)).
   - **Issue Detail**: Flatten `<ProjectsCard>` in [issue-comments.tsx](file:///root/projects/876/apps/projects/src/features/projects/components/issue-comments.tsx) and [issue-acceptance-criteria-data.tsx](file:///root/projects/876/apps/projects/src/features/projects/components/issue-acceptance-criteria-data.tsx).

4. **Verification**:
   - Run design-system tests, relevant feature tests, typechecks, and ensure full visual consistency with the full-bleed workspace architecture.

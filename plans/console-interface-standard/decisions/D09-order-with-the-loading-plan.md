# Order of work with the instant loading plan

## Context

The plan `instant-app-loading` (PROJ-1191) changes the signed-in layout, `shell.tsx`, `sidebar.tsx`, `phone-shell.tsx` and `loading.tsx` files on its own integration branch. It says to leave the look of every screen alone.

## Decision

The two plans keep separate integration branches. This plan changes how the shell looks and how lists query. It does not change when things load, the service worker, or the signed-in layout's reads.

- Phases 1 and 13 here change the shell files. They merge `origin/main` first, and stay out of the navigation store, skeleton and streaming code.
- Whichever plan reaches `main` second merges `main`, resolves the shell files and repeats its own shell tests.
- List skeletons read their columns from the same place as the table (Phase 5), so the loading plan can reuse them.

## Consequences

The two orchestrators tell each other before merging to `main`. One release carries both if they land within a day.

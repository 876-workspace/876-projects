# Design system and layout documentation

Phase 8 of plans/console-design-system (PROJ-242). Depends on Phases 1 to 7 being merged.

## Objective

Document Projects' design system and the new layouts in 876 Projects docs.

## Scope

Docs pages in the PROJ project only. No docs files in the repository.

## Requirements

1. Read the merged code in `src/design-system/` and the changed feature folders first.
2. Update the existing Projects design and layout pages, found with `projects_context` for `src/design-system`; create a page only where none exists. Cover tokens and tones, the module list by folder, the phone patterns, and the timeline, grid, dashboard, rota and calendar layouts.
3. State that Console's design system is the source and how a later change is copied over (decision D02).
4. Publish with the `docs.write` workflow.

## Constraints

- Follow the 876 engineering handbook writing rules.
- Do not edit code.

## Verification

`docs.check` passes for the PROJ project.

## Deliverables

The published pages and report `plans/console-design-system/reports/08-documentation.md` listing them.

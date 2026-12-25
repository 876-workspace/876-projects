# Agent types and launch guide

## Objective

One guide in 876 Projects explains agent types, launching, approval, batches and handover, for people and for agents.

## Scope

The documentation of the project PROJ. No files in the repository. The orchestrator of this plan writes it after the release.

## Requirements

- Read the merged code and every report of this plan first. The code wins over the Briefs.
- Update the existing pages on launching, sessions and fleet accounts where they cover the subject. Add one page only for what has no home.
- Cover: the seven types and what each may do; changing a type; the launch check and `--fix`; who becomes the parent; approving a delivery; what "Blocked" means; `eight76 batch`; `eight76 handover` and how it differs from `eight76 handoff`; and what happens while 876 is unavailable.
- Update the shared guidance that mentions `--role` or says that an orchestrator never commits.
- Every command in the guide was run once against the released version.

## Constraints

Plain language, short pages, one example for each task.

## Out of scope

Internal design.

## Verification

- The `docs.check` workflow passes for the changed pages.
- Each command was run, and its result is in the report.

## Deliverables

The published pages, the guidance changes and `plans/low-friction-agent-launches/reports/13-agent-types-and-launch-guide.md`.

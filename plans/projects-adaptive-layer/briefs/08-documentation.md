# Write the Projects adaptive layer guide

Issue: PROJ-985 · Plan: Adaptive layer in 876 Projects, Phase 8 · Worker: Gemini Hydrogen or a free model

## Objective

876 Projects documentation explains how Projects pages use the adaptive layer and how to sync it from Console.

## Scope

- Read the merged code in `src/design-system/adaptive/` and `SOURCE.md` first.
- Update the existing Projects design-system page in 876 Projects docs, or add a section to it; do not create a docs folder in the repository. Publish with the `docs.write` workflow.
- Cover: the layers, when to wrap something in an adaptive component, the per-page playbook, top-bar configurations, and the Console sync procedure from D03.

## Constraints

- Docs live only in 876 Projects. No files under the repository except the report.
- Plain English, sentence-case headings, real file paths only.

## Verification

- `docs.check` for the changed paths, output pasted.

## Deliverables

- The published page.
- `plans/projects-adaptive-layer/reports/08-documentation.md`.

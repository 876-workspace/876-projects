# AI catalog documentation

Project: PROJ
Issue: PROJ-367
Goal: Native AI catalog

The AI catalog and the removal of launch profiles are merged and live. This plan covers the last phase: documentation pages in 876 Projects, written from the merged code. It was part of the earlier catalog plan; that plan's Run is finalized, so the phase moves here.

## Summary

One Brief writes eight pages with the `docs.write` workflow: the catalog, finding models, launching by model and effort, cost, delivery reports, AI plans, catalog administration and what's next. Pages replace every page that still describes launch profiles.

## Phases

| Phase | Issue | Brief |
| --- | --- | --- |
| 1 AI catalog documentation | PROJ-367 | 14 |

## Out of scope

Code changes. The worker publishes pages and writes a report only.

## Verification

Each command, flag and field in a page is checked against the code. The `docs.check` workflow passes for the changed paths.

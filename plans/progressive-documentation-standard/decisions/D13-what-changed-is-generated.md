---
id: D13
status: accepted
date: 2026-11-13
---

# D13: "What changed" is a generated view per Application

## Context

Stripe has a changelog. The archetypes already name "Changelog" and "Release notes" as navigation categories (`sdk/src/docs-archetypes.ts`), and nothing fills them. 876 records everything a changelog needs: completed Runs, their Execution Reports, the pages each Run changed (`DocsPageLink`, page revisions), the Decisions made, and, after the definitions plan (its D14), a "How it works now" section in every implementation report. `change_tour_get` already assembles this for one Run.

## Decision

- A generated view, **What changed**, per Application: completed Runs that changed its sources, newest first. Each entry shows the Run's outcome sentence, its "How it works now" text, the pages it created or changed, and the Decisions it recorded.
- It is built by one read in `apps/api` that reuses the Change Tour assembly for each Run. No new stored data.
- It appears in the Project's Docs beside the Decisions and, for the last ten entries across Applications, on the System map (D12).
- No agent writes a changelog. No page kind (D04).
- Entries are internal. Customer-visible release notes are out of scope.

## To confirm before the child brief

Which function builds the Change Tour (`change_tour_get` in `mcp/src/software-tools.ts` calls it) and whether it can be called for many Runs without one query per Run.

## Why

The owner's question after any delivery is "what did that change, in words I can follow?" The answer is already written in the report; it only has to be shown where the documentation is read.

## Rejected

- Generating release notes with a model at view time: nondeterministic, and it restates text a worker already wrote and a reviewer already checked.

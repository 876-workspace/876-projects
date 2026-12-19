# Publish event table renamed to DocsPageRelease

## Context

`DocsPublication` (`projects_docs_publications`) records one publish event for one page revision. D02 needs the word publication for the book of pages.

## Decision

Rename the model to `DocsPageRelease` and the table to `projects_docs_page_releases`, with every reference in code. Projects is pre-launch, so there is no alias or compatibility view.

## Consequences

The rename lands in Phase 2 in the same migration that adds the publication table, so the word never means two things in one release.

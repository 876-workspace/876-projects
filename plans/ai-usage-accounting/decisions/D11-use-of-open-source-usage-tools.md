# Use of open source usage tools

## Context

ccusage, codeburn and tokscale read the same files and are MIT licensed. They are applications with their own command line, cache and prices.

## Decision

- Projects keeps its own small readers in the CLI and adds no dependency on these tools.
- Their documented rules are the reference for formats. The research file links them.
- If a function is copied closely, its file names the project, the link and the MIT licence, and `THIRD_PARTY_NOTICES.md` lists it.
- The LiteLLM price file is read as data by the catalog refresh.

## Rationale

Projects needs records per execution with its own identity, not a report. Starting a second program on every machine adds an install and another thing to update.

## Alternatives considered

- **Run `ccusage --json`.** It returns totals per day or session, without request ids.

## Consequences

A format change has to be followed here. The fixtures show where a reader stops matching.

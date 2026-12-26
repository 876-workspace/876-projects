# Live records guide

## Objective

People and agents can read running work through the API, SDK, command line or MCP from one page of documentation, and the sizes and times of the plan are measured again on the released version.

## Scope

The documentation of the project PROJ, and one report in this folder. The orchestrator writes this phase after the release. It is not for Claude Duet: it needs 876 Projects and the production API.

## Requirements

### 1. Guide

- Read the merged code and every report of this plan first. The code wins over the Briefs.
- Update the page on the compact live view, which `plans/live-agent-list` Phase 3 describes, and the pages that mention `eight76 live` or `session.live`. Add one page, "Live records", for the format.
- Cover: the three records with every field; the four states, `health` and `outcome`; the three levels with one request each; pages; `expand[]` with its allowed paths; changes, with the loop a caller writes and what it does after `live/cursor-expired` and `cursor: null`; and who sees machine and account.
- Give each example as a request and its answer, for the API, the SDK, the command line and MCP.
- Say in the shared guidance for orchestrators that `session.live` answers one level, and that they ask for the agents of one orchestrator.

### 2. Measurement

- Change `../research/measure-reads.mjs` to the new requests, add level 2, level 3 and changes, and run it once from the same machine as before.
- Put both tables next to each other in the report. Name the number of orchestrators and agents at that moment.

### 3. Todos of workers

- Read the live view for the first five Claude workers launched after the release. In the report, give the age of each one's todo list after one hour of work.
- Try the names in the "Uncertain" part of `../research/01-why-todos-stay-on-the-first-item.md` with one worker. If the native tool then exists, file an Issue to use it. Change nothing here.

## Constraints

Plain language and short pages. No account names, machine names or keys in examples.

## Out of scope

The design of the live view, and usage data.

## Verification

- The `docs.check` workflow passes for the changed pages.
- Each command and request in the guide was run once against the released version, and the result is in the report.

## Deliverables

The published pages, the guidance change, and `plans/live-view-data/reports/07-live-records-guide.md`.

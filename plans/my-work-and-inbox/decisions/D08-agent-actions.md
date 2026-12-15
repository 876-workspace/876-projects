# Agent actions from My Work are requests and Projects approvals only

## Context

The merged draft offered pause, resume, cancel, retry and reassign. The owner is concerned about AI provider terms when a product drives subscription harnesses, and Projects must not overstep T3 Code.

## Decision

- From My Work a person can:
  - open the Run, its report and its Issue
  - send a **request**: a comment the agent reads through MCP on its next turn, marked as a request
  - **approve or reject** an approval that Projects itself issued (open Decisions, `decisionApproval`)
  - **request changes** on a finished Run, which starts a new Run on the same Issue through the existing delegate flow
- Direct process control (pause, cancel, kill) is not offered. It is a later Issue behind an organization setting, off by default.

## Consequences

A request is not a guarantee. The UI says "Sent to the agent", not "Done".

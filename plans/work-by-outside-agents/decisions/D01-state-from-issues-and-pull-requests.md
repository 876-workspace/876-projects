# Where the state of outside work comes from

Status: accepted

## Context

An outside agent may report to 876, report late, or never report.

## Decision

Issues and pull requests decide. A handoff item is finished when all Issues of its phase are done, or when its pull request merges. A report from the agent can move an item earlier, never hold it back.

## Consequences

A handoff can finish without the agent saying anything. An item does not claim that the agent did the work.

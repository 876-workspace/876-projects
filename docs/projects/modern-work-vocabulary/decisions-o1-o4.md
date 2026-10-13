# Projects vocabulary decisions

The user's full-update requirement supersedes the proposed presentation-only migration. Storage, contracts, routes, tool names, and product copy use modern terms. No aliases, flags, dual routes, or dual fields are retained.

1. Goal and Milestone are independent. An Issue has nullable parentIssueId, milestoneId, and cycleId. A Goal is a goal-type Issue; a Milestone is a separate project-level record. Grouping by Goal then Milestone is a view.
2. Milestones retain optional startDate and targetDate. Cycle remains the scheduling window.
3. Only the goal work-item type represents a Goal. Other parent links remain sub-issue relationships. Existing epic and initiative type rows migrate to goal, preserving references and customized names.
4. Steps belong to Runs. Plans are Wiki-backed documents with immutable revisions. Canonical Issue Plans use kind issue-plan; generic Plans use kind plan. Runs pin Plan revisions.

Executions receive zero or one Brief through briefId and produce zero or more Execution Reports. Verification attaches to a Run with optional Step, Brief, and Execution scope. Agent identity is descriptive; no Agent entity is introduced.

See [the domain model](../domain-model.md) for the current specification.

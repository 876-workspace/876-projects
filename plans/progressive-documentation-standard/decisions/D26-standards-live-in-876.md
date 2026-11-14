---
id: D26
status: accepted
date: 2026-11-13
---

# D26: The documentation standard lives in 876 and is delivered and computed by the server, not copied into repositories

## Context

The owner: rules files, guidance and templates "weren't being transferred over into the different projects … even the planning structure was not shared into the 876 monorepo … it deviated from it, even though those rules were synchronized inside 876 Projects, or were supposed to be. So how can we really make … the overall documentation process stick? What would it look like being programmatic?" The monorepo will be split into more repositories, which multiplies the problem.

Why it did not stick: the planning structure existed only in this repository's own instructions and in one agent's memory. It was never in 876's guidance, so an agent in another repository was never told it. Anything that lives in a repository file reaches only agents in that repository.

What 876 has: guidance delivered to every agent session through the MCP (`guidance_resolve`, `guidance_get`), preferences with organization, team and project scope, a repository contract that `guidance_resolve` reports as `current`, `stale`, `missing` or `edited-by-hand`, and an archive of repository instruction files (preferences plan, Phase 11; its D12 lists delivery, two-way sync, drift alerts and skills install as follow-up).

## Decision

Documentation sticks through three mechanisms, in this order of strength:

1. **Computed.** What documentation is owed is derived by the server from the code changes it observes and the organization's depth (D06, D11). No instruction has to be read for a requirement to exist. This works in any repository, any harness and any workflow.
2. **Delivered.** The standard (what a feature is, the templates, depth, the first map) is 876 guidance, sent to the agent at the moment it applies: at session start, in `brief_context`, and in the results of the documentation tools (D20). An organization's own additions are organization guidance, delivered the same way to every repository of that organization.
3. **Mirrored.** A repository's instruction file carries a short pointer to 876, not a copy of the standard. The repository contract check reports when it is missing or stale.

- Nothing about the documentation standard is copied into `AGENTS.md`, `CLAUDE.md`, rules files or skills. A copy is the thing that drifted.
- The user's and the repository's own instructions still win where they say something different (D17).
- **Synchronizing an organization's rules, skills, agent files and instruction files across its repositories is a separate product capability**, not part of this plan. It is filed as its own Issue with the evidence above, building on the preferences plan's repository-instructions archive. This decision fixes the principle that capability must follow: 876 is the source, repositories receive.

## Why

The only instructions that reach every repository are the ones the server sends. The only requirements that cannot be forgotten are the ones the server computes.

## Rejected

- Installing the standard into each repository's instruction files: it is how the planning structure was lost.
- Building rules and skills synchronization inside this plan: it needs its own design for conflict, ownership and harness-specific formats.

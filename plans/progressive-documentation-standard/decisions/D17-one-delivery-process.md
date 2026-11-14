---
id: D17
status: accepted
date: 2026-11-13
---

# D17: 876 records whatever workflow a team uses; the eight stages are a pattern it offers, never a requirement

## Context

The owner asked for "a structure or pattern of using 876 Projects", and then set its limit (2026-11-13): "The aim is not really to force anyone in any particular style of programming or any particular AI workflows … We simply want to use 876 Projects as the surface in which these details are recorded … it's not mandatory … we will adopt around the user's existing workflow."

The MCP policy table lists 166 tools (`mcp/src/tool-policy.ts`). The sequence of a delivery is described in prose in three places (core contract, `projects/workflows`, the orchestrator and worker defaults), without saying which record each step leaves.

## Decision

- **876 is a surface for records.** Plans, Decisions, Briefs, phases, Reports, Reviews and Verification are each optional. 876 stores the ones a workflow produces and never requires the others. A team that writes no Plan, uses no Briefs or works in one long session is using 876 correctly.
- **The user's and the repository's instructions decide the workflow.** This is the existing authority order (user, repository, organization guidance, 876 defaults); this decision states that it also covers process.
- **The eight stages are a pattern, offered when nothing else is given**: Start, Understand, Plan, Assign, Build, Report, Review, Close. The guide `projects/process` (`guidance/agent-text.md` §8) describes them as "a common shape" and says where each record goes if it is made. It uses no "must".
- **Where a record goes is fixed; whether it exists is not.** A choice is a Decision, an assignment is a Brief, an account of work is a Report. That is vocabulary, and it holds in any workflow.
- **Only documentation is computed**, and only when the Documentation module is on: 876 derives what is owed from the code changes it observes, whatever workflow produced them (D18, D26). Whether that ever blocks is the organization's choice (D08).

## Why

A product that prescribes a workflow fits one team. A product that records any workflow and computes documentation from the code fits every team, and still gives a team with no process a good one to start from.

## Rejected

- A mandatory process with enforced stages: the owner ruled it out.
- No pattern at all: a team or an agent with no process then has nothing to follow, and 166 tools give no order.

## Amendments

- 2026-11-13: rewritten from "Every delivery follows the same eight stages" after the owner's feedback. The stage names are kept.

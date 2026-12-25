# Approval of a delivery

## Context

"You have full approval" has no place in 876 Projects, so each new session asks again and Decisions wait.

## Decision

An approval is a record on a Goal or a Plan with any of three scopes: decisions, merges, deploy. Only a signed-in person can create or withdraw one. Agents can read it.

- **Decisions:** proposed Decisions in the delivery become accepted in that person's name. An orchestrator of the delivery may accept later ones, and the Decision names the approval it used. Open questions and Decisions a person rejected are never covered.
- **Merges and deploy:** quoted in launch instructions and in `projects_context`.
- An approval ends when its Goal or Plan is completed or canceled, or when a person withdraws it. A Goal's approval covers the Plans in that Goal.

## Rationale

The owner approves once per delivery. Storing who, when and what lets every session rely on it.

## Alternatives considered

- **A project-wide setting.** Too wide and easy to forget.
- **A comment that says "approved".** Agents can write comments.

## Consequences

`assertDecisionApprovalAllowed` gains one exception, and it needs tests for every kind of caller.

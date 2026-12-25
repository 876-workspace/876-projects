# Agent types are the execution roles

## Context

`DELEGATION_ROLES` in `sdk/src/delegations.ts` already lists orchestrator, implementer, researcher, reviewer, verifier, planner and documenter. A role is only a label: every launch gets the same instructions and checks.

## Decision

A type is a role with a definition. One table in the SDK gives each role its name, instructions, Git rights, package need, parent rule and authority. The stored field stays `role`. The command line and MCP take `--type` and `type`, which replace `--role` and `role`. `documenter` is shown as "Writer", and `writer` is accepted as input. An organization can change the settings of a type or add its own type, always based on one of the seven roles.

## Rationale

A second concept beside roles would leave two lists to keep in step. Server permissions already follow the role.

## Alternatives considered

- **Five new types beside the roles.** Two overlapping lists.
- **Free-form types.** The server could not say what such an agent may touch.

## Consequences

A custom type can narrow the rights of its base role, and never widen them.

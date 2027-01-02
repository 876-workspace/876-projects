# Issue of an orchestrator

Status: agreed

## Context

The first launch of an orchestrator without an Issue moves it to the worker's Issue (`delivery.managed-delegation-service.ts:994`). It stays there when that Issue is done. This was made so that an orchestrator leaves the list of sessions without an Issue (PROJ-243, PROJ-261).

## Decision

A launch never moves the session that launches. Only the session itself takes an Issue, with `projects_session` or a claim.

The card of an orchestrator names, in this order and at most five: its own Issue while that is open, the open Issues it claims, the open Issues of its running workers. Without any, it shows its current to-do as its title. A sub-agent without an Issue of its own shows the Issue of its parent only while that is open.

## Consequences

An orchestrator that only launches keeps its session on the standing Issue, and its card still names the real work.

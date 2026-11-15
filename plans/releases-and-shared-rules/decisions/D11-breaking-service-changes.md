---
id: D11
status: accepted
date: 2026-11-15
---

# D11: Breaking service changes ship as one coordinated group

## Decision

- An **additive** service change (new field, new endpoint) releases alone. Consumers adopt later.
- A **breaking** service change (rename, removal, tightened validation) is a Goal. Projects lists the consumers that must
  be in it: every unit with a `consumes`/`calls` relation to the service, and every unit whose latest production
  bill of materials contains the service's SDK. Each consumer gets an Issue under the Goal.
- The group deploys in one window: service first, then consumers, then smoke checks. Nothing in v0 keeps the old
  shape alive (D01).

## Why

Release control does not make a running API independent: a deployed breaking change hits every consumer at once.

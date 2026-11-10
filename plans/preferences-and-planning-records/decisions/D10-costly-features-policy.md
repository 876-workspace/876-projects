---
id: D10
status: proposed
date: 2026-11-09
---

# D10: Costly features: tri-state policy, personal preference, trigger guard

## Context

Some harness features spend much more usage. Verified on this host: Claude Code **Ultracode** ("standing dynamic-workflow orchestration at any effort level") has a keyword trigger that is on by default (the word `ultracode` in a prompt opts that turn into the Workflow tool); Claude Code also has `ultrareview`. The user does not want 876 to trigger these by default but wants them allowed where people accept the cost. Credits may belong to the organization, and limits to the individual.

## Decision

- Harness catalog feature entries: `{ key, harness, costClass, trigger?: { keyword?, flag?, setting? } }`.
- Policy `agents.features.<key>` (org/team/project; lockable; edition may lock): `allow | ask | disable`. Personal (user): `inherit | allow | ask | disable`. The effective value is the more restrictive of the two. `inherit` leaves the harness's own configuration in charge.
- Defaults: premium features `disable`; `codex:goals` `allow` (D09).
- **Trigger guard**: 876 never emits a known trigger keyword for a feature that is not allowed. This covers guidance installation, brief rendering and `delegate` prompts, and a test asserts it for seeded text.
- `delegate` refuses disallowed premium arguments. Observed launches are surfaced in notices, not blocked. 876 never edits harness configuration.

## Why

The payer sets the ceiling and the person spending usage chooses within it. The guard closes the accidental-activation path that a keyword trigger opens.

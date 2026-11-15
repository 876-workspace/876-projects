---
id: D08
status: accepted
date: 2026-11-15
---

# D08: Four records; everything else is derived

## Decision

Store: `ReleaseUnit`, `Release` (extended), `ChangeEntry`, `Deployment`. Field lists are in plan §10.

Derive, never store:

- current version per environment (latest succeeded `Deployment`);
- compatibility and "behind" (bills of materials + `consumes`/`uses` relations + latest released versions);
- adoption state (whether a consumer's latest release contains a producer version);
- pending changes (unreleased `ChangeEntry` rows);
- standards drift (latest `guidance check` Verification).

Approvals are fields on `Release` (and each note view) plus activity events. A failed deploy attempt is a
`Deployment` row with status `failed`. Check evidence is the existing Verification record.

## Not chosen

Codex's ComponentDependency, ReleaseDependencySnapshot, DependencyAdoption, ReleaseArtifact, DeploymentAttempt,
ReleaseApproval, GovernanceSnapshot and GovernanceCompliance tables. Each duplicates a fact that is already stored or
can be computed, and each would need its own consistency rules.

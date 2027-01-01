# No launch without its rules

Status: agreed

## Context

When settings cannot be read, 876 starts workers as if the organization had no rules. A comment calls that intended, and no Decision confirms it.

## Decision

A launch whose rules or locks cannot be read is refused as temporary, before anything is created. Workers that already run go on. Places that only show a setting say that it could not be read.

An unknown key in a read never hides the known ones.

## Consequences

A short fault of the database delays launches by some seconds. That is better than work with a model that an organization has denied.

# Team Issue identifier decision

Date: 2026-10-23. Status: accepted; allocator cutover is pending identity audit.

Canonical Issue identifiers remain immutable through Team moves. Existing IDs,
numbers, links, authorship and historical events are preserved. An alias table
provides a future lookup namespace, with a tenant-qualified unique identifier and
a composite foreign key preventing cross-tenant alias targets.

The expansion leaves `Issue.projectId` required, adds nullable `Issue.teamId`, and
retains the existing Project allocator unchanged. No Issue is allocated by both
counters. Team allocation must increment the Team counter and insert the Issue
and its canonical alias within one transaction. No `MAX + 1` allocation is allowed.

The diagnostic migration planner copies the Project's next-unused counter and
reports counters that do not exceed existing prefix numbers. It does not repair
them or modify identifiers. Existing prefix/key collisions must be reviewed
before enabling numbering. In particular, newly created independent Teams must
not adopt an existing identifier namespace with a reset counter.

The Team allocator migration replaces the `(projectId, number)` Issue unique
constraint with a lookup index: multiple Teams can legitimately allocate the
same numeric suffix within one Project. A `(teamId, number)` constraint would
also be incorrect for immutable identifiers moved between Teams. Tenant-wide
identifier/alias uniqueness is authoritative, while atomic Team counters
prevent collisions for new allocation within each Team namespace.

The alias table is currently expansion scaffolding. Canonical alias backfill,
alias-capable API lookup and allocator cutover must ship together with namespace
collision validation. The existing lookup path continues to resolve canonical
identifiers during this stage.

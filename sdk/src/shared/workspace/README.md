# Folded workspace contracts

This directory is part of the public `@876/projects` SDK. The former
`@876/workspace` package is no longer a workspace or publication in this repository.
Runtime provider clients belong in `src/server/providers/workspace/`; consumers use
Projects resource methods. The reference below preserves upstream wire and
contract details rather than an instruction to install the former package.

# @876/workspace

Organization workspace projections of the Core API. Use
`@876/workspace/session` for a signed-in member and
`@876/workspace/operator` for server-side platform administration.

At session authority, `orgAppRoles` supports list, retrieve, create, update,
and delete for one organization's app. `orgAppPermissions.list` reads that
app's permission catalog. The Core API remains the authorization boundary.

`@876/workspace/app-access` is a browser-safe contract entrypoint. It reexports
Core-owned schemas and types for app roles, permissions, memberships, members,
and invite tokens. It has no operator client runtime.

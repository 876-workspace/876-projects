# Write the provider authoring documentation

## Objective

After Phases 1 to 4 merge, a local documentation worker reads the merged code and publishes two pages to project PROJ with the `docs.write` workflow: "Choosing providers" and "Writing a provider package".

"Choosing providers" covers the `<KEY>_PROVIDER`, `PROJECTS_PROVIDERS` and `PROJECTS_PROVIDER_PACKAGES` settings, the built-in ids, and each startup error. "Writing a provider package" covers the `ProviderPackage` contract, validation, capabilities and the boundary check. Update existing pages that `projects_context` lists instead of creating duplicates.

Tracking: Issue PROJ-827; plan "Provider registry without hosted-specific code", Phase 5; worker: local documentation worker with the 876 Projects MCP (not a cloud agent).

## Constraints

No repository files. No private hostnames or variable values. Stripe-style pages: short sections, tables, one example package.

## Verification

Both pages render in 876 Projects docs; every environment variable in `apps/api/.env.example` that selects a provider appears on "Choosing providers".

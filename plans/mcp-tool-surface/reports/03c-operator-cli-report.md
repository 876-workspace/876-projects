# Report: 03c operator CLI (Brief impbrf_4c372db2262b4c33bb8d93a8b3c99ce4)

Status: complete. Nothing committed or built.

## What changed

- `cli/src/operator/shared.ts` (new): option parsing, `--yes` guard, credential resolution via `resolveDelegationApi` (as `eight76 plans`), `--json`/summary output, SDK error printing.
- `cli/src/operator/routing.ts`, `policy.ts`, `repos.ts`, `projects.ts`, `labels.ts`, `catalog.ts` (new): one module per command family.
- `cli/src/operator/deploy-rollback.ts` (new): `--yes` guard for the existing `eight76 deploy rollback`.
- `cli/src/operator/index.ts` (new): dispatch, group list, usage lines.
- `cli/src/operator/operator.test.ts` (new): 32 tests.
- `cli/src/cli.ts`: imports, usage line (adds the six groups and the operator usage block, `--yes` on the rollback line), dispatch for the six groups, rollback guard before `commandDeploy`.

No `access.ts`: `access_grant` is `route=write`, so there is no access command.

## legacy tool → command (18 `route=cli` rows)

| legacy tool | command | status |
|---|---|---|
| agent_routing_get | `eight76 routing show` | new |
| agent_routing_config | `eight76 routing set --yes` | new |
| ai_catalog_models_list | `eight76 catalog models` | new |
| ai_catalog_model_get | `eight76 catalog model <key>` | new |
| ai_catalog_harnesses_list | `eight76 catalog harnesses` | new |
| ai_catalog_harness_get | `eight76 catalog harness <key>` | new |
| ai_catalog_runtime_options_get | `eight76 catalog runtime-options` | new |
| ai_catalog_attribution_resolve | `eight76 catalog attribution` | new |
| development_policy_get | `eight76 policy show <project>` | new |
| development_policy_update | `eight76 policy set <project> --yes` | new |
| label_create | `eight76 labels create` | new |
| project_create | `eight76 projects create` | new |
| repositories_create | `eight76 repos add` | new |
| repositories_update | `eight76 repos set <repository> --yes` | new |
| deployment_rollback | `eight76 deploy rollback` | existing (`cli/src/deploy.ts`, calls `releaseUnits.rollback`); `--yes` guard added from `cli.ts` |
| fleet_status | `eight76 fleet` | existing, not duplicated |
| runtime_capabilities_get | `eight76 doctor` | existing, not duplicated |
| usage_summary | `eight76 usage` | existing, not duplicated |

Each new command calls the same SDK method the legacy handler called (`agentConfiguration.routing/updateRouting`, `delivery.policy.retrieve/update`, `delivery.repositories.create/update`, `projects.create`, `labels.create`, `delivery.catalog.models/model/harnesses/harness/runtimeOptions/resolve`), through `api.projects` from `resolveDelegationApi`.

## Decisions made

- Flags are the SDK/MCP input fields in kebab-case. Nullable fields (`--url`, `--provider-key`, `--default-branch`, `--default-work-item-type-id`) take the literal `null` to clear.
- Repeatable pair flags: `--models-by-harness harness=model`, `--profiles-by-role role=p1,p2`; `--harness-order a,b`. `routing set` replaces the whole policy, as the legacy tool did.
- `policy set` enum values are read from `developmentTrackingPolicySchema` in the SDK, not copied. The archive/capture fields the agent schema omitted are not exposed. `--work-item-roles` and `--execution-rules` take JSON and the server validates them.
- `policy set` and `repos set` with no fields to change exit 2.
- `--yes` guard runs before credentials are resolved, so a dry run needs no login. Not logged in: prints `not logged in to 876 Projects`, exit 1. SDK error: message, exit 1. Bad arguments: message, exit 2.
- `deploy rollback` is in `deploy.ts` (forbidden to edit), so the guard sits in `cli.ts`. With incomplete arguments it falls through to that command's own usage. `--yes` is ignored by `deploy.ts` flag parsing.
- `catalog model|harness|runtime-options|attribution` always print JSON (the legacy output was JSON); the list commands print a summary line plus one line per entry, or JSON with `--json`.
- Tests are in one file (`operator.test.ts`) grouped by module, not one file per module.
- The branch was `lane-3c`, not `feature/mcp-tool-surface` as the shared rules name. I worked on it as given.

## Checks

| command | result | status |
|---|---|---|
| `pnpm --dir cli exec vitest run src/operator` | 1 file, 32 tests passed | observed |
| `pnpm --dir cli exec vitest run src/cli.test.ts src/deploy.test.ts` | 2 files, 20 tests passed | observed |
| `pnpm --dir cli typecheck` | one error, `src/release.test.ts(105,3)`: `publicChangelog` is `boolean \| undefined`. In a file I did not touch; no errors in `operator/**` or `cli.ts` | observed |
| `prettier --write cli/src/operator/*.ts` | formatted `shared.ts`; others unchanged | observed |
| `pnpm --dir mcp ...`, `pnpm --dir cli build`, full `pnpm --dir cli test` | not run (build forbidden; scope limited) | not-run |
| Live call to any command against a real API | not run; tests use a mocked client | not-run |
| `execution_report_submit` and `brief_context` | the 876 MCP server failed to connect (ENOENT `/root/.local/bin/876-projects-mcp`), so not submitted | could-not-run-here |

## TODO(guidance)

None. The command help strings are operator-facing CLI text.

## Contradictions found

- Brief step 3 lists `access grant` as destructive; the inventory now has no access command (route=write). Skipped as instructed.
- `apps/api` error text (`guidance.service.ts`, `delivery.execution-policy-service.ts`) still names the legacy MCP tools `ai_catalog_models_list` and `development_policy_update`. It must now name `eight76 catalog models` and `eight76 policy set` (inventory notes). That is outside this brief's paths.
- `release.test.ts` has a pre-existing typecheck error.

## What is left

- Submit this report through 876 once the MCP server is reachable.
- Phase 4c rewrites the text of the other CLI files.

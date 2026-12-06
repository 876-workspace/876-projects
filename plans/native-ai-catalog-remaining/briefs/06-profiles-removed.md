# Remove launch profiles from the CLI, MCP and routing policy

Issue: PROJ-360 · Plan: Native AI catalog, Phase 6 · Worker: Gemini Neon high

## Objective

After Phase 5, no launch reads profiles. This phase deletes them everywhere:

- the profile module and the `eight76 profiles` commands;
- the `--profile` flags;
- the `profile` field in delegation targets;
- `profilesByRole` in the routing policy, replaced by `routesByRole` (D10);
- the `Execution.rawProfile` column.

Every help text, usage string and MCP description says model, effort, harness and account instead.

## Where you work

Only in `/root/wt/native-ai-catalog` (branch `feat/native-ai-catalog`, Phases 1–5 committed). Read `D09` and `D10` in `plans/native-ai-catalog/decisions/` and the Phase 5 report `plans/native-ai-catalog/reports/05-launch-targets.md`. This phase touches many files; keep each change minimal and mechanical.

## Facts you need (verified 2026-12-06)

**Profile consumers.** Grep `profiles.js`, `LaunchProfileEntry`, `profileName`, `--profile`, `profilesByRole` and `rawProfile` to confirm the list:

- `cli/src/cli.ts`: `profiles` appears in the usage line (line 490) and in the `profiles` command group (around line 2652). There are 64 `profile` matches.
- `cli/src/daemon/`:
  - `accounts.ts`, `delegations.ts`, `eligibility.ts`, `keepalive.ts`, `offline-launch.ts`, `preflight.ts`, `profiles.ts`;
  - `root-sandbox.ts`, `run-command.ts`;
  - `usage-command.ts`, `usage-installs.ts`, `usage-preflight.ts`, `usage-snapshot.ts`.
- `cli/src/integration/doctor.ts`, `cli/src/native-worker-command.ts` and `cli/src/operator/routing.ts`. The last has `eight76 routing set --profiles-by-role` (lines 16, 22, 77–101).
- `mcp/src/delegation-tools.ts`: the `profilesByRole` input at lines 55–72. Also `mcp/src/schemas.ts` and `mcp/src/format.ts` (`rawProfile`).
- `sdk/src/agent-configuration.ts`: `agentRoutingPolicySchema` (line 16) is `{ harnessOrder, modelsByHarness, profilesByRole }`, a strict object.
- `sdk/src/delegations.ts`:
  - `delegationTargetSchema` has `profile` (line 41), and the status schema has `profile` (line 97);
  - `resolveProfile` reads `binding.metadata.profile` (line 410);
  - `profile` is put in the status (line 565).
- `sdk/src/ai-runtime.ts`, `sdk/src/ai-execution-runtime.ts` and `sdk/src/types.ts` carry `rawProfile`.
- API, `apps/api/src/modules/agent-configuration/agent-routing.service.ts`: it parses the stored `agentRoutingPolicy` JSON with `agentRoutingPolicySchema.safeParse` and returns an error when invalid. Stored policies may contain `profilesByRole`, which the new strict schema would reject.
- API, delivery module (`apps/api/src/modules/delivery/`):
  - `delivery.managed-delegation-service.ts:682` (`requestedProfile`) and `delivery.schemas.ts:1210` (`profile`);
  - `delivery.serializers.ts`, `delivery.repository.ts`, `delivery.execution-service.ts` and `delivery.execution-policy-service.ts` (`rawProfile`).
- Other API files: `apps/api/src/modules/agent-sessions/agent-session.service.ts` and `apps/api/src/modules/ai-catalog/ai-catalog.attribution.ts`.
- `Execution.rawProfile String? @map("raw_profile")` is at `apps/api/prisma/schema/delivery.prisma:550`.
- Web: `src/features/delivery/components/execution-runtime-snapshot.tsx`, `src/features/delivery/lib/execution-attribution.ts` and `src/features/projects/activity-agent.ts`.
- Migrations are written offline (`.agents/rules/database-schema.md`). The latest migration is from Phase 1 or later; name yours after it.

## Requirements

1. **Routing policy (D10).**
   - In `sdk/src/agent-configuration.ts`, replace `profilesByRole` with `routesByRole: z.record(z.string().min(1).max(100), z.array(z.strictObject({ model: z.string().min(1).max(200), effort: z.string().min(1).max(40).optional(), harness: z.string().min(1).max(100).optional() })).max(20)).default({})`.
   - Keep `harnessOrder` and `modelsByHarness`.
   - Update `agent-routing.service.ts`, the agent-configuration routes and their tests.
   - `resolvedModels` in `resolvedAgentRoutingSchema` stays.
2. **Migration**, named after the latest one:
   - `ALTER TABLE ... DROP COLUMN raw_profile` on the executions table;
   - an `UPDATE` that removes the `profilesByRole` key from every stored routing policy JSON (`agent_routing_policy - 'profilesByRole'`; find the table and column behind `tenant.agentRoutingPolicy`).
   - Remove `rawProfile` from `delivery.prisma` and regenerate the client.
3. **CLI.**
   - Delete `cli/src/daemon/profiles.ts` and its tests.
   - Move anything still needed (`isRouteSuspended`, `checkSecretLookingEnv`, `ProfileResolutionError` users) to `launch-target.ts`, or to the module that uses it. Search before moving.
   - Delete the `eight76 profiles` command group and its usage lines, and the `--profile` option on `delegate`, `run`, `usage`, `doctor` and every other command (grep `'profile'` in option tables).
   - In `cli/src/operator/routing.ts`, replace `--profiles-by-role <role=p,p…>` with `--route <role>=<model>[:<effort>][@<harness>]`, which can be repeated; the order is the preference order. Update the printed policy output.
   - Keep-alive, usage collection (`usage-*.ts`), `eligibility.ts`, `root-sandbox.ts` and `doctor.ts` read install entries (`accounts.json` instances) instead of profiles.
   - Doctor reports installs with their harness, account and config directory, and warns on an install whose config directory doesn't exist.
   - Remove `profile-not-found` and `account-config-required` from `PreflightCode` and `PREFLIGHT_ERROR_CODES`.
   - The daemon's start-up call to `import-profiles` (Phase 5) stays, so machines that still have `profiles.json` migrate on their next start.
4. **SDK delegations.**
   - Remove `profile` from `delegationTargetSchema` and the status schema. Remove `resolveProfile`, and put the resolved `label` from Phase 5 in the status as `route` (a string) if the status needs a display value.
   - Remove `rawProfile` from `sdk/src/ai-runtime.ts`, `ai-execution-runtime.ts` and `types.ts`.
5. **API.**
   - Remove `profile` from `delivery.schemas.ts:1210` and `requestedProfile` from `delivery.managed-delegation-service.ts`.
   - Remove `rawProfile` from the serializers, repository, execution service, policy service, agent-session service and attribution.
6. **MCP.**
   - `mcp/src/delegation-tools.ts`: the routing-policy tool takes `routesByRole` with the same shape as the SDK schema. Its description says "Preferred model routes per execution role (model, optional effort and harness), in order."
   - Every delegate or run tool input that had `profile` loses it. Make sure `model`, `effort`, `harness` and `account` exist and are described.
   - Remove `rawProfile` from `mcp/src/schemas.ts` and `format.ts`.
7. **Web:** remove `rawProfile` displays from the three files listed above. Nothing replaces them; model, effort, harness and account already show.
8. **Docs strings:** update `cli/README.md` and `mcp/README.md` (if present) and any `AGENTS.md` lines in this repo that tell agents to pass `--profile`. Search with `grep -rn -- "--profile\|eight76 profiles" --include=*.md . | grep -v plans/ | grep -v node_modules`, and replace each with the `--model/--effort/--account` form.
9. **Tests:**
   - Update every test that used profiles.
   - Add a routing-policy schema test that `routesByRole` is accepted and that `profilesByRole` is rejected.
   - Add a CLI test for `--route` parsing.
   - Add a test that `delegate --profile x` fails with the parser's unknown-option error.

## Constraints

- Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`. Never connect to a real database or apply the migration. Don't run `*-db` or integration test configs.
- Don't write the real `~/.876` files.
- Don't edit `apps/api/src/modules/ai-catalog/**` beyond removing `rawProfile`, or `apps/api/src/modules/delivery/delivery.usage.ts`. Another phase may be working there.
- Pre-launch: no compatibility aliases, deprecated flags, re-exports or version fields. Removed flags simply don't exist.
- Heavy commands only through `eight76 heavy --class check -- <command>`; vitest by path with `--maxWorkers=1`.
- Don't commit, push, switch branches, stash or reset.

## Out of scope

The launch resolution logic itself (Phase 5). Catalog UI (Phase 10). A routing-policy settings page (none exists; don't add one).

## Verification

Run and report each with its real output:

- `pnpm --filter @876/projects-api generate`, `pnpm check:database`
- `pnpm --dir cli typecheck`, `pnpm --dir mcp typecheck`, `pnpm --filter @876/projects typecheck`, `pnpm --filter @876/projects-api typecheck`
- web: `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- `npx vitest run cli/src/daemon cli/src/operator mcp/src/delegation-tools apps/api/src/modules/agent-configuration sdk/src/delegations --maxWorkers=1` (by package, with matching paths)
- `grep -rn "profilesByRole\|rawProfile\|raw_profile\|LaunchProfileEntry\|eight76 profiles" --include=*.ts --include=*.tsx --include=*.md --include=*.prisma . | grep -v node_modules | grep -v "plans/\|prisma/migrations/2025\|prisma/migrations/2026120[0-4]"` (expected: nothing)

## Deliverables

Write `plans/native-ai-catalog/reports/06-profiles-removed.md`: Summary, Changes, Changed files, the migration SQL, Verification table, Deviations, Known limitations, and a short "Announcement for other orchestrators" paragraph the orchestrator can send before merge: what changed in `eight76 delegate`, the new flags, and that `profiles.json` is migrated on daemon start.

## Carried over from Phase 5

- Daemon startup now calls `importProfiles` when `profiles.json` exists and `accounts.json` has no installs; that renames `profiles.json` to `profiles.json.migrated`. Callers that still read `profiles.json` (`usage-snapshot.ts`, `keepalive.ts`, `usage-command.ts`, `doctor.ts`, `accounts.ts`, `cli.ts`, `run-command.ts`) are yours: move every one of them to the install entries in `accounts.json`, then delete `readProfilesConfig`, `writeProfilesConfig`, the profile types and `resolveProfileWithSdk` and `resolveLaunchProfile` once nothing calls them. Do not leave a reader of `profiles.json` anywhere.
- The `profile` stand-in object that `resolveLaunchWithSdk` returns (`profileName`, `profile`, `candidates[].profile`) is for you to replace with an install-shaped route type; rename the downstream `profile` variables in `delegations.ts` and `offline-launch.ts` as you go.
- `checkLocalProfileBeforeLaunch` in `preflight.ts` keeps its behaviour; rename it to say what it checks (install) and update its callers and tests.
- Provenance for offline and `run-command` launches was not finished (the helper the earlier Brief named does not exist; the server builds launch provenance in `apps/api/src/modules/delivery/delivery.managed-delegation-service.ts`). Leave provenance alone and list it under "Left over" in your report.
- Work in passes, and run the scoped CLI tests after each pass (`env -u PROJECTS_DAEMON_DIR PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false pnpm exec vitest run <files> --maxWorkers=1` from `cli/`). Another worker edits `apps/api` and `src/app`; leave those alone.

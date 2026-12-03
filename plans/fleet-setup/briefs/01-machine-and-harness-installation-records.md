# Machines and harness installation records

Issue: PROJ-291
Repository: /root/wt/delegation-service (branch feat/delegation-service-defaults). Edit only there. Do not commit.
Decisions: D01, D02 in `plans/fleet-setup/decisions/`. Read `plans/delegation-service/` too: its account
grouping change (Phase 3) is already in this tree.

Read `AGENTS.md`, `apps/api/README.md` and the Prisma rules it links before touching the schema.

## Objective

Machines carry their operating system facts as columns, every harness installed on a machine is a record, and
account installs point at their harness installation. The daemon and agents keep them current.

## Current code

- Schema: `model Machine` (`apps/api/prisma/schema/`, `projects_machines`) has `facts Json?`,
  `inventories Json?`, `snapshot Json?`. `model AccountInstance` has `machineId`, `harnessKey`,
  `configLocation`.
- Facts shape: `machineFactsSchema` (`sdk/src/machines.ts`, line 121): `os`, `arch`, `kernel`, `cpuModel`,
  `cpuCount`, `totalMemoryBytes`, `diskTotalBytes`, `diskFreeBytes`, `osFingerprint`, T3 fields. Collected by
  `machineFacts` (`cli/src/daemon/machine.ts`, line 160) with Node `os`.
- Inventory: `machineInventoriesSchema` (`sdk/src/machines.ts`, line 162) `tools[{ name, version }]`,
  collected by `MachineInventory` (`cli/src/daemon/machine.ts`, line 474) and sent by `MachineMonitor`
  (`cli/src/daemon/machine-monitor.ts`, lines 212 to 330) when changed or every 6 hours.
- Harness detection: `detectTargets` (`cli/src/integration/setup.ts`, line 97) finds binaries and config.
- Server: `apps/api/src/modules/delivery/delivery.machine-service.ts` and `delivery.machine-controller.ts`;
  fleet response built there.
- Agent tools: operations are registered in `mcp/src/operations/catalog.ts`; `machine` is not a resource.

## Target shape

1. **Machine columns.** Add `platform` (`linux`, `darwin`, `win32`), `osName` (for example `Ubuntu`),
   `osVersion` (for example `24.04`), `arch`, `kernel`, `cpuModel`, `cpuCount`, `totalMemoryBytes`,
   `diskTotalBytes`, `factsSource` (`daemon` | `setup` | `agent`). `osName` and `osVersion` come from
   `/etc/os-release` on Linux, `sw_vers` values via `os.version()` on macOS, and `os.version()` on Windows;
   null when unknown. The migration adds the columns, backfills them from `facts`, then drops `facts`;
   `machineFactsSchema` gains `osName` and `osVersion` and `source`.
2. **HarnessInstallation.** New model `HarnessInstallation` (`projects_harness_installations`): `id`,
   `tenantId`, `machineId`, `harnessKey`, `binaryPath`, `version`, `mcpState`, `hooksState`, `source`,
   `lastSeenAt`, `lastCheckAt`, `lastCheckResult` (`passed` | `failed` | null), `lastCheckDetail`, timestamps;
   unique on `tenantId, machineId, harnessKey, binaryPath`; cascades with the machine.
   `AccountInstance` gains nullable `harnessInstallationId`.
3. **Daemon publishing.** The inventory adds `harnesses[{ harnessKey, binaryPath, version, mcpState,
   hooksState }]` from the same detection `eight76 setup` uses. The server upserts installations on each
   inventory it receives, sets `lastSeenAt`, and marks installations missing from it as not seen (keep the
   row; reports need history). Account instances are linked by harness key and machine.
4. **Agent access.** Add read operations `machine.list`, `machine.get`, `harness_installation.list`,
   `harness_installation.get`, and write `harness_installation.upsert` (source `agent`, validated by the same
   SDK schema, owner or organization visibility rules as machines) in `mcp/src/operations/catalog.ts`, with
   the API routes they need.
5. **Fleet response.** Machines in the fleet API include their columns and installations.

## Constraints

No version fields. No compatibility readers for `facts` after the migration. Follow the repository's migration
naming and run the Prisma format and validate steps it documents. Do not apply the migration to any database.

## Verification

- Unit and integration tests for: the backfill (a machine with `facts` becomes columns), installation upsert
  and not-seen marking, account instance linking, the new operations' authorization.
- Run the scoped API tests for the delivery module, `pnpm --dir cli exec vitest run src/daemon/machine.test.ts src/daemon/machine-monitor.test.ts`,
  the SDK machine tests, MCP catalog tests, and typecheck `apps/api`, `cli`, `sdk`, `mcp`. Report the commands
  and results, and the migration name.

## Deliverables

Schema, migration, code, tests and the Execution Report.

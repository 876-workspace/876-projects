import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { bigints, readSections } from '../../db/json-sections.js'
import type { AccountWithInstancesRow } from './delivery.accounts-repository.js'
import { heldLocks, type LockRow } from './delivery.locks-repository.js'
import {
  ACTIVE_BINDING_STATUSES,
  type listLimitSnapshots,
  type listMachines,
} from './delivery.machine-repository.js'
import type { AgentRouteHealthRow } from './delivery.repository.js'

type MachineRow = Awaited<ReturnType<typeof listMachines>>[number]
type LimitRow = Awaited<ReturnType<typeof listLimitSnapshots>>[number]

/** A binding still marked running on a machine, with what its agent row shows. */
export type FleetBindingRow = Pick<
  Prisma.ExecutionRuntimeBindingGetPayload<object>,
  | 'executionId'
  | 'machineId'
  | 'provider'
  | 'authority'
  | 'harness'
  | 'model'
  | 'account'
  | 'pid'
  | 'threadRef'
  | 'runRef'
  | 'runtimeStatus'
  | 'heartbeatAt'
  | 'runtimeUpdatedAt'
> & {
  execution: Pick<
    Prisma.ExecutionGetPayload<object>,
    | 'runId'
    | 'startedAt'
    | 'createdAt'
    | 'finishedAt'
    | 'sessionTitle'
    | 'sessionActivityTitle'
  >
}

export type FleetSnapshot = {
  machines: MachineRow[]
  routes: AgentRouteHealthRow[]
  bindings: FleetBindingRow[]
  limits: LimitRow[]
  locks: LockRow[]
  accounts: AccountWithInstancesRow[]
}

/** How rows arrive from JSON: a BIGINT is a number until `bigints` restores it. */
type Raw<Row> = {
  [Name in keyof Row]: Row[Name] extends bigint
    ? number
    : Row[Name] extends bigint | null
      ? number | null
      : Row[Name]
}
type Installation = MachineRow['harnessInstallations'][number]
type Instance = AccountWithInstancesRow['instances'][number]
type BindingRecord = Raw<
  Omit<FleetBindingRow, 'execution'> & FleetBindingRow['execution']
>

/** Rows of `list` by a key, each keeping the order of the query. */
function grouped<Row>(list: readonly Row[], keyOf: (row: Row) => string) {
  const groups = new Map<string, Row[]>()
  for (const row of list) {
    const group = groups.get(keyOf(row))
    if (group) group.push(row)
    else groups.set(keyOf(row), [row])
  }
  return groups
}

/**
 * Everything the fleet view starts from, in one statement: machines with their
 * enrollments and harnesses, live routes, running bindings, the usage ledger,
 * held locks and accounts with their instances.
 */
export async function readFleet(
  tenantId: string,
  nowSeconds: number
): Promise<FleetSnapshot> {
  const now = BigInt(nowSeconds)
  const found = await readSections<{
    machines: Raw<Omit<MachineRow, 'enrollments' | 'harnessInstallations'>>
    enrollments: { machineId: string; revokedAt: number | null }
    installations: Raw<Installation>
    routes: Raw<AgentRouteHealthRow>
    bindings: BindingRecord
    limits: Raw<LimitRow>
    locks: Raw<LockRow>
    accounts: Raw<Omit<AccountWithInstancesRow, 'instances'>>
    instances: Raw<Instance>
  }>(prisma, {
    machines: Prisma.sql`
      SELECT id, tenant_id AS "tenantId", label, role,
        os_fingerprint AS "osFingerprint", facts,
        operating_system AS "operatingSystem",
        operating_system_version AS "operatingSystemVersion", architecture,
        kernel_release AS "kernelRelease", cpu_model AS "cpuModel",
        cpu_count AS "cpuCount", memory_bytes AS "memoryBytes",
        disk_total_bytes AS "diskTotalBytes",
        disk_available_bytes AS "diskAvailableBytes",
        harness_inventory_at AS "harnessInventoryAt", snapshot,
        sampled_at AS "sampledAt", last_heartbeat_at AS "lastHeartbeatAt",
        inventories, observed_processes AS "observedProcesses",
        stop_candidates AS "stopCandidates", cleanup_report AS "cleanupReport",
        heavy_stats AS "heavyStats", t3_environment_id AS "t3EnvironmentId",
        t3_version AS "t3Version", t3_linked_environments AS "t3LinkedEnvironments",
        draining, retired_at AS "retiredAt", owner_user_id AS "ownerUserId",
        visibility, created_at AS "createdAt", updated_at AS "updatedAt"
      FROM projects_machines
      WHERE tenant_id = ${tenantId} AND retired_at IS NULL
      ORDER BY label, id`,
    enrollments: Prisma.sql`
      SELECT machine_id AS "machineId", revoked_at AS "revokedAt"
      FROM projects_machine_enrollments WHERE tenant_id = ${tenantId}`,
    installations: Prisma.sql`
      SELECT tenant_id AS "tenantId", machine_id AS "machineId", id,
        harness_key AS "harnessKey", binary_name AS "binary",
        binary_path AS "binaryPath", version, mcp_state AS "mcpState",
        hooks_state AS "hooksState", check_result AS "checkResult", source,
        last_seen_at AS "lastSeenAt", removed_at AS "removedAt"
      FROM projects_harness_installations
      WHERE tenant_id = ${tenantId} AND removed_at IS NULL
      ORDER BY harness_key, binary_name, id`,
    // The view shows suspensions alone, so restored routes are left out.
    routes: Prisma.sql`
      SELECT id, tenant_id AS "tenantId", scope_key AS "scopeKey",
        harness_key AS "harnessKey", account_ref AS "accountRef", model, bucket,
        status, reason, reset_at AS "resetAt", detail, observed_at AS "observedAt",
        observed_by_execution_id AS "observedByExecutionId",
        created_at AS "createdAt", updated_at AS "updatedAt"
      FROM projects_agent_route_health
      WHERE tenant_id = ${tenantId} AND status = 'suspended'
        AND (reset_at IS NULL OR reset_at > ${now})
      ORDER BY observed_at DESC, updated_at DESC, scope_key`,
    bindings: Prisma.sql`
      SELECT b.execution_id AS "executionId", b.machine_id AS "machineId",
        b.provider, b.authority, b.harness, b.model, b.account, b.pid,
        b.thread_ref AS "threadRef", b.run_ref AS "runRef",
        b.runtime_status AS "runtimeStatus", b.heartbeat_at AS "heartbeatAt",
        b.runtime_updated_at AS "runtimeUpdatedAt", e.run_id AS "runId",
        e.started_at AS "startedAt", e.created_at AS "createdAt",
        e.finished_at AS "finishedAt", e.session_title AS "sessionTitle",
        e.session_activity_title AS "sessionActivityTitle"
      FROM projects_execution_runtime_bindings b
      JOIN projects_executions e
        ON e.tenant_id = b.tenant_id AND e.id = b.execution_id
      WHERE b.tenant_id = ${tenantId} AND b.machine_id IS NOT NULL
        AND b.runtime_status = ANY(${[...ACTIVE_BINDING_STATUSES]}::text[])
      ORDER BY e.created_at, e.id`,
    limits: Prisma.sql`
      SELECT id, tenant_id AS "tenantId",
        observed_on_machine_id AS "observedOnMachineId",
        harness_key AS "harnessKey", account_ref AS "accountRef", bucket,
        window_kind AS "windowKind", window_minutes AS "windowMinutes", scope,
        scope_model AS "scopeModel", raw_id AS "rawId", unit, used, "limit",
        state, cleared, provenance, used_percent AS "usedPercent", confidence,
        resets_at AS "resetsAt", observed_at AS "observedAt",
        received_at AS "receivedAt", unreadable_reason AS "unreadableReason",
        unreadable_at AS "unreadableAt"
      FROM projects_agent_limit_snapshots WHERE tenant_id = ${tenantId}
      ORDER BY harness_key, account_ref, bucket, window_kind`,
    locks: heldLocks(tenantId),
    accounts: Prisma.sql`
      SELECT id, tenant_id AS "tenantId", account_ref AS "accountRef",
        owner_user_id AS "ownerUserId", visibility, provider_key AS "providerKey",
        label, display_name AS "displayName", kind, plan_id AS "planId",
        plan_label AS "planLabel", trains_on_inputs AS "trainsOnInputs",
        zero_retention AS "zeroRetention", status, renews_at AS "renewsAt",
        renew, notes, keep_alive AS "keepAlive", created_at AS "createdAt",
        updated_at AS "updatedAt"
      FROM projects_accounts WHERE tenant_id = ${tenantId}
      ORDER BY created_at, id`,
    instances: Prisma.sql`
      SELECT i.id, i.tenant_id AS "tenantId", i.account_id AS "accountId",
        i.machine_id AS "machineId", i.harness_key AS "harnessKey",
        i.config_location AS "configLocation", i.t3_instance_id AS "t3InstanceId",
        i.harness_installation_id AS "harnessInstallationId",
        i.last_seen_at AS "lastSeenAt", i.created_at AS "createdAt",
        i.updated_at AS "updatedAt"
      FROM projects_account_instances i
      JOIN projects_machines m
        ON m.tenant_id = i.tenant_id AND m.id = i.machine_id
      WHERE i.tenant_id = ${tenantId} AND m.retired_at IS NULL
      ORDER BY i.created_at, i.id`,
  })
  const enrollments = grouped(found.enrollments, (row) => row.machineId)
  const installations = grouped(found.installations, (row) => row.machineId)
  const instances = grouped(found.instances, (row) => row.accountId)
  return {
    machines: found.machines.map((row) => ({
      ...bigints(row, [
        'memoryBytes',
        'diskTotalBytes',
        'diskAvailableBytes',
        'harnessInventoryAt',
        'sampledAt',
        'lastHeartbeatAt',
        'retiredAt',
        'createdAt',
        'updatedAt',
      ]),
      enrollments: (enrollments.get(row.id) ?? []).map(({ revokedAt }) =>
        bigints({ revokedAt }, ['revokedAt'])
      ),
      harnessInstallations: (installations.get(row.id) ?? []).map((entry) =>
        bigints(entry, ['lastSeenAt', 'removedAt'])
      ),
    })),
    routes: found.routes.map((row) =>
      bigints(row, ['resetAt', 'observedAt', 'createdAt', 'updatedAt'])
    ),
    bindings: found.bindings.map((record) => {
      const {
        runId,
        startedAt,
        createdAt,
        finishedAt,
        sessionTitle,
        sessionActivityTitle,
        ...binding
      } = record
      return {
        ...bigints(binding, ['heartbeatAt', 'runtimeUpdatedAt']),
        execution: {
          runId,
          sessionTitle,
          sessionActivityTitle,
          ...bigints({ startedAt, createdAt, finishedAt }, [
            'startedAt',
            'createdAt',
            'finishedAt',
          ]),
        },
      }
    }),
    limits: found.limits.map((row) =>
      bigints(row, ['resetsAt', 'observedAt', 'receivedAt', 'unreadableAt'])
    ),
    locks: found.locks.map((row) =>
      bigints(row, ['fencingToken', 'expiresAt'])
    ),
    accounts: found.accounts.map((row) => ({
      ...bigints(row, ['renewsAt', 'createdAt', 'updatedAt']),
      instances: (instances.get(row.id) ?? []).map((entry) =>
        bigints(entry, ['lastSeenAt', 'createdAt', 'updatedAt'])
      ),
    })),
  }
}

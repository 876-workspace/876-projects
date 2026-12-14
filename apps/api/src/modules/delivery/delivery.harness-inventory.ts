import { createHash } from 'node:crypto'
import type { MachineHeartbeat, MachineFacts } from '@876/projects/contracts'
import type { Prisma } from '../../db/generated/prisma/client.js'

const bytes = (value: number | null) =>
  value !== null && Number.isSafeInteger(value) && value >= 0
    ? BigInt(value)
    : null

export function machineSystemColumns(facts: MachineFacts) {
  return {
    operatingSystem: facts.os,
    ...(facts.osVersion === undefined
      ? {}
      : { operatingSystemVersion: facts.osVersion }),
    architecture: facts.arch,
    kernelRelease: facts.kernel,
    cpuModel: facts.cpuModel,
    cpuCount: facts.cpuCount <= 2147483647 ? facts.cpuCount : null,
    memoryBytes: bytes(facts.totalMemoryBytes),
  }
}

export function diskColumns(input: {
  diskTotalBytes: number | null
  diskFreeBytes: number | null
}) {
  return {
    diskTotalBytes: bytes(input.diskTotalBytes),
    diskAvailableBytes: bytes(input.diskFreeBytes),
  }
}

/** An absent inventory changes nothing; an explicit empty, newer scan retires rows. */
export function machineInventoryRevision(
  facts: MachineFacts | undefined,
  lastInventoryAt: bigint | null | undefined,
  now: bigint
) {
  if (
    facts?.installedTools === undefined ||
    (facts.installedToolsSampledAt === undefined && lastInventoryAt != null)
  )
    return null
  const at =
    facts.installedToolsSampledAt === undefined
      ? now
      : BigInt(facts.installedToolsSampledAt)
  if ((lastInventoryAt != null && at <= lastInventoryAt) || at > now + 300n)
    return null
  return at
}

export function inventoryRows(facts: NonNullable<MachineHeartbeat['facts']>) {
  const byId = new Map<
    string,
    {
      id: string
      harness_key: string
      binary_name: string
      binary_path: string
      version: string | null
      mcp_state: string | null
      hooks_state: string | null
      check_result: 'version-detected' | 'version-unavailable'
    }
  >()
  for (const tool of facts.installedTools ?? []) {
    const id = createHash('sha256')
      .update(JSON.stringify([tool.harnessKey, tool.path]))
      .digest('hex')
    byId.set(id, {
      id,
      harness_key: tool.harnessKey,
      binary_name: tool.binary,
      binary_path: tool.path,
      version: tool.version,
      mcp_state: tool.mcpState ?? null,
      hooks_state: tool.hooksState ?? null,
      check_result:
        tool.checkResult ??
        (tool.version ? 'version-detected' : 'version-unavailable'),
    })
  }
  return [...byId.values()]
}

/** Caller holds the enrolled machine's transaction lock. Retain retired rows for reporting. */
export async function reconcileHarnessInventory(
  tx: Pick<Prisma.TransactionClient, '$executeRaw'>,
  tenantId: string,
  machineId: string,
  facts: MachineFacts,
  observedAt: bigint
) {
  const rows = JSON.stringify(inventoryRows(facts))
  await tx.$executeRaw`
    INSERT INTO projects_harness_installations (
      tenant_id, machine_id, id, harness_key, binary_name, binary_path,
      version, mcp_state, hooks_state, check_result, source, last_seen_at
    )
    SELECT ${tenantId}, ${machineId}, id, harness_key, binary_name, binary_path,
      version, mcp_state, hooks_state, check_result, 'daemon', ${observedAt}
    FROM jsonb_to_recordset(${rows}::jsonb) AS scan(
      id text, harness_key text, binary_name text, binary_path text, version text,
      mcp_state text, hooks_state text, check_result text
    )
    ON CONFLICT (tenant_id, machine_id, id) DO UPDATE SET
      binary_name = EXCLUDED.binary_name, version = EXCLUDED.version, mcp_state = EXCLUDED.mcp_state,
      hooks_state = EXCLUDED.hooks_state, check_result = EXCLUDED.check_result,
      source = EXCLUDED.source, last_seen_at = EXCLUDED.last_seen_at, removed_at = NULL
  `
  await tx.$executeRaw`
    UPDATE projects_harness_installations AS current
    SET removed_at = ${observedAt}
    WHERE tenant_id = ${tenantId} AND machine_id = ${machineId} AND removed_at IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM jsonb_to_recordset(${rows}::jsonb) AS scan(id text) WHERE scan.id = current.id
      )
  `
  await tx.$executeRaw`
    WITH candidates AS (
      SELECT harness_key, min(id) AS id FROM projects_harness_installations
      WHERE tenant_id = ${tenantId} AND machine_id = ${machineId} AND removed_at IS NULL
      GROUP BY harness_key HAVING count(*) = 1
    ), matches AS (
      SELECT instance.id, candidates.id AS harness_id FROM projects_account_instances AS instance
      LEFT JOIN candidates USING (harness_key)
      WHERE tenant_id = ${tenantId} AND machine_id = ${machineId}
    )
    UPDATE projects_account_instances AS instance
    SET harness_installation_id = matches.harness_id
    FROM matches
    WHERE instance.tenant_id = ${tenantId} AND instance.machine_id = ${machineId}
      AND instance.id = matches.id AND instance.harness_installation_id IS DISTINCT FROM matches.harness_id
  `
}

import { prisma } from '../../db/index.js'

/** Item kinds the runtime rollup counts as tool calls. */
const TOOL_ITEM_KINDS = ['tool_call', 'command', 'mcp_call', 'edit']

const organizationIds = new Map<string, string>()

export async function organizationIdForTenant(
  tenantId: string
): Promise<string | null> {
  const known = organizationIds.get(tenantId)
  if (known) return known
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { organizationId: true },
  })
  if (!tenant) return null
  organizationIds.set(tenantId, tenant.organizationId)
  return tenant.organizationId
}

/** Metadata columns only: no titles, report text, briefs or activity text. */
export function findExecutions(tenantId: string, ids: readonly string[]) {
  return prisma.execution.findMany({
    where: { tenantId, id: { in: [...ids] } },
    select: {
      id: true,
      runId: true,
      assignedIssueId: true,
      role: true,
      status: true,
      harnessKey: true,
      modelProviderKey: true,
      canonicalModelKey: true,
      modelKey: true,
      rawModelIdentifier: true,
      delegationDepth: true,
      startedAt: true,
      finishedAt: true,
      exitCode: true,
      terminationReason: true,
    },
  })
}

export type TelemetryExecution = Awaited<
  ReturnType<typeof findExecutions>
>[number]

export function findExecutionUsage(tenantId: string, ids: readonly string[]) {
  return prisma.executionUsage.findMany({
    where: { tenantId, executionId: { in: [...ids] } },
    select: {
      executionId: true,
      inputTokens: true,
      outputTokens: true,
      cachedInputTokens: true,
      requestCount: true,
      durationMs: true,
      reportedCost: true,
      reportedCurrency: true,
      calculatedCost: true,
      calculatedCurrency: true,
    },
  })
}

export async function countToolCalls(
  tenantId: string,
  ids: readonly string[]
): Promise<Map<string, number>> {
  const rows = await prisma.executionItem.groupBy({
    by: ['executionId'],
    where: {
      tenantId,
      executionId: { in: [...ids] },
      kind: { in: TOOL_ITEM_KINDS },
    },
    _count: { _all: true },
  })
  return new Map(
    rows.flatMap((row) =>
      row.executionId ? [[row.executionId, row._count._all] as const] : []
    )
  )
}

export function findModelCalls(tenantId: string, itemIds: readonly string[]) {
  return prisma.modelCall.findMany({
    where: { tenantId, itemId: { in: [...itemIds] } },
    select: {
      itemId: true,
      model: true,
      tokensIn: true,
      tokensOut: true,
      tokensCached: true,
      latencyMs: true,
      costUsd: true,
      statusCode: true,
      item: { select: { status: true, startedAt: true } },
    },
  })
}

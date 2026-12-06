/**
 * Backfill first-class ExecutionReport rows for executions that still
 * carry only the legacy projection fields (reportMarkdown/reportSummary/
 * reportResult).
 *
 * Idempotent: a migrated execution is identified by the deterministic
 * sourceRef `legacy-execution-report:<executionId>`. Re-runs skip
 * executions that already have any first-class report (matching the
 * preserveLegacyExecutionReport service semantics) and skip sourceRef
 * collisions without overwriting.
 *
 * Attribution snapshots: modelProviderKey/gatewayProviderKey are filled only
 * when the current catalog deterministically knows them (modelKey/routeKey
 * match a catalog entry and the snapshot column is still null). Unknown
 * historical attribution stays null — never guessed.
 *
 * Usage: `pnpm exec tsx -C react-server -C projects-source src/scripts/backfill-execution-reports.ts [--apply]`
 * Default is a dry run that prints the audit summary and writes nothing.
 */
import { disconnectDb, prisma } from '../db/index.js'
import { loadCatalogLookupIndex } from '../modules/ai-catalog/index.js'
import {
  buildLegacyBackfillReport,
  preserveLegacyExecutionReport,
} from '../modules/delivery/delivery.report-service.js'

import { withReportWrite } from '../modules/delivery/delivery.report-repository.js'

function arg(name: string): boolean {
  return process.argv.includes(name)
}

type Audit = {
  executionsScanned: number
  executionsWithLegacyReport: number
  reportsMigrated: number
  reportsSkippedExisting: number
  executionsWithoutReports: number
  unknownModelKeys: Set<string>
  unknownHarnessKeys: Set<string>
  unknownRouteKeys: Set<string>
  providerSnapshotsApplied: number
  gatewaySnapshotsApplied: number
}

async function main(): Promise<void> {
  const apply = arg('--apply')
  console.log(
    `Backfill execution reports apply=${apply} (pass --apply to write)`
  )

  const audit: Audit = {
    executionsScanned: 0,
    executionsWithLegacyReport: 0,
    reportsMigrated: 0,
    reportsSkippedExisting: 0,
    executionsWithoutReports: 0,
    unknownModelKeys: new Set(),
    unknownHarnessKeys: new Set(),
    unknownRouteKeys: new Set(),
    providerSnapshotsApplied: 0,
    gatewaySnapshotsApplied: 0,
  }

  const catalog = await loadCatalogLookupIndex()

  let cursor: string | undefined
  while (true) {
    const executions = await prisma.execution.findMany({
      take: 250,
      orderBy: { id: 'asc' },
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: {
        _count: { select: { reports: true } },
        id: true,
        tenantId: true,
        role: true,
        modelKey: true,
        modelProviderKey: true,
        harnessKey: true,
        routeKey: true,
        gatewayProviderKey: true,
        reportMarkdown: true,
        reportSummary: true,
        reportResult: true,
        finishedAt: true,
        updatedAt: true,
      },
    })
    if (!executions.length) break
    audit.executionsScanned += executions.length
    cursor = executions[executions.length - 1]!.id
    for (const execution of executions) {
      if (execution.modelKey && !catalog.models.has(execution.modelKey))
        audit.unknownModelKeys.add(execution.modelKey)
      if (execution.harnessKey && !catalog.harnesses.has(execution.harnessKey))
        audit.unknownHarnessKeys.add(execution.harnessKey)
      if (execution.routeKey && !catalog.routes.has(execution.routeKey))
        audit.unknownRouteKeys.add(execution.routeKey)
      const providerPatch: {
        modelProviderKey?: string
        gatewayProviderKey?: string
      } = {}
      if (execution.modelKey && execution.modelProviderKey === null) {
        const model = catalog.models.get(execution.modelKey)
        if (model) providerPatch.modelProviderKey = model.providerKey
      }
      if (execution.routeKey && execution.gatewayProviderKey === null) {
        const route = catalog.routes.get(execution.routeKey)
        if (route?.gatewayProviderKey)
          providerPatch.gatewayProviderKey = route.gatewayProviderKey
      }
      if (apply) {
        for (const field of [
          'modelProviderKey',
          'gatewayProviderKey',
        ] as const) {
          const value = providerPatch[field]
          if (!value) continue
          const updated = await prisma.execution.updateMany({
            where: {
              tenantId: execution.tenantId,
              id: execution.id,
              [field]: null,
            },
            data: { [field]: value },
          })
          if (field === 'modelProviderKey')
            audit.providerSnapshotsApplied += updated.count
          else audit.gatewaySnapshotsApplied += updated.count
        }
      }
      if (execution.reportMarkdown === null) {
        if (execution._count.reports === 0) audit.executionsWithoutReports += 1
        continue
      }
      audit.executionsWithLegacyReport += 1
      if (execution._count.reports > 0) {
        audit.reportsSkippedExisting += 1
        continue
      }
      if (!apply) {
        if (buildLegacyBackfillReport(execution)) audit.reportsMigrated += 1
        continue
      }
      // Recheck under the domain's shared run/execution locks. Concurrent report
      // submissions cannot race sequence allocation or overwrite imported history.
      const migrated = await withReportWrite(
        execution.tenantId,
        execution.id,
        preserveLegacyExecutionReport
      )
      if (migrated) audit.reportsMigrated += 1
      else audit.reportsSkippedExisting += 1
    }
  }

  console.log(`Executions scanned: ${audit.executionsScanned}`)
  console.log(
    `Executions with legacy reports: ${audit.executionsWithLegacyReport}`
  )
  console.log(
    `${apply ? 'Reports migrated' : 'Reports that would migrate'}: ${audit.reportsMigrated}`
  )
  console.log(`Skipped (already have reports): ${audit.reportsSkippedExisting}`)
  console.log(`Executions without reports: ${audit.executionsWithoutReports}`)
  console.log(
    `Unknown model keys (${audit.unknownModelKeys.size}): ${[...audit.unknownModelKeys].slice(0, 20).join(', ') || 'none'}`
  )
  console.log(
    `Unknown route keys (${audit.unknownRouteKeys.size}): ${[...audit.unknownRouteKeys].slice(0, 20).join(', ') || 'none'}`
  )
  console.log(
    `Unknown harness keys (${audit.unknownHarnessKeys.size}): ${[...audit.unknownHarnessKeys].slice(0, 20).join(', ') || 'none'}`
  )
  console.log(`Provider snapshots applied: ${audit.providerSnapshotsApplied}`)
  console.log(`Gateway snapshots applied: ${audit.gatewaySnapshotsApplied}`)

  await disconnectDb()
}

main().catch(async (error) => {
  console.error(error)
  await disconnectDb()
  process.exit(1)
})

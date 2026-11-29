import { getError } from '../../http/errors.js'
import { fromDbUnixSeconds } from '../../platform/timestamps.js'
import type { ServiceResult } from '../delivery/delivery.service.js'
import * as tenants from '../tenants/index.js'
import * as repository from './reports.repository.js'
import { toReportPeriod, type DeliveryReportQuery } from './reports.schemas.js'
import type {
  DeliveryDeploymentRow,
  DeliveryMetricFigure,
  DeliveryRegressionBugRow,
  DeliveryReport,
  DeliveryWeeklyPoint,
} from './reports.serializers.js'

const DAY_SECONDS = 86_400
const WEEK_SECONDS = 7 * DAY_SECONDS
const REGRESSION_WINDOW_SECONDS = 14 * DAY_SECONDS
const MIN_SAMPLE_SIZE = 3
const INSUFFICIENT_DATA_REASON = 'Not enough deployments yet'

function deploymentTime(row: DeliveryDeploymentRow): number {
  return fromDbUnixSeconds(row.finishedAt ?? row.startedAt)
}

function makeFigure(
  sampleSize: number,
  compute: () => number
): DeliveryMetricFigure {
  if (sampleSize < MIN_SAMPLE_SIZE) {
    return { value: null, sampleSize, reason: INSUFFICIENT_DATA_REASON }
  }
  return { value: compute(), sampleSize, reason: null }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1) return Math.round(sorted[mid]!)
  return Math.round((sorted[mid - 1]! + sorted[mid]!) / 2)
}

function buildWeeklySeries(
  from: number,
  to: number,
  deploymentsInPeriod: DeliveryDeploymentRow[],
  failedIds: Set<string>
): DeliveryWeeklyPoint[] {
  const bucketCount = Math.max(1, Math.ceil((to - from) / WEEK_SECONDS))
  const buckets: DeliveryWeeklyPoint[] = Array.from(
    { length: bucketCount },
    (_, index) => ({
      weekStart: from + index * WEEK_SECONDS,
      deployments: 0,
      failures: 0,
    })
  )
  for (const row of deploymentsInPeriod) {
    if (row.status === 'started') continue
    const at = deploymentTime(row)
    const index = Math.min(
      bucketCount - 1,
      Math.max(0, Math.floor((at - from) / WEEK_SECONDS))
    )
    const bucket = buckets[index]!
    if (row.status === 'succeeded') bucket.deployments += 1
    if (failedIds.has(row.id)) bucket.failures += 1
  }
  return buckets
}

function hasRegressionInWindow(
  deployment: DeliveryDeploymentRow,
  bugsByRelease: Map<string, DeliveryRegressionBugRow[]>
): boolean {
  const bugs = bugsByRelease.get(deployment.releaseId)
  if (!bugs || bugs.length === 0) return false
  const startAt = fromDbUnixSeconds(deployment.startedAt)
  const endAt = deploymentTime(deployment) + REGRESSION_WINDOW_SECONDS
  return bugs.some((bug) => {
    const createdAt = fromDbUnixSeconds(bug.createdAt)
    return createdAt >= startAt && createdAt <= endAt
  })
}

export function computeDeliveryMetrics(
  from: number,
  to: number,
  allDeployments: DeliveryDeploymentRow[],
  changeEntries: Array<{
    releaseId: string
    createdAt: bigint | number
    mergedAt: bigint | number | null
  }>,
  regressionBugs: DeliveryRegressionBugRow[]
): Omit<DeliveryReport, 'object' | 'period'> {
  const ordered = [...allDeployments].sort((a, b) => {
    const diff = deploymentTime(a) - deploymentTime(b)
    return diff !== 0 ? diff : a.id.localeCompare(b.id)
  })

  // First succeeded production deployment per release across history.
  const firstSucceededByRelease = new Map<string, number>()
  for (const row of ordered) {
    if (row.status !== 'succeeded') continue
    if (!firstSucceededByRelease.has(row.releaseId)) {
      firstSucceededByRelease.set(row.releaseId, deploymentTime(row))
    }
  }

  const inPeriod = ordered.filter((row) => {
    const at = deploymentTime(row)
    return at >= from && at < to
  })

  const succeededInPeriod = inPeriod.filter((row) => row.status === 'succeeded')
  const terminalInPeriod = inPeriod.filter((row) => row.status !== 'started')

  const weeks = (to - from) / WEEK_SECONDS
  const deploymentFrequency = makeFigure(succeededInPeriod.length, () =>
    Math.round((succeededInPeriod.length / weeks) * 100) / 100
  )

  const bugsByRelease = new Map<string, DeliveryRegressionBugRow[]>()
  for (const bug of regressionBugs) {
    const list = bugsByRelease.get(bug.introducedInReleaseId)
    if (list) list.push(bug)
    else bugsByRelease.set(bug.introducedInReleaseId, [bug])
  }

  const failedDeploymentIds = new Set<string>()
  for (const row of terminalInPeriod) {
    if (
      row.status === 'failed' ||
      row.status === 'rolled-back' ||
      hasRegressionInWindow(row, bugsByRelease)
    ) {
      failedDeploymentIds.add(row.id)
    }
  }

  const changeFailureRate = makeFigure(terminalInPeriod.length, () => {
    const rate = failedDeploymentIds.size / terminalInPeriod.length
    return Math.round(rate * 10_000) / 10_000
  })

  const leadTimes: number[] = []
  for (const entry of changeEntries) {
    const firstDeployAt = firstSucceededByRelease.get(entry.releaseId)
    if (firstDeployAt === undefined || firstDeployAt < from || firstDeployAt >= to) {
      continue
    }
    const originAt = fromDbUnixSeconds(entry.mergedAt ?? entry.createdAt)
    leadTimes.push(Math.max(0, firstDeployAt - originAt))
  }
  const leadTimeSeconds = makeFigure(leadTimes.length, () => median(leadTimes))

  const restoreDurations: number[] = []
  for (let i = 0; i < ordered.length; i += 1) {
    const row = ordered[i]!
    const at = deploymentTime(row)
    if (at < from || at >= to) continue
    if (row.status !== 'failed' && row.status !== 'rolled-back') continue
    const nextSucceeded = ordered.find(
      (candidate, j) =>
        j > i &&
        candidate.releaseUnitId === row.releaseUnitId &&
        candidate.status === 'succeeded' &&
        deploymentTime(candidate) >= at
    )
    if (nextSucceeded) {
      restoreDurations.push(deploymentTime(nextSucceeded) - at)
    }
  }
  const timeToRestoreSeconds = makeFigure(restoreDurations.length, () =>
    median(restoreDurations)
  )

  return {
    deploymentFrequency,
    leadTimeSeconds,
    changeFailureRate,
    timeToRestoreSeconds,
    weeklySeries: buildWeeklySeries(
      from,
      to,
      terminalInPeriod,
      failedDeploymentIds
    ),
  }
}

export async function getDeliveryReport(
  organizationId: string,
  query: DeliveryReportQuery,
  access?: repository.ReportReadAccess
): Promise<ServiceResult<DeliveryReport>> {
  const period = toReportPeriod(query)
  if (!period) return { data: null, error: getError('projects/invalid-period') }

  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return { data: null, error: getError('projects/tenant-not-found') }

  let projectId: string | undefined
  if (query.projectId) {
    const project = await repository.retrieveReportProject(
      tenant.id,
      query.projectId,
      access
    )
    if (!project)
      return { data: null, error: getError('projects/project-not-found') }
    projectId = project.id
  }

  const directProjectIds =
    access && !Array.isArray(access) ? access.readableProjectIds : undefined
  const readableProjectIds = !projectId
    ? directProjectIds !== undefined
      ? directProjectIds
      : access !== undefined
        ? (await repository.listReportProjects(tenant.id, access)).map(
            (project) => project.id
          )
        : undefined
    : undefined

  let releaseUnitId: string | undefined
  if (query.unit) {
    const unit = await repository.retrieveReportReleaseUnit(
      tenant.id,
      query.unit,
      projectId
    )
    if (
      !unit ||
      (readableProjectIds !== undefined &&
        !readableProjectIds.includes(unit.projectId))
    )
      return {
        data: null,
        error: getError('projects/release-unit-not-found', {
          params: { unit: query.unit },
        }),
      }
    releaseUnitId = unit.id
  }

  const deployments = await repository.listDeliveryDeployments(tenant.id, {
    projectId,
    releaseUnitId,
    readableProjectIds,
  })

  const releaseIds = Array.from(new Set(deployments.map((d) => d.releaseId)))
  const [changeEntries, regressionBugs] = await Promise.all([
    repository.listDeliveryChangeEntriesWithMergeTimes(tenant.id, releaseIds),
    repository.listDeliveryRegressionBugs(tenant.id, releaseIds),
  ])

  const metrics = computeDeliveryMetrics(
    period.from,
    period.to,
    deployments,
    changeEntries,
    regressionBugs
  )

  return {
    data: {
      object: 'projects.delivery-report',
      period,
      ...metrics,
    },
    error: null,
  }
}

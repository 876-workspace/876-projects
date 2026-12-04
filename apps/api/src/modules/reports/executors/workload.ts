import { listIssueRecords } from '../../statistics/datasets/issues.js'
import * as repository from '../reports.repository.js'
import {
  capacityEffectiveAt,
  capacityMinutesForPeriod,
  utilisationPercentFor,
} from '../reports.serializers.js'
import {
  done,
  repositoryAccess,
  windowOfReport,
  type ReportExecutor,
} from './types.js'

export const workloadExecutor: ReportExecutor = async (context) => {
  const period = windowOfReport(context)
  const { scope } = context
  const [open, entries, capacities] = await Promise.all([
    listIssueRecords(context, 'open'),
    repository.listReportTimeEntries(
      context.tenantId,
      {
        ...period,
        ...(scope.type === 'project' ? { projectId: scope.id } : {}),
        ...(scope.type === 'user' ? { userId: scope.id } : {}),
      },
      repositoryAccess(context)
    ),
    repository.listCapacities(context.tenantId, {}),
  ])
  const userIds = new Set([
    ...open.flatMap((issue) => issue.assigneeUserId ?? []),
    ...entries.map((entry) => entry.userId),
  ])

  const rows = [...userIds].sort().map((userId) => {
    const assigned = open.filter((issue) => issue.assigneeUserId === userId)
    const logged = entries
      .filter((entry) => entry.userId === userId)
      .reduce((sum, entry) => sum + (entry.durationMinutes ?? 0), 0)
    const capacity = capacityEffectiveAt(capacities, userId, period.from)
    const capacityMinutes =
      capacity === null
        ? null
        : capacityMinutesForPeriod(capacity.minutesPerWeek, period)
    return {
      user: userId,
      'user-label': userId,
      'assigned-open-issues': assigned.length,
      'estimate-points': assigned.reduce(
        (sum, issue) => sum + (issue.estimate ?? 0),
        0
      ),
      // Estimates are points, not durations, so there are no planned minutes.
      'planned-minutes': null,
      'logged-minutes': logged,
      'capacity-minutes': capacityMinutes,
      'utilisation-percent': utilisationPercentFor(logged, capacityMinutes),
    }
  })
  return done({
    rows,
    warnings: [
      {
        code: 'reports/unavailable',
        column: 'planned-minutes',
        message:
          'Planned minutes are unavailable: Issue estimates are points, not durations.',
      },
    ],
  })
}

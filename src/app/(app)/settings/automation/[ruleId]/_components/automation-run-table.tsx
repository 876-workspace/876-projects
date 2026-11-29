import { formatDay } from '@/features/finance/format-money'
import { RUN_STATUS_LABELS } from '@/features/automation/labels'
import type { AutomationRun } from '@/features/automation/types'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { StatusChip } from '@/design-system/data/status-dot'

function formatTime(timestamp: number): string {
  const date = new Date(timestamp * 1000)
  const hours = String(date.getUTCHours()).padStart(2, '0')
  const minutes = String(date.getUTCMinutes()).padStart(2, '0')
  return `${formatDay(timestamp)} ${hours}:${minutes} UTC`
}

function statusTone(status: AutomationRun['status']) {
  if (status === 'failed') return 'negative' as const
  if (status === 'succeeded') return 'positive' as const
  return 'warning' as const
}

/** Projects-owned automation run history table. */
export function ProjectsAutomationRunTable({
  runs,
}: {
  runs: readonly AutomationRun[]
}) {
  const allSucceeded =
    runs.length >= 2 && runs.every((run) => run.status === 'succeeded')
  const columns = [
    { key: 'rule', header: 'Rule' },
    ...(!allSucceeded ? [{ key: 'status', header: 'Status' }] : []),
    { key: 'error', header: 'Error' },
    { key: 'attempt', header: 'Attempt' },
    { key: 'started', header: 'Started' },
    { key: 'finished', header: 'Finished' },
  ]
  return (
    <div>
      {allSucceeded ? (
        <p className="text-fg-muted text-caption border-divider border-b px-4 py-2">
          All succeeded
        </p>
      ) : null}
      <ProjectsTable caption="Automation runs" columns={columns}>
        {runs.length === 0 ? (
          <ProjectsTableEmpty
            colSpan={columns.length}
            title="No automation runs yet"
          />
        ) : (
          runs.map((run) => (
            <tr key={run.id}>
              <td className="text-fg text-caption font-mono">{run.ruleId}</td>
              {!allSucceeded ? (
                <td>
                  {run.status === 'succeeded' ? (
                    <span className="text-fg-muted text-small">
                      {RUN_STATUS_LABELS[run.status]}
                    </span>
                  ) : (
                    <StatusChip tone={statusTone(run.status)}>
                      {RUN_STATUS_LABELS[run.status]}
                    </StatusChip>
                  )}
                </td>
              ) : null}
              <td>
                {run.errorCode === null ? (
                  <span className="text-fg-muted">—</span>
                ) : (
                  <span className="text-fg-muted text-caption font-mono">
                    {run.errorCode}
                  </span>
                )}
              </td>
              <td className="text-fg text-small text-right tabular-nums">
                {run.attempt}
              </td>
              <td className="text-fg-muted text-caption whitespace-nowrap">
                {formatTime(run.startedAt)}
              </td>
              <td className="text-fg-muted text-caption whitespace-nowrap">
                {run.finishedAt === null ? (
                  <span>—</span>
                ) : (
                  formatTime(run.finishedAt)
                )}
              </td>
            </tr>
          ))
        )}
      </ProjectsTable>
    </div>
  )
}

import { formatDay } from '@876/projects-ui/finance/format-money'
import { RUN_STATUS_LABELS } from '@876/projects-ui/automation/labels'
import type { AutomationRun } from '@876/projects-ui/automation/types'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { StatusDot } from '@/design-system/data/status-dot'

function formatTime(timestamp: number): string {
  const date = new Date(timestamp * 1000)
  const hours = String(date.getUTCHours()).padStart(2, '0')
  const minutes = String(date.getUTCMinutes()).padStart(2, '0')
  return `${formatDay(timestamp)} ${hours}:${minutes} UTC`
}

function statusTone(status: AutomationRun['status']) {
  if (status === 'succeeded') return 'positive' as const
  if (status === 'failed') return 'negative' as const
  return 'neutral' as const
}

/** Projects-owned automation run history table. */
export function ProjectsAutomationRunTable({
  runs,
}: {
  runs: readonly AutomationRun[]
}) {
  return (
    <ProjectsTable
      caption="Automation runs"
      columns={[
        { key: 'rule', header: 'Rule' },
        { key: 'status', header: 'Status' },
        { key: 'error', header: 'Error' },
        { key: 'attempt', header: 'Attempt' },
        { key: 'started', header: 'Started' },
        { key: 'finished', header: 'Finished' },
      ]}
    >
      {runs.length === 0 ? (
        <ProjectsTableEmpty colSpan={6} title="No automation runs yet" />
      ) : (
        runs.map((run) => (
          <tr key={run.id}>
            <td className="text-fg font-mono text-[11.5px]">{run.ruleId}</td>
            <td>
              <StatusDot tone={statusTone(run.status)}>
                {RUN_STATUS_LABELS[run.status]}
              </StatusDot>
            </td>
            <td>
              {run.errorCode === null ? (
                <span className="text-fg-muted">—</span>
              ) : (
                <span className="text-fg-muted font-mono text-[11.5px]">
                  {run.errorCode}
                </span>
              )}
            </td>
            <td className="text-fg text-right text-[12.5px] tabular-nums">
              {run.attempt}
            </td>
            <td className="text-fg-muted text-[11.5px] whitespace-nowrap">
              {formatTime(run.startedAt)}
            </td>
            <td className="text-fg-muted text-[11.5px] whitespace-nowrap">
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
  )
}

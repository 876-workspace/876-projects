import type { CountRow, WorkReport } from '@876/projects-ui/reports/types'

import { ProjectsCard } from '@/design-system/primitives/projects-card'

export type WorkReportPanelProps = {
  report: WorkReport
}

function barWidth(count: number, largest: number): number {
  if (largest <= 0) return 0
  return Math.round((count / largest) * 100)
}

function CountBreakdown({
  title,
  rows,
}: {
  title: string
  rows: readonly CountRow[]
}) {
  const largest = rows.reduce((top, row) => Math.max(top, row.count), 0)

  return (
    <ProjectsCard>
      <h3 className="text-fg mb-3 text-[13px] font-medium">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-fg-muted text-[12.5px]">No items</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((row) => (
            <li key={row.key} className="flex flex-col gap-1.5">
              <div className="text-fg flex items-baseline justify-between gap-3 text-[12.5px]">
                <span className="font-medium">{row.label}</span>
                <span className="tabular-nums">{row.count}</span>
              </div>
              <div
                className="bg-surface-2 h-1.5 w-full overflow-hidden rounded-full"
                role="img"
                aria-label={`${row.label}: ${row.count}`}
              >
                <div
                  className="bg-info h-full rounded-full"
                  data-count-bar={row.key}
                  style={{ width: `${barWidth(row.count, largest)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </ProjectsCard>
  )
}

export function WorkReportPanel({ report }: WorkReportPanelProps) {
  if (report.total === 0) {
    return (
      <div className="flex flex-col items-center gap-1 px-4 py-14 text-center">
        <p className="text-fg text-[13px] font-medium">
          No items in this period
        </p>
        <p className="text-fg-muted text-xs">
          Work completed in the selected period will appear here.
        </p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <ProjectsCard padding={false}>
        <dl className="grid gap-4 p-[18px] sm:grid-cols-2">
          <div>
            <dt className="text-fg-muted text-[11px] font-medium tracking-wide uppercase">
              Items
            </dt>
            <dd className="text-fg mt-1 text-[22px] leading-none font-medium tabular-nums">
              {report.total}
            </dd>
          </div>
          <div>
            <dt className="text-fg-muted text-[11px] font-medium tracking-wide uppercase">
              Overdue
            </dt>
            <dd className="mt-1 text-[22px] leading-none font-medium tabular-nums">
              <span className={report.overdue > 0 ? 'text-bad' : 'text-fg'}>
                {report.overdue}
              </span>
            </dd>
          </div>
        </dl>
      </ProjectsCard>
      <div className="grid gap-4 lg:grid-cols-3">
        <CountBreakdown title="By state" rows={report.byState} />
        <CountBreakdown title="By type" rows={report.byType} />
        <CountBreakdown title="By assignee" rows={report.byAssignee} />
      </div>
    </div>
  )
}

import { formatDay } from '@876/projects-ui/finance/format-money'
import type {
  CustomModuleWidget,
  WidgetData,
} from '@876/projects-ui/custom-modules/types'

function barWidth(count: number, largest: number): number {
  if (largest <= 0) return 0
  return Math.round((count / largest) * 100)
}

function RecordCountView({ count }: { count: number }) {
  return (
    <p
      className="text-fg text-[24px] font-medium tracking-tight tabular-nums"
      data-slot="widget-count"
    >
      {count}
    </p>
  )
}

function StatusBreakdownView({
  rows,
}: {
  rows: { statusKey: string; label: string; count: number }[]
}) {
  const largest = rows.reduce((top, row) => Math.max(top, row.count), 0)

  if (rows.length === 0) {
    return <p className="text-fg-muted text-[12.5px]">No items</p>
  }

  return (
    <ul className="flex flex-col gap-3">
      {rows.map((row) => (
        <li key={row.statusKey} className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-3 text-[12.5px]">
            <span className="text-fg font-medium">{row.label}</span>
            <span className="text-fg tabular-nums">{row.count}</span>
          </div>
          <div
            className="bg-fg/10 h-1.5 w-full overflow-hidden rounded-full"
            aria-hidden="true"
          >
            <div
              className="bg-primary h-full"
              data-status-bar={row.statusKey}
              style={{ width: `${barWidth(row.count, largest)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  )
}

function RecentRecordsView({
  records,
}: {
  records: { id: string; title: string; statusKey: string; updatedAt: number }[]
}) {
  if (records.length === 0) {
    return <p className="text-fg-muted text-[12.5px]">No items</p>
  }

  return (
    <ul className="divide-line divide-y">
      {records.map((record) => (
        <li
          key={record.id}
          data-slot="widget-recent-record"
          className="flex items-baseline justify-between gap-3 py-2 text-[12.5px]"
        >
          <span className="text-fg min-w-0 flex-1 truncate font-medium">
            {record.title}
          </span>
          <span className="text-fg-muted shrink-0 text-[11.5px]">
            {record.statusKey} · {formatDay(record.updatedAt)}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Projects-owned dashboard widget. */
export function ProjectsDashboardWidget({
  widget,
  data,
}: {
  widget: CustomModuleWidget
  data: WidgetData
}) {
  if (widget.kind !== data.kind) {
    return (
      <section
        data-slot="dashboard-widget"
        className="border-line bg-surface flex flex-col gap-1 rounded-[18px] border p-5"
      >
        <h3 className="text-fg text-[13px] font-medium">{widget.title}</h3>
        <p className="text-fg-muted text-[12.5px]">Widget data mismatch</p>
      </section>
    )
  }

  return (
    <section
      data-slot="dashboard-widget"
      className="border-line bg-surface flex flex-col gap-3 rounded-[18px] border p-5"
    >
      <h3 className="text-fg text-[13px] font-medium">{widget.title}</h3>
      {data.kind === 'record-count' ? (
        <RecordCountView count={data.count} />
      ) : data.kind === 'status-breakdown' ? (
        <StatusBreakdownView rows={data.rows} />
      ) : (
        <RecentRecordsView records={data.records} />
      )}
    </section>
  )
}

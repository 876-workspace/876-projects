import Link from 'next/link'

import {
  buildFilterHref,
  toSearchParams,
  type FilterQueryInput,
} from '@/components/patterns/filter-href'
import {
  UrlFilterMenu,
  type UrlFilterField,
} from '@/components/patterns/list-filter-menu'
import { Badge } from '@/design-system/primitives/badge'
import type {
  CustomModuleRecord,
  CustomModuleStatus,
} from '@/features/custom-modules/types'
import { formatDay } from '@/features/finance/format-money'
import { formatRecordValue, ProjectsRecordList } from './record-list.js'
import {
  readRecordView,
  RECORD_VIEWS,
  recordDateKey,
  recordPageHref,
  SORT_OPTIONS,
  statusGroups,
  type RecordViewField,
} from './record-view-query.js'

type Config = ReturnType<typeof readRecordView>
type Props = {
  records: CustomModuleRecord[]
  statuses: CustomModuleStatus[]
  fields: readonly RecordViewField[]
  config: Config
  hrefBase: string
  collectionPath: string
  filters: FilterQueryInput
  hasMore: boolean
  totalCount?: number | null
}

const linkClass =
  'text-fg text-small break-words rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-info focus-visible:outline-2'
const smallLink =
  'text-caption border-line bg-raised hover:bg-hover rounded-control border px-2 py-1'
const dateLabel = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  year: 'numeric',
  month: 'short',
  day: 'numeric',
})
const monthLabel = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  year: 'numeric',
  month: 'long',
})
function dateFromKey(key: string) {
  return new Date(`${key}T00:00:00Z`)
}

function RecordLink({
  record,
  hrefBase,
}: {
  record: CustomModuleRecord
  hrefBase: string
}) {
  return (
    <Link
      className={linkClass}
      href={`${hrefBase}/${encodeURIComponent(record.id)}`}
    >
      {record.title}
    </Link>
  )
}

function StatusBadge({
  record,
  statuses,
}: Pick<Props, 'statuses'> & { record: CustomModuleRecord }) {
  const status = statuses.find(({ key }) => key === record.statusKey)
  return (
    <Badge
      variant="dot"
      tone={
        status?.category === 'done'
          ? 'positive'
          : status?.category === 'in-progress'
            ? 'warning'
            : 'neutral'
      }
    >
      {status?.label ?? 'Other status'}
    </Badge>
  )
}

function FieldValues({
  record,
  fields,
}: Pick<Props, 'fields'> & { record: CustomModuleRecord }) {
  if (!fields.length) return null
  return (
    <dl className="text-caption mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
      {fields.map(({ key, label, fieldType }) => {
        const day = fieldType === 'date' ? recordDateKey(record, key) : null
        return (
          <div key={key} className="contents">
            <dt className="text-fg-muted">{label}</dt>
            <dd className="min-w-0 break-words">
              {day
                ? dateLabel.format(dateFromKey(day))
                : formatRecordValue(record.values[key])}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

function RecordCard({
  record,
  hrefBase,
  statuses,
  fields,
}: Pick<Props, 'hrefBase' | 'statuses' | 'fields'> & {
  record: CustomModuleRecord
}) {
  return (
    <article className="border-line bg-raised rounded-control min-w-0 space-y-2 border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <RecordLink record={record} hrefBase={hrefBase} />
        <StatusBadge record={record} statuses={statuses} />
      </div>
      <FieldValues record={record} fields={fields} />
    </article>
  )
}

export function RecordViewControls({
  config,
  fields,
  collectionPath,
  filters,
}: Pick<Props, 'config' | 'fields' | 'collectionPath' | 'filters'>) {
  const settings: UrlFilterField[] = [
    {
      kind: 'select',
      paramKey: 'view',
      label: 'View type',
      defaultValue: 'table',
      options: RECORD_VIEWS,
    },
    {
      kind: 'select',
      paramKey: 'sort',
      label: 'Sort records',
      defaultValue: 'newest',
      options: SORT_OPTIONS,
    },
  ]
  if (config.view === 'calendar' || config.view === 'timeline') {
    settings.push({
      kind: 'select',
      paramKey: 'dateField',
      label: 'Date field',
      defaultValue: '',
      options: [
        { value: '', label: 'Last updated (UTC)' },
        ...config.dateFields.map(({ key, label }) => ({ value: key, label })),
      ],
    })
  }
  const selected = config.visible.map(({ key }) => key)
  return (
    <UrlFilterMenu
      basePath={collectionPath}
      label="Layout"
      fields={settings}
      values={{
        view: config.view,
        sort: config.sort,
        dateField: config.dateField,
      }}
    >
      {fields.length > 0 && config.view !== 'chart' && (
        <div className="space-y-1">
          <p className="text-fg-muted text-caption">
            Visible fields (up to four)
          </p>
          <ul className="flex flex-wrap gap-1" aria-label="Visible fields">
            {fields.map(({ key, label }) => {
              const shown = selected.includes(key)
              if (!shown && selected.length >= 4)
                return (
                  <li
                    key={key}
                    className="text-fg-muted text-caption px-2 py-1"
                  >
                    {label}
                  </li>
                )
              const value = shown
                ? selected.filter((item) => item !== key)
                : [...selected, key]
              return (
                <li key={key}>
                  <Link
                    className={smallLink}
                    aria-label={`${shown ? 'Hide' : 'Show'} ${label}`}
                    href={buildFilterHref(
                      collectionPath,
                      filters,
                      'show',
                      value.join(',') || '-'
                    )}
                  >
                    {shown ? '✓ ' : '+ '}
                    {label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </UrlFilterMenu>
  )
}

function RecordTimeline({ records, config, ...context }: Props) {
  const days = new Map<string, CustomModuleRecord[]>()
  const undated: CustomModuleRecord[] = []
  for (const record of records) {
    const day = recordDateKey(record, config.dateField)
    if (!day) undated.push(record)
    else days.set(day, [...(days.get(day) ?? []), record])
  }
  const groups = [...days].sort(([a], [b]) => b.localeCompare(a))
  return (
    <div className="space-y-5 p-4" aria-label="Record timeline">
      {[...groups, ...(undated.length ? [['', undated] as const] : [])].map(
        ([day, items]) => (
          <section key={day} className="space-y-2">
            <h3 className="text-fg-muted text-caption font-semibold">
              {day ? dateLabel.format(dateFromKey(day)) : 'No date'}
            </h3>
            <div className="grid gap-2">
              {items.map((record) => (
                <RecordCard
                  key={record.id}
                  {...context}
                  fields={config.visible}
                  record={record}
                />
              ))}
            </div>
          </section>
        )
      )}
    </div>
  )
}

function Calendar({
  records,
  config,
  hrefBase,
  collectionPath,
  filters,
}: Props) {
  const mapped = records.map((record) => ({
    record,
    date: recordDateKey(record, config.dateField),
  }))
  const month =
    config.month ??
    mapped.find((item) => item.date)?.date?.slice(0, 7) ??
    new Date().toISOString().slice(0, 7)
  const first = new Date(`${month}-01T00:00:00Z`)
  const offset = first.getUTCDay()
  const year = first.getUTCFullYear()
  const idx = first.getUTCMonth()
  const count = new Date(Date.UTC(year, idx + 1, 0)).getUTCDate()
  function monthHref(step: number) {
    const key = new Date(Date.UTC(year, idx + step, 1))
      .toISOString()
      .slice(0, 7)
    const query = toSearchParams(filters)
    query.set('month', key)
    return `${collectionPath}?${query}`
  }
  const undatedCount = mapped.filter((item) => !item.date).length
  return (
    <div className="space-y-3 p-4" aria-label="Record calendar">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href={monthHref(-1)} className={smallLink}>
          Previous month
        </Link>
        <h3 className="font-semibold">{monthLabel.format(first)}</h3>
        <Link href={monthHref(1)} className={smallLink}>
          Next month
        </Link>
      </div>
      <p className="text-fg-muted text-caption">
        Dates from this page only.
        {undatedCount ? ` ${undatedCount} without a date.` : ''}
      </p>
      <div className="max-w-full overflow-x-auto">
        <table className="border-line w-full min-w-[30rem] table-fixed border-collapse">
          <thead>
            <tr>
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
                <th
                  key={day}
                  scope="col"
                  className="text-fg-muted text-caption p-2"
                >
                  {day}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from(
              { length: Math.ceil((count + offset) / 7) },
              (_, week) => (
                <tr key={week}>
                  {Array.from({ length: 7 }, (_, weekday) => {
                    const date = week * 7 + weekday - offset + 1
                    if (date < 1 || date > count)
                      return <td key={weekday} className="border-line border" />
                    const dateKey = `${month}-${String(date).padStart(2, '0')}`
                    const items = mapped.filter((item) => item.date === dateKey)
                    return (
                      <td
                        key={weekday}
                        className="border-line h-20 border p-1.5 align-top"
                      >
                        <time
                          className="text-fg-muted text-caption"
                          dateTime={dateKey}
                        >
                          {date}
                        </time>
                        <ul className="space-y-1">
                          {items.map(({ record }) => (
                            <li key={record.id}>
                              <RecordLink record={record} hrefBase={hrefBase} />
                            </li>
                          ))}
                        </ul>
                      </td>
                    )
                  })}
                </tr>
              )
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function RecordCollectionViews(props: Props) {
  const { records, statuses, config, hrefBase } = props
  if (config.view === 'table')
    return (
      <ProjectsRecordList
        records={records}
        statuses={statuses}
        columns={config.visible.map(({ key, label }) => ({
          fieldKey: key,
          label,
        }))}
        hrefBase={hrefBase}
      />
    )
  if (!records.length)
    return <p className="text-fg-muted p-6">No records on this page.</p>
  if (config.view === 'timeline') return <RecordTimeline {...props} />
  if (config.view === 'calendar') return <Calendar {...props} />
  if (config.view === 'gallery')
    return (
      <div
        aria-label="Record gallery"
        className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3"
      >
        {records.map((record) => (
          <RecordCard
            key={record.id}
            record={record}
            hrefBase={hrefBase}
            statuses={statuses}
            fields={config.visible}
          />
        ))}
      </div>
    )
  if (config.view === 'list')
    return (
      <ul aria-label="Record list" className="divide-line divide-y px-4">
        {records.map((record) => (
          <li key={record.id} className="py-3">
            <div className="flex flex-wrap items-center gap-3">
              <RecordLink record={record} hrefBase={hrefBase} />
              <StatusBadge record={record} statuses={statuses} />
              <span className="text-fg-muted text-caption">
                {formatDay(record.updatedAt)}
              </span>
            </div>
            <FieldValues record={record} fields={config.visible} />
          </li>
        ))}
      </ul>
    )
  const groups = statusGroups(records, statuses)
  if (config.view === 'chart')
    return (
      <div aria-label="Record counts by status" className="space-y-3 p-4">
        <h3 className="font-semibold">Records by status on this page</h3>
        <ul className="space-y-2">
          {groups.map((group) => (
            <li
              key={group.key}
              className="grid grid-cols-[minmax(6rem,auto)_1fr_2rem] items-center gap-3"
            >
              <span>{group.label}</span>
              <meter
                className="w-full"
                aria-label={group.label}
                min={0}
                max={records.length}
                value={group.records.length}
              />
              <span className="text-caption tabular-nums">
                {group.records.length}
              </span>
            </li>
          ))}
        </ul>
      </div>
    )
  return (
    <div
      aria-label="Record board by status"
      className="flex max-w-full flex-col gap-3 p-4 sm:flex-row sm:overflow-x-auto"
    >
      {groups.map((group) => (
        <section
          key={group.key}
          className="bg-filled rounded-control min-w-0 space-y-2 p-3 sm:w-64 sm:shrink-0"
        >
          <h3 className="text-small font-semibold">
            {group.label}{' '}
            <span className="text-fg-muted">{group.records.length}</span>
          </h3>
          {group.records.map((record) => (
            <RecordCard
              key={record.id}
              record={record}
              hrefBase={hrefBase}
              statuses={statuses}
              fields={config.visible}
            />
          ))}
        </section>
      ))}
    </div>
  )
}

export function RecordCollectionFooter({
  collectionPath,
  filters,
  config,
  records,
  totalCount,
  hasMore,
}: Props) {
  const first = records[0]
  const last = records.at(-1)
  const previous =
    !!first &&
    (config.after !== undefined || (config.before !== undefined && hasMore))
  const next =
    !!last &&
    (config.before !== undefined || (config.before === undefined && hasMore))
  return (
    <>
      <span>
        {totalCount === undefined || totalCount === null
          ? `${records.length} ${records.length === 1 ? 'record' : 'records'} on this page`
          : `${records.length} on this page · ${totalCount} matching ${totalCount === 1 ? 'record' : 'records'}`}
      </span>
      {(previous || next || config.after || config.before) && (
        <nav aria-label="Record pages" className="ml-auto flex flex-wrap gap-2">
          {config.after || config.before ? (
            <Link
              className={smallLink}
              href={recordPageHref(collectionPath, filters)}
            >
              First page
            </Link>
          ) : null}
          {previous && first ? (
            <Link
              className={smallLink}
              href={recordPageHref(collectionPath, filters, {
                before: first.id,
              })}
            >
              Previous page
            </Link>
          ) : null}
          {next && last ? (
            <Link
              className={smallLink}
              href={recordPageHref(collectionPath, filters, { after: last.id })}
            >
              Next page
            </Link>
          ) : null}
        </nav>
      )}
    </>
  )
}

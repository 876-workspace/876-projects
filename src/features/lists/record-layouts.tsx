'use client'

import { useState } from 'react'
import Link from 'next/link'
import type { CustomRecordListRow } from '@876/projects/contracts'
import { moduleFieldId } from '@876/projects/views'

import { Button } from '@/design-system/primitives/button'
import { ChevronLeft, ChevronRight } from '@/components/ui/icons'
import { Card } from '@/design-system/data/card'
import { useResourceViewContext } from '@/design-system/views'
import { formatDate } from '@/features/projects/format-date'

import type { ListedModule } from './load-module'
import type { ListRowContext } from './list-types'
import {
  formatRecordDay,
  recordDay,
  RecordStatus,
  recordValue,
  type ModuleField,
} from './record-values'

type LayoutProps = { rows: CustomRecordListRow[] } & ListRowContext
type Parts = {
  module: ListedModule
  href: (record: CustomRecordListRow) => string
}
type CardProps = Parts & {
  fields: readonly ModuleField[]
  people: ListRowContext['people']
}

/** The module's fields that the view shows as columns, in its order. */
function useShownFields({ fields }: ListedModule): ModuleField[] {
  const { activeColumns } = useResourceViewContext()
  return activeColumns.flatMap(
    (column) => fields.find(({ key }) => moduleFieldId(key) === column) ?? []
  )
}

/** The day a record stands on: the first date the view shows, or its update. */
function useRecordDay(module: ListedModule) {
  const field = useShownFields(module).find(
    ({ fieldType }) => fieldType === 'date'
  )
  return {
    label: field?.label ?? 'Updated',
    dayOf: (record: CustomRecordListRow) =>
      recordDay(field ? record.fields[field.key] : record.updatedAt),
  }
}

const RecordLink = ({
  record,
  href,
}: Pick<Parts, 'href'> & { record: CustomRecordListRow }) => (
  <Link
    href={href(record)}
    className="text-fg text-small rounded-sm font-medium break-words outline-none hover:underline focus-visible:ring-2 focus-visible:ring-(--console-focus)"
  >
    {record.title}
  </Link>
)

function FieldValues({
  record,
  fields,
  people,
}: Pick<CardProps, 'fields' | 'people'> & { record: CustomRecordListRow }) {
  if (fields.length === 0) return null
  return (
    <dl className="text-caption grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
      {fields.map((field) => (
        <div key={field.key} className="contents">
          <dt className="text-fg-muted">{field.label}</dt>
          <dd className="min-w-0 break-words">
            {recordValue(field, record, people) ?? '—'}
          </dd>
        </div>
      ))}
    </dl>
  )
}

const RecordCard = ({
  record,
  module,
  href,
  ...values
}: CardProps & { record: CustomRecordListRow }) => (
  <article className="border-line bg-raised rounded-control min-w-0 space-y-2 border p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <RecordLink record={record} href={href} />
      <RecordStatus statusKey={record.statusKey} statuses={module.statuses} />
    </div>
    <FieldValues record={record} {...values} />
  </article>
)

function useCard({ module, href }: Parts, people: ListRowContext['people']) {
  const fields = useShownFields(module)
  return { module, href, fields, people }
}

/** Records in lanes by status, in the order the module gives them. */
function RecordBoard({ rows, people, ...parts }: LayoutProps & Parts) {
  const card = useCard(parts, people)
  const { statuses } = parts.module
  const lanes = [
    ...statuses.map(({ key, label }) => ({
      key,
      label,
      records: rows.filter(({ statusKey }) => statusKey === key),
    })),
    {
      key: 'other',
      label: 'Other status',
      records: rows.filter(
        ({ statusKey }) => !statuses.some(({ key }) => key === statusKey)
      ),
    },
  ].filter(({ key, records }) => key !== 'other' || records.length > 0)
  return (
    <div
      aria-label={`${parts.module.pluralName} by status`}
      className="flex max-w-full gap-3 overflow-x-auto pb-2"
    >
      {lanes.map(({ key, label, records }) => (
        <section
          key={key}
          className="bg-filled rounded-card w-64 shrink-0 space-y-2 p-3"
        >
          <h3 className="text-small font-semibold">
            {label} <span className="text-fg-muted">{records.length}</span>
          </h3>
          {records.map((record) => (
            <RecordCard key={record.id} record={record} {...card} />
          ))}
        </section>
      ))}
    </div>
  )
}

function RecordGallery({ rows, people, ...parts }: LayoutProps & Parts) {
  const card = useCard(parts, people)
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {rows.map((record) => (
        <RecordCard key={record.id} record={record} {...card} />
      ))}
    </div>
  )
}

function RecordRows({ rows, people, ...parts }: LayoutProps & Parts) {
  const { fields } = useCard(parts, people)
  return (
    <Card className="px-card">
      <ul className="divide-divider divide-y">
        {rows.map((record) => (
          <li key={record.id} className="space-y-2 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <RecordLink record={record} href={parts.href} />
              <RecordStatus
                statusKey={record.statusKey}
                statuses={parts.module.statuses}
              />
              <span className="text-fg-muted text-caption ml-auto">
                {formatDate(record.updatedAt)}
              </span>
            </div>
            <FieldValues record={record} fields={fields} people={people} />
          </li>
        ))}
      </ul>
    </Card>
  )
}

function RecordTimeline({ rows, people, ...parts }: LayoutProps & Parts) {
  const card = useCard(parts, people)
  const { dayOf } = useRecordDay(parts.module)
  const days = new Map<string, CustomRecordListRow[]>()
  for (const record of rows) {
    const day = dayOf(record) ?? ''
    days.set(day, [...(days.get(day) ?? []), record])
  }
  // Newest first; the empty key, which has no date, sorts last.
  const groups = [...days].sort(([a], [b]) => b.localeCompare(a))
  return (
    <div className="space-y-5">
      {groups.map(([day, records]) => (
        <section key={day} className="space-y-2">
          <h3 className="text-fg-muted text-caption font-semibold">
            {day ? formatRecordDay(day) : 'No date'}
          </h3>
          {records.map((record) => (
            <RecordCard key={record.id} record={record} {...card} />
          ))}
        </section>
      ))}
    </div>
  )
}

const monthLabel = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  year: 'numeric',
  month: 'long',
})
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function RecordCalendar({ rows, module, href }: LayoutProps & Parts) {
  const { label, dayOf } = useRecordDay(module)
  const dated = rows.map((record) => ({ record, day: dayOf(record) }))
  const [chosen, setMonth] = useState<string | null>(null)
  const month =
    chosen ??
    dated.find(({ day }) => day)?.day?.slice(0, 7) ??
    new Date().toISOString().slice(0, 7)
  const first = new Date(`${month}-01T00:00:00Z`)
  const [year, index] = [first.getUTCFullYear(), first.getUTCMonth()]
  const days = new Date(Date.UTC(year, index + 1, 0)).getUTCDate()
  const offset = first.getUTCDay()
  const move = (step: number) =>
    setMonth(
      new Date(Date.UTC(year, index + step, 1)).toISOString().slice(0, 7)
    )
  const undated = dated.filter(({ day }) => !day).length
  return (
    <Card className="px-card gap-3">
      <div className="flex items-center gap-2">
        <h3 className="text-small mr-auto font-semibold">
          {monthLabel.format(first)}
        </h3>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Previous month"
          onClick={() => move(-1)}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Next month"
          onClick={() => move(1)}
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>
      <p className="text-fg-muted text-caption">
        {label}, for the records on this page.
        {undated > 0 ? ` ${undated} without a date.` : ''}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-120 table-fixed border-collapse">
          <thead>
            <tr>
              {WEEKDAYS.map((weekday) => (
                <th
                  key={weekday}
                  scope="col"
                  className="text-fg-muted text-caption p-2 font-medium"
                >
                  {weekday}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from(
              { length: Math.ceil((days + offset) / 7) },
              (_, week) => (
                <tr key={week}>
                  {WEEKDAYS.map((weekday, position) => {
                    const date = week * 7 + position - offset + 1
                    if (date < 1 || date > days)
                      return <td key={weekday} className="border-line border" />
                    const day = `${month}-${String(date).padStart(2, '0')}`
                    return (
                      <td
                        key={weekday}
                        className="border-line h-20 border p-1.5 align-top"
                      >
                        <time
                          dateTime={day}
                          className="text-fg-muted text-caption"
                        >
                          {date}
                        </time>
                        <ul className="space-y-1">
                          {dated
                            .filter((item) => item.day === day)
                            .map(({ record }) => (
                              <li key={record.id}>
                                <RecordLink record={record} href={href} />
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
    </Card>
  )
}

/** How a module's records look outside the table. */
export const recordLayouts = (parts: Parts) => {
  const withParts = (Layout: (props: LayoutProps & Parts) => React.ReactNode) =>
    function RecordLayout(props: LayoutProps) {
      return <Layout {...props} {...parts} />
    }
  return {
    list: withParts(RecordRows),
    board: withParts(RecordBoard),
    gallery: withParts(RecordGallery),
    timeline: withParts(RecordTimeline),
    calendar: withParts(RecordCalendar),
  }
}

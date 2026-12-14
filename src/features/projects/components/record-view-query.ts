import {
  customRecordSortSchema,
  type CustomRecordSort,
} from '@876/projects/contracts'
import {
  buildFilterHref,
  toSearchParams,
  type FilterQueryInput,
} from '@/components/patterns/filter-href'
import type {
  CustomModuleRecord,
  CustomModuleStatus,
} from '@/features/custom-modules/types'

export const RECORD_VIEWS = [
  { value: 'table', label: 'Table' },
  { value: 'board', label: 'Board' },
  { value: 'list', label: 'List' },
  { value: 'gallery', label: 'Gallery' },
  { value: 'timeline', label: 'Timeline' },
  { value: 'calendar', label: 'Calendar' },
  { value: 'chart', label: 'Chart' },
] as const
export type RecordView = (typeof RECORD_VIEWS)[number]['value']

export const SORT_OPTIONS: { value: CustomRecordSort; label: string }[] = [
  { value: 'newest', label: 'Newest created' },
  { value: 'oldest', label: 'Oldest created' },
  { value: 'updated', label: 'Recently updated' },
  { value: 'title', label: 'Title' },
]
export type RecordViewField = { key: string; label: string; fieldType: string }
type Query = Record<string, string | string[] | undefined>

function single(value: string | string[] | undefined) {
  return typeof value === 'string' ? value : undefined
}

export function readRecordView(
  input: Query,
  fields: readonly RecordViewField[]
) {
  const requested = single(input.view)
  const view =
    RECORD_VIEWS.find((mode) => mode.value === requested)?.value ?? 'table'
  const parsedSort = customRecordSortSchema.safeParse(single(input.sort))
  const sort = parsedSort.success ? parsedSort.data : 'newest'
  const dateFields = fields.filter((field) => field.fieldType === 'date')
  const chosenDate = single(input.dateField)
  const dateField =
    dateFields.find((field) => field.key === chosenDate)?.key ?? ''
  const requestedColumns = single(input.show)
  const requestedKeys = new Set(requestedColumns?.split(',') ?? [])
  const visible =
    requestedColumns === undefined
      ? fields.slice(0, 4)
      : fields.filter((field) => requestedKeys.has(field.key)).slice(0, 4)
  const month = single(input.month)
  const after = single(input.after)?.slice(0, 180) || undefined
  const before = after
    ? undefined
    : single(input.before)?.slice(0, 180) || undefined
  const q = single(input.q)?.trim().slice(0, 200)
  const status = single(input.status)?.trim().slice(0, 100)
  return {
    view,
    sort,
    dateField,
    dateFields,
    visible,
    month:
      month &&
      /^(19[0-9]{2}|20[0-9]{2}|21[0-9]{2})-(0[1-9]|1[0-2])$/.test(month)
        ? month
        : undefined,
    after,
    before,
    q,
    status,
  }
}

export function recordPageHref(
  base: string,
  input: FilterQueryInput,
  target: { after?: string; before?: string } = {}
) {
  const clean = buildFilterHref(base, input, 'after', '', '')
  const [, query] = clean.split('?')
  const params = toSearchParams(new URLSearchParams(query))
  if (target.after) params.set('after', target.after)
  else if (target.before) params.set('before', target.before)
  const next = params.toString()
  return next ? `${base}?${next}` : base
}

export function recordDateKey(
  record: CustomModuleRecord,
  field: string
): string | null {
  const value = field ? record.values[field] : record.updatedAt
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const actual = new Date(`${value}T00:00:00Z`)
    return !Number.isNaN(actual.getTime()) &&
      actual.toISOString().slice(0, 10) === value
      ? value
      : null
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  const date = new Date(value * 1000)
  return !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : null
}

export function statusGroups(
  records: readonly CustomModuleRecord[],
  statuses: readonly CustomModuleStatus[]
) {
  const byKey = new Map<
    string,
    { label: string; records: CustomModuleRecord[] }
  >()
  for (const { key, label } of [...statuses].sort(
    (a, b) => a.position - b.position
  ))
    byKey.set(key, { label, records: [] })
  const other: CustomModuleRecord[] = []
  for (const record of records) {
    const group = byKey.get(record.statusKey)
    if (group) group.records.push(record)
    else other.push(record)
  }
  const groups = [...byKey.entries()].map(([key, value]) => ({ key, ...value }))
  if (other.length)
    groups.push({
      key: 'unknown-status',
      label: 'Other status',
      records: other,
    })
  return groups
}

import { operatorLabel } from './filter-labels'
import type * as React from 'react'
import {
  DYNAMIC_USER_VALUE,
  DATE_PRESETS,
  OPERATORS_BY_FIELD_TYPE,
  isViewGroup,
  parseDynamicDateValue,
  validateConditionValueForFieldType,
  type MoneyMinorAmount,
  type ResourceViewField,
  type ViewCondition,
  type ViewDefinition,
  type ViewFilterNode,
  type ViewGroup,
  type ViewOperator,
  type ViewSort,
} from '@876/projects/views'

export type MoneyFormatter = (minorUnits: MoneyMinorAmount) => string

export function getAllowedOperators(
  field: ResourceViewField
): readonly ViewOperator[] {
  return field.operators ?? OPERATORS_BY_FIELD_TYPE[field.type]
}

export function operatorNeedsValue(operator: ViewOperator): boolean {
  return operator !== 'is-empty' && operator !== 'is-not-empty'
}

export function moneyMajorToMinor(raw: string): number | null {
  const cleaned = raw.trim().replace(/,/g, '')
  if (!cleaned) return null
  const parsed = Number(cleaned)
  if (!Number.isFinite(parsed)) return null
  const minor = Math.round(parsed * 100)
  return Number.isSafeInteger(minor) ? minor : null
}

export function moneyMinorToMajor(minor: MoneyMinorAmount): string {
  const num = typeof minor === 'string' ? Number(minor) : minor
  if (!Number.isFinite(num)) return ''
  const major = num / 100
  return Number.isInteger(major) ? String(major) : major.toFixed(2)
}

export function formatMoneyDisplay(
  minor: MoneyMinorAmount,
  formatMoney?: MoneyFormatter
): string {
  if (formatMoney) return formatMoney(minor)
  const num = typeof minor === 'string' ? Number(minor) : minor
  if (!Number.isFinite(num)) return String(minor)
  const major = num / 100
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: Number.isInteger(major) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(major)
}

export function formatRelativeDateLabel(value: string): string {
  const preset = DATE_PRESETS.find((item) => item.value === value)
  if (preset) return preset.label.toLowerCase()
  const parsed = parseDynamicDateValue(value)
  if (!parsed) return value
  if (parsed.kind === 'last-n-days')
    return parsed.days === 1 ? 'last 1 day' : `last ${parsed.days} days`
  return parsed.kind.replace(/-/g, ' ')
}

export function createDefaultCondition(
  field: ResourceViewField
): ViewCondition {
  const operators = getAllowedOperators(field)
  const operator = operators[0] ?? 'equals'
  if (!operatorNeedsValue(operator)) {
    return { field: field.id, operator }
  }

  switch (field.type) {
    case 'text':
      return { field: field.id, operator, value: '' }
    case 'number':
      return {
        field: field.id,
        operator,
        value: operator === 'between' ? [0, 0] : 0,
      }
    case 'money':
      return {
        field: field.id,
        operator,
        value: operator === 'between' ? [0, 0] : 0,
      }
    case 'date':
      if (operator === 'relative') {
        return { field: field.id, operator, value: 'last-n-days:30' }
      }
      if (operator === 'between') {
        return { field: field.id, operator, value: ['', ''] }
      }
      return { field: field.id, operator, value: '' }
    case 'boolean':
      return { field: field.id, operator, value: true }
    case 'enum': {
      const first = field.options?.[0]?.value
      return { field: field.id, operator, value: first ? [first] : [] }
    }
    case 'relation':
      return { field: field.id, operator }
  }
}

export function createDefaultValueForOperator(
  field: ResourceViewField,
  operator: ViewOperator
): ViewCondition['value'] {
  if (!operatorNeedsValue(operator)) return undefined
  switch (field.type) {
    case 'text':
      return ''
    case 'number':
    case 'money':
      return operator === 'between' ? [0, 0] : 0
    case 'date':
      if (operator === 'relative') return 'last-n-days:30'
      if (operator === 'between') return ['', '']
      return ''
    case 'boolean':
      return true
    case 'enum': {
      const first = field.options?.[0]?.value
      return first ? [first] : []
    }
    case 'relation':
      return undefined
  }
}

export function isConditionComplete(
  condition: ViewCondition,
  field: ResourceViewField | undefined
): boolean {
  if (!field || !field.filterable) return false
  if (!getAllowedOperators(field).includes(condition.operator)) return false
  return validateConditionValueForFieldType(
    field.id,
    field.type,
    condition.operator,
    condition.value,
    field.options
  ).valid
}

export function formatConditionValue(
  condition: ViewCondition,
  field: ResourceViewField | undefined,
  formatMoney?: MoneyFormatter
): string {
  if (!operatorNeedsValue(condition.operator)) return ''
  const value = condition.value
  if (value === undefined) return 'any'

  if (!field) {
    return Array.isArray(value) ? value.join(', ') : String(value)
  }

  switch (field.type) {
    case 'boolean':
      return value === true ? 'Yes' : 'No'

    case 'enum': {
      const values = Array.isArray(value) ? value.map(String) : [String(value)]
      const labelByValue = new Map(
        (field.options ?? []).map((opt) => [opt.value, opt.label])
      )
      return values.map((v) => labelByValue.get(v) ?? v).join(', ')
    }

    case 'money': {
      if (Array.isArray(value) && value.length === 2) {
        return `${formatMoneyDisplay(value[0] as MoneyMinorAmount, formatMoney)} – ${formatMoneyDisplay(value[1] as MoneyMinorAmount, formatMoney)}`
      }
      return formatMoneyDisplay(value as MoneyMinorAmount, formatMoney)
    }

    case 'number': {
      const formatNum = (n: unknown) =>
        typeof n === 'number'
          ? new Intl.NumberFormat('en-US', {
              maximumFractionDigits: 4,
            }).format(n)
          : String(n)
      if (Array.isArray(value) && value.length === 2) {
        return `${formatNum(value[0])} – ${formatNum(value[1])}`
      }
      return formatNum(value)
    }

    case 'date': {
      if (condition.operator === 'relative' && typeof value === 'string') {
        return formatRelativeDateLabel(value)
      }
      if (Array.isArray(value) && value.length === 2) {
        return `${formatRelativeDateLabel(String(value[0]))} – ${formatRelativeDateLabel(String(value[1]))}`
      }
      return formatRelativeDateLabel(String(value))
    }

    case 'relation': {
      if (value === DYNAMIC_USER_VALUE) return 'Current user'
      // The caller adds the names it has seen as plain options.
      const labelOf = (id: string) =>
        field.options?.find((option) => option.value === id)?.label ?? id
      if (Array.isArray(value))
        return value.map((id) => labelOf(String(id))).join(', ')
      return labelOf(String(value))
    }

    case 'text':
    default:
      return String(value)
  }
}

export function describeCondition(
  condition: ViewCondition,
  fieldsById: Readonly<Record<string, ResourceViewField>>,
  formatMoney?: MoneyFormatter
): string {
  const field = fieldsById[condition.field]
  const label = field?.label ?? condition.field
  const op = condition.operator

  const count = Array.isArray(condition.value) ? condition.value.length : 1
  const wording = operatorLabel(op, count)
  if (!operatorNeedsValue(op)) return `${label} ${wording}`

  if (field?.type === 'enum') {
    return `${label} ${wording} ${formatConditionValue(condition, field, formatMoney)}`
  }

  if (field?.type === 'boolean') {
    return `${label} ${wording} ${condition.value === true ? 'Yes' : 'No'}`
  }

  if (field?.type === 'money' || field?.type === 'number') {
    if (op === 'between' && Array.isArray(condition.value)) {
      const format = (v: unknown) =>
        field.type === 'money'
          ? formatMoneyDisplay(v as MoneyMinorAmount, formatMoney)
          : new Intl.NumberFormat('en-US', {
              maximumFractionDigits: 4,
            }).format(Number(v))
      return `${label} is between ${format(condition.value[0])} and ${format(condition.value[1])}`
    }
    const formatted = formatConditionValue(condition, field, formatMoney)
    return `${label} ${op === 'greater-than' || op === 'less-than' ? 'is ' : ''}${wording} ${formatted}`
  }

  if (field?.type === 'date') {
    if (op === 'relative') {
      return `${label} is in ${formatRelativeDateLabel(String(condition.value ?? ''))}`
    }
    if (op === 'between' && Array.isArray(condition.value)) {
      return `${label} is between ${formatRelativeDateLabel(String(condition.value[0]))} and ${formatRelativeDateLabel(String(condition.value[1]))}`
    }
    return `${label} ${wording} ${formatRelativeDateLabel(String(condition.value ?? ''))}`
  }

  if (field?.type === 'relation') {
    if (condition.value === undefined) return `${label} ${wording}`
    return `${label} ${wording} ${formatConditionValue(condition, field, formatMoney)}`
  }

  const formatted = formatConditionValue(condition, field, formatMoney)
  return `${label} ${wording} "${formatted}"`
}

export function describeFilterTree(
  group: ViewGroup | undefined,
  fieldsById: Readonly<Record<string, ResourceViewField>>,
  formatMoney?: MoneyFormatter
): string {
  if (!group || group.conditions.length === 0) return ''
  const joiner = group.logic === 'or' ? ' or ' : ' and '

  const parts = group.conditions
    .map((node) => {
      if (isViewGroup(node)) {
        const inner = describeFilterTree(node, fieldsById, formatMoney)
        return inner ? `(${inner})` : ''
      }
      return describeCondition(node, fieldsById, formatMoney)
    })
    .filter(Boolean)

  return parts.join(joiner)
}

export function pruneFilterGroup(
  group: ViewGroup | undefined
): ViewGroup | undefined {
  if (!group) return undefined
  const next: ViewFilterNode[] = []
  for (const node of group.conditions) {
    if (isViewGroup(node)) {
      const pruned = pruneFilterGroup(node)
      if (pruned) next.push(pruned)
    } else {
      next.push(node)
    }
  }
  if (next.length === 0) return undefined
  return { logic: group.logic, conditions: next }
}

export function groupFieldsByGroup(
  fields: readonly ResourceViewField[]
): Array<{ group: string; fields: ResourceViewField[] }> {
  const byGroup = new Map<string, ResourceViewField[]>()
  for (const field of fields) {
    if (!field.filterable) continue
    const list = byGroup.get(field.group)
    if (list) list.push(field)
    else byGroup.set(field.group, [field])
  }
  return Array.from(byGroup.entries()).map(([group, groupFields]) => ({
    group,
    fields: groupFields,
  }))
}

export function formatSortSummary(
  sort: ViewSort | undefined,
  fieldsById: Readonly<Record<string, ResourceViewField>>
): string | null {
  if (!sort || sort.length === 0) return null
  const labels = sort.map((item) => {
    const label = fieldsById[item.field]?.label ?? item.field
    return item.direction === 'desc' ? `${label} (descending)` : label
  })
  return `Sorted by ${labels.join(', ')}`
}

export function formatRelativeUpdated(
  loadedAt: number | null,
  now: number = Date.now()
): string | null {
  if (loadedAt === null) return null
  const seconds = Math.max(0, Math.floor((now - loadedAt) / 1000))
  if (seconds < 45) return 'Updated a few seconds ago'
  const minutes = Math.floor(seconds / 60)
  if (minutes === 1) return 'Updated a minute ago'
  if (minutes < 60) return `Updated ${minutes} minutes ago`
  const hours = Math.floor(minutes / 60)
  if (hours === 1) return 'Updated an hour ago'
  return `Updated ${hours} hours ago`
}

export function normalizeDefinitionForCompare(
  def: ViewDefinition,
  defaultColumns: readonly string[]
): string {
  const filter = pruneFilterGroup(def.filter)
  const sort = def.sort && def.sort.length > 0 ? def.sort : undefined
  const columns =
    def.columns && def.columns.length > 0 ? def.columns : [...defaultColumns]
  const display = {
    density: def.display?.density ?? 'comfortable',
    layout: def.display?.layout ?? 'table',
    groupBy: def.display?.groupBy ?? null,
    wrapText: def.display?.wrapText ?? false,
    columnWidths: Object.entries(def.display?.columnWidths ?? {}).sort(
      ([a], [b]) => a.localeCompare(b)
    ),
    pinnedColumns: [
      ...(def.display?.pinnedColumns ?? defaultColumns.slice(0, 1)),
    ].sort(),
  }
  return JSON.stringify({
    filter: filter ?? null,
    sort: sort ?? [],
    columns,
    display,
  })
}

export interface GroupBucketInput<TData> {
  rows: readonly TData[]
  field: ResourceViewField
  groupCounts: ReadonlyArray<{ value: string | boolean | null; count: number }>
  getValue: (row: TData) => string | boolean | null | undefined
  /** Names a value the field has no option for, from a row that holds it. */
  getLabel?: (row: TData) => string | undefined
  getIcon?: (value: string | boolean | null) => React.ReactNode
}

export interface BuiltDataTableGroup<TData> {
  key: string
  fieldLabel: string
  valueLabel: string
  count: number
  icon?: React.ReactNode
  rows: TData[]
}

function serializeGroupKey(value: string | boolean | null | undefined): string {
  if (value === null || value === undefined || value === '') return '__empty__'
  return String(value)
}

function formatGroupValueLabel(
  field: ResourceViewField,
  value: string | boolean | null
): string {
  if (value === null || value === '') return 'None'
  if (field.type === 'boolean') return value === true ? 'Yes' : 'No'
  if (field.type === 'enum' || field.type === 'relation') {
    const match = field.options?.find((opt) => opt.value === String(value))
    if (match) return match.label
  }
  return String(value)
}

/**
 * Groups page rows into `DataTableGroup` buckets with the server's counts. A
 * field with known options lists every option in its own order, so a group
 * with no rows on this page, or none at all, still shows. Other groups follow
 * the rows.
 */
export function buildDataTableGroups<TData>({
  rows,
  field,
  groupCounts,
  getValue,
  getLabel,
  getIcon,
}: GroupBucketInput<TData>): BuiltDataTableGroup<TData>[] {
  if (rows.length === 0) return []

  const countByKey = new Map<string, number>()
  for (const item of groupCounts) {
    countByKey.set(serializeGroupKey(item.value), item.count)
  }

  const buckets = new Map<
    string,
    { rawValue: string | boolean | null; label?: string; rows: TData[] }
  >()
  const options = field.options ?? []
  for (const option of options)
    buckets.set(option.value, { rawValue: option.value, rows: [] })
  const named = new Set(options.map((option) => option.value))
  for (const row of rows) {
    const raw = getValue(row) ?? null
    const key = serializeGroupKey(raw)
    const existing = buckets.get(key)
    if (existing) {
      existing.rows.push(row)
    } else {
      buckets.set(key, { rawValue: raw, label: getLabel?.(row), rows: [row] })
    }
  }

  return Array.from(buckets.entries()).map(([key, bucket]) => ({
    key,
    fieldLabel: field.label,
    valueLabel:
      (named.has(key) ? undefined : bucket.label) ??
      formatGroupValueLabel(field, bucket.rawValue),
    count: countByKey.get(key) ?? bucket.rows.length,
    icon: getIcon ? getIcon(bucket.rawValue) : undefined,
    rows: bucket.rows,
  }))
}

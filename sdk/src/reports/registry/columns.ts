import type {
  ReportColumn,
  ReportDefinition,
  ReportFilter,
} from '../definition.js'

type ColumnOptions = Partial<Omit<ReportColumn, 'key' | 'label' | 'type'>>

export function column(
  key: string,
  label: string,
  type: ReportColumn['type'] = 'string',
  options: ColumnOptions = {}
): ReportColumn {
  const numeric = type === 'number' || type === 'money' || type === 'percent'
  return {
    key,
    label,
    type,
    align: numeric ? 'right' : 'left',
    defaultVisible: true,
    sortable: true,
    groupable: false,
    ...options,
  }
}

export const sum = (key: string, label: string) =>
  column(key, label, 'number', { aggregate: 'sum' })

export const groupable = (
  key: string,
  label: string,
  type: ReportColumn['type'] = 'string'
) => column(key, label, type, { groupable: true })

export const labelFor = (owner: string, key: string, label: string) =>
  column(key, label, 'string', { labelOf: owner })

export function filter(
  key: string,
  label: string,
  type: ReportFilter['type'] = 'string',
  operators: ReportFilter['operators'] = ['eq', 'neq', 'in', 'nin']
): ReportFilter {
  return { key, label, type, operators }
}

export const EXPORTABLE: ReportDefinition['capabilities'] = {
  export: true,
  chart: false,
  save: true,
}
export const CHARTABLE: ReportDefinition['capabilities'] = {
  export: true,
  chart: true,
  save: true,
}

export const NO_PERIOD = {
  dateField: null,
  period: { mode: 'none' as const, default: null },
}
export const requiredPeriod = (dateField: string) => ({
  dateField,
  period: { mode: 'required' as const, default: 'last-30-days' as const },
})
export const optionalPeriod = (dateField: string) => ({
  dateField,
  period: { mode: 'optional' as const, default: null },
})

export const ALL_SCOPES: ReportDefinition['scopes'] = [
  'organization',
  'project',
  'goal',
  'team',
  'user',
]

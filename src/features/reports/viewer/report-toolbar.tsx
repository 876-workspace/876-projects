'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  availableColumns,
  type ReportDefinition,
  type ReportExportQuery,
} from '@876/projects/reports'
import { relativePeriodKeySchema } from '@876/projects/metrics'

import { ListMenuButton } from '@/components/patterns/list-filter-menu'
import { Checkbox } from '@/design-system/forms/checkbox'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/design-system/overlays/sheet'
import { Button } from '@/design-system/primitives/button'
import { CsvExportLink } from '../components/csv-export-link'
import {
  filterOptionsFor,
  filterTreeOf,
  filterValuesOf,
  type FilterOption,
  type FilterOptions,
} from './filters'
import { humanize } from './format'
import {
  activeGroup,
  changeQuery,
  exportHref,
  PERIOD_OPTIONS,
  viewerHref,
  visibleColumnKeys,
  type ViewerState,
} from './url-state'

export type ScopeOptions = Partial<
  Record<'project' | 'goal' | 'team', FilterOption[]>
>

const SCOPE_LABELS = {
  organization: 'Organization',
  project: 'Project',
  goal: 'Goal',
  team: 'Team',
  user: 'Person',
} as const

const DAY = 86_400
const dateValue = (seconds: number | undefined) =>
  seconds === undefined
    ? ''
    : new Date(seconds * 1000).toISOString().slice(0, 10)
const secondsOf = (date: string) => Date.parse(`${date}T00:00:00Z`) / 1000

function Field({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <label className="text-fg-muted text-caption flex flex-col gap-1 font-medium">
      {label}
      {children}
    </label>
  )
}

function CheckRow({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string
  checked: boolean
  disabled?: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <label className="text-fg text-small flex min-h-9 items-center gap-2">
      <Checkbox
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onChange(!!next)}
      />
      {label}
    </label>
  )
}

/** Picks the scope; a scope other than the organization applies once a record is chosen. */
export function ScopeControl({
  definition,
  scope,
  options,
  onChange,
}: {
  definition: ReportDefinition
  scope: ReportExportQuery['scope'] | null
  options: ScopeOptions
  onChange: (scope: ReportExportQuery['scope']) => void
}) {
  const types = definition.scopes.filter(
    (type): type is 'organization' | 'project' | 'goal' | 'team' =>
      type === 'organization' ||
      type === 'project' ||
      type === 'goal' ||
      type === 'team'
  )
  const [type, setType] = useState(scope?.type ?? types[0] ?? 'organization')
  if (types.length === 1 && types[0] === 'organization') return null
  const records =
    type === 'project' || type === 'goal' || type === 'team'
      ? (options[type] ?? [])
      : null
  const selected = scope && scope.type !== 'organization' ? scope : null

  return (
    <>
      <Field label="Scope">
        <NativeSelect
          size="sm"
          aria-label="Scope"
          value={type}
          onChange={(event) => {
            const next = event.target.value as typeof type
            setType(next)
            if (next === 'organization') onChange({ type: 'organization' })
          }}
        >
          {types.map((value) => (
            <option key={value} value={value}>
              {SCOPE_LABELS[value]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {records ? (
        <Field label={SCOPE_LABELS[type]}>
          <NativeSelect
            size="sm"
            aria-label={`${SCOPE_LABELS[type]} scope`}
            value={selected?.type === type ? selected.id : ''}
            onChange={(event) => {
              if (event.target.value && type !== 'organization')
                onChange({ type, id: event.target.value })
            }}
          >
            <option value="">Choose…</option>
            {records.map((record) => (
              <option key={record.value} value={record.value}>
                {record.label}
              </option>
            ))}
          </NativeSelect>
        </Field>
      ) : null}
    </>
  )
}

function PeriodControl({
  definition,
  query,
  onChange,
}: {
  definition: ReportDefinition
  query: ReportExportQuery
  onChange: (period: ReportExportQuery['period']) => void
}) {
  const [custom, setCustom] = useState(query.period?.key === 'custom')
  const [from, setFrom] = useState(dateValue(query.period?.from))
  const [to, setTo] = useState(
    dateValue(query.period?.to ? query.period.to - DAY : undefined)
  )
  if (definition.period.mode === 'none') return null
  const value = custom
    ? 'custom'
    : (query.period?.key ?? definition.period.default ?? '')

  return (
    <>
      <Field label="Period">
        <NativeSelect
          size="sm"
          aria-label="Period"
          value={value}
          onChange={(event) => {
            const next = event.target.value
            setCustom(next === 'custom')
            if (next === '') onChange(undefined)
            else if (next !== 'custom')
              onChange({ key: relativePeriodKeySchema.parse(next) })
          }}
        >
          {definition.period.mode === 'optional' ? (
            <option value="">All time</option>
          ) : null}
          {PERIOD_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {custom ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            const start = secondsOf(from)
            const end = secondsOf(to) + DAY
            if (start < end) onChange({ key: 'custom', from: start, to: end })
          }}
        >
          <Field label="From">
            <Input
              type="date"
              required
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </Field>
          <Field label="To">
            <Input
              type="date"
              required
              min={from}
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          </Field>
          <Button type="submit" size="sm" variant="outline">
            Apply range
          </Button>
        </form>
      ) : null}
    </>
  )
}

function FilterForm({
  definition,
  query,
  options,
  onApply,
}: {
  definition: ReportDefinition
  query: ReportExportQuery
  options: FilterOptions
  onApply: (filters: ReportExportQuery['filters']) => void
}) {
  const parsed = filterValuesOf(query.filters)
  const [values, setValues] = useState(parsed ?? {})
  if (!parsed)
    return (
      <div className="flex flex-col gap-2">
        <p className="text-fg-muted text-small">
          This link has filters that cannot be edited here.
        </p>
        <Button size="sm" variant="outline" onClick={() => onApply(undefined)}>
          Clear filters
        </Button>
      </div>
    )

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        onApply(filterTreeOf(definition, values))
      }}
    >
      {definition.filters.map((filter) => {
        const choices = filterOptionsFor(filter, options)
        const value = values[filter.key] ?? ''
        const set = (next: string) =>
          setValues((current) => ({ ...current, [filter.key]: next }))
        return (
          <Field key={filter.key} label={filter.label}>
            {choices ? (
              <NativeSelect
                aria-label={filter.label}
                value={value}
                onChange={(event) => set(event.target.value)}
                className="w-full"
              >
                <option value="">Any</option>
                {value && !choices.some((c) => c.value === value) ? (
                  <option value={value}>{value}</option>
                ) : null}
                {choices.map((choice) => (
                  <option key={choice.value} value={choice.value}>
                    {choice.label}
                  </option>
                ))}
              </NativeSelect>
            ) : (
              <Input
                aria-label={filter.label}
                value={value}
                onChange={(event) => set(event.target.value)}
              />
            )}
          </Field>
        )
      })}
      <div className="flex justify-end gap-2">
        {query.filters ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setValues({})
              onApply(undefined)
            }}
          >
            Clear filters
          </Button>
        ) : null}
        <Button type="submit" size="sm">
          Apply filters
        </Button>
      </div>
    </form>
  )
}

export function ReportToolbar({
  definition,
  state,
  scopeOptions,
  filterOptions,
}: {
  definition: ReportDefinition
  state: ViewerState
  scopeOptions: ScopeOptions
  filterOptions: FilterOptions
}) {
  const router = useRouter()
  const [sheet, setSheet] = useState(false)
  const { query } = state
  const go = (next: ViewerState) =>
    router.push(viewerHref(definition.key, next), { scroll: false })
  const change = (patch: Partial<ReportExportQuery>) =>
    go(changeQuery(definition, state, patch))

  const group = activeGroup(definition, query)
  const columns = availableColumns(definition, group)
  const visible = visibleColumnKeys(definition, query)
  const filterCount = Object.keys(filterValuesOf(query.filters) ?? {}).length

  const scopeAndPeriod = (
    <>
      <PeriodControl
        key={`period-${query.period?.key ?? ''}`}
        definition={definition}
        query={query}
        onChange={(period) => change({ period })}
      />
      <ScopeControl
        definition={definition}
        scope={query.scope}
        options={scopeOptions}
        // A release unit belongs to one Project, so filters do not carry over.
        onChange={(scope) =>
          change({
            scope,
            ...(definition.key === 'delivery' ? { filters: undefined } : {}),
          })
        }
      />
    </>
  )
  const filters = definition.filters.length ? (
    <FilterForm
      key={JSON.stringify(query.filters ?? null)}
      definition={definition}
      query={query}
      options={filterOptions}
      onApply={(next) => change({ filters: next })}
    />
  ) : null
  const columnList = (
    <fieldset className="flex flex-col">
      <legend className="sr-only">Columns</legend>
      {columns.map((column) => (
        <CheckRow
          key={column.key}
          label={column.label}
          checked={visible.includes(column.key)}
          disabled={visible.length === 1 && visible[0] === column.key}
          onChange={(next) =>
            change({
              columns: columns
                .map((c) => c.key)
                .filter((key) =>
                  key === column.key ? next : visible.includes(key)
                ),
            })
          }
        />
      ))}
    </fieldset>
  )
  const groupList = definition.groupings ? (
    <fieldset className="flex flex-col">
      <legend className="sr-only">Group by</legend>
      {definition.groupings.map((key) => (
        <CheckRow
          key={key}
          label={
            definition.columns.find((column) => column.key === key)?.label ??
            humanize(key)
          }
          checked={group.includes(key)}
          disabled={group.length === 1 && group[0] === key}
          onChange={(next) =>
            change({
              group: definition.groupings!.filter((candidate) =>
                candidate === key ? next : group.includes(candidate)
              ),
              columns: undefined,
            })
          }
        />
      ))}
    </fieldset>
  ) : null
  const compare =
    definition.period.mode === 'none' ? null : (
      <CheckRow
        label="Compare with the previous period"
        checked={state.compare}
        disabled={definition.period.mode === 'optional' && !query.period}
        onChange={(next) => go({ ...state, compare: next, cursor: null })}
      />
    )

  const chart = definition.capabilities.chart ? (
    <CheckRow
      label="Show chart"
      checked={!state.hideChart}
      onChange={(next) => go({ ...state, hideChart: !next })}
    />
  ) : null

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex flex-wrap items-end gap-3 max-md:hidden">
        {scopeAndPeriod}
        {filters ? (
          <ListMenuButton label="Filters" count={filterCount} align="start">
            {filters}
          </ListMenuButton>
        ) : null}
        <ListMenuButton label="Columns" align="start">
          {columnList}
        </ListMenuButton>
        {groupList ? (
          <ListMenuButton label="Group by" align="start">
            {groupList}
          </ListMenuButton>
        ) : null}
        {compare}
        {chart}
      </div>
      <Button
        variant="outline"
        size="sm"
        className="md:hidden"
        onClick={() => setSheet(true)}
      >
        Filters
      </Button>
      {definition.capabilities.export ? (
        <CsvExportLink
          href={exportHref(definition, state)}
          download={`${definition.key}.csv`}
          className="ml-auto"
        />
      ) : null}
      <Sheet open={sheet} onOpenChange={setSheet}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Filters</SheetTitle>
          </SheetHeader>
          <div className="flex flex-col gap-4 px-5 pb-5">
            {scopeAndPeriod}
            {compare}
            {chart}
            {filters}
            <h3 className="text-fg text-small font-medium">Columns</h3>
            {columnList}
            {groupList ? (
              <>
                <h3 className="text-fg text-small font-medium">Group by</h3>
                {groupList}
              </>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}

'use client'

import Link from 'next/link'
import { useMemo, useState, type ReactNode } from 'react'
import type { DecisionInboxItem } from '@876/projects/contracts'
import {
  ActiveFilterChips,
  FilterField,
  ListFilterMenu,
  type ActiveFilterChip,
} from '@/components/patterns/list-filter-menu'
import { Card } from '@/design-system/data/card'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { InlineSearchInput } from '@/design-system/forms/inline-search-input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Badge } from '@/design-system/primitives/badge'
import { formatDate } from '@/features/projects/format-date'
import { decisionRecordHref } from './decision-link'
import {
  DECISION_STATUS_LABEL,
  decisionStatusLabel,
  decisionStatusTone,
} from './decision-status'

export type DecisionLogProps = {
  projectId: string
  decisions: readonly DecisionInboxItem[]
  titleView?: ReactNode
  description?: string
}

/** Every decision of the project, filtered by status and plan. */
export function DecisionLog({
  projectId,
  decisions,
  titleView,
  description,
}: DecisionLogProps) {
  const [statuses, setStatuses] = useState<string[]>([])
  const [planId, setPlanId] = useState('')
  const [query, setQuery] = useState('')
  const plans = useMemo(() => {
    const byId = new Map<string, string>()
    for (const item of decisions)
      if (item.planId) byId.set(item.planId, item.planKey ?? item.scope.label)
    return [...byId]
  }, [decisions])
  const trimmed = query.trim().toLowerCase()
  const visible = decisions.filter((item) => {
    if (statuses.length > 0 && !statuses.includes(item.status)) return false
    if (planId !== '' && item.planId !== planId) return false
    if (!trimmed) return true
    return (
      item.title.toLowerCase().includes(trimmed) ||
      (item.displayId ?? '').toLowerCase().includes(trimmed) ||
      (item.category ?? '').toLowerCase().includes(trimmed) ||
      (item.sourceRef ?? '').toLowerCase().includes(trimmed) ||
      (item.bodyMarkdown ?? '').toLowerCase().includes(trimmed)
    )
  })

  function toggle(status: string) {
    setStatuses((current) =>
      current.includes(status)
        ? current.filter((value) => value !== status)
        : [...current, status]
    )
  }

  function clearFilters() {
    setStatuses([])
    setPlanId('')
  }

  const activeChips: ActiveFilterChip[] = []
  if (statuses.length > 0) {
    activeChips.push({
      id: 'status',
      field: 'Status',
      value: statuses.map(decisionStatusLabel).join(', '),
      onRemove: () => setStatuses([]),
      removeLabel: 'Remove status filter',
    })
  }
  if (planId) {
    const planLabel = plans.find(([id]) => id === planId)?.[1] ?? planId
    activeChips.push({
      id: 'plan',
      field: 'Plan',
      value: planLabel,
      onRemove: () => setPlanId(''),
      removeLabel: 'Remove plan filter',
    })
  }

  const searchControl = (
    <InlineSearchInput
      value={query}
      onChange={setQuery}
      placeholder="Search decisions"
      ariaLabel="Search decisions"
      className="w-full md:w-56"
    />
  )

  const filterControl = (
    <ListFilterMenu
      label="Filter"
      activeCount={activeChips.length}
      onClear={activeChips.length > 0 ? clearFilters : undefined}
    >
      <fieldset className="space-y-1.5">
        <legend className="text-fg-muted text-caption mb-1 font-medium">
          Status
        </legend>
        {Object.keys(DECISION_STATUS_LABEL).map((status) => (
          <label
            key={status}
            className="text-fg text-small flex cursor-pointer items-center gap-2 py-0.5"
          >
            <input
              type="checkbox"
              checked={statuses.includes(status)}
              onChange={() => toggle(status)}
              className="accent-primary size-4 rounded"
            />
            <span>{decisionStatusLabel(status)}</span>
          </label>
        ))}
      </fieldset>

      <FilterField label="Plan" htmlFor="decision-log-plan">
        <NativeSelect
          id="decision-log-plan"
          aria-label="Plan"
          value={planId}
          onChange={(event) => setPlanId(event.target.value)}
          className="w-full"
        >
          <option value="">All plans</option>
          {plans.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </FilterField>
    </ListFilterMenu>
  )

  const chipRow =
    activeChips.length > 0 ? (
      <ActiveFilterChips chips={activeChips} onClearAll={clearFilters} />
    ) : undefined

  return (
    <div className="flex flex-col">
      {titleView ? (
        <ResourceToolbar
          titleView={titleView}
          description={description}
          search={searchControl}
          controls={filterControl}
          filters={chipRow}
        />
      ) : (
        <div className="mb-4 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1 sm:max-w-xs">{searchControl}</div>
            {filterControl}
          </div>
          {chipRow}
        </div>
      )}

      {visible.length === 0 ? (
        <Card className="text-fg-muted p-4 text-center text-xs">
          No decisions match these filters.
        </Card>
      ) : (
        <ul className="flex flex-col gap-2">
          {visible.map((item) => (
            <li key={item.id}>
              <Card className="flex flex-col gap-1.5 p-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-fg-muted font-mono text-xs">
                    {item.displayId ?? item.id}
                  </span>
                  <Link
                    href={decisionRecordHref(projectId, item.id)}
                    className="text-fg text-sm font-medium underline underline-offset-4"
                  >
                    {item.title}
                  </Link>
                  {item.category ? (
                    <span className="border-line bg-muted text-fg-muted rounded px-1.5 py-0.5 text-[11px]">
                      {item.category}
                    </span>
                  ) : null}
                  <Badge tone={decisionStatusTone(item.status)}>
                    {decisionStatusLabel(item.status)}
                  </Badge>
                  <span className="text-fg-muted text-xs">
                    {formatDate(item.decidedAt)}
                  </span>
                  {item.provenance === 'git' && item.sourceRef ? (
                    <span className="text-fg-muted font-mono text-[11px]">
                      {item.sourceRef}
                    </span>
                  ) : null}
                </div>
                {item.bodyMarkdown?.trim() ? (
                  <p className="text-fg-muted line-clamp-1 text-xs">
                    {item.bodyMarkdown.trim().split('\n')[0]}
                  </p>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

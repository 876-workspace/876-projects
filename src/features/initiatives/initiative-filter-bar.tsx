'use client'

import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  ActiveFilterChips,
  FilterField,
  ListFilterMenu,
  ListMenuButton,
  type ActiveFilterChip,
} from '@/components/patterns/list-filter-menu'
import { Callout } from '@/design-system/data/callout'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import {
  ViewHeading,
  type ViewHeadingOption,
} from '@/design-system/data/view-heading'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import type { DropdownAction } from '@/design-system/layout/floating-actions'
import { Button } from '@/design-system/primitives/button'
import { request } from '@/lib/client/request'

export type FilterOption = { value: string; label: string }
export type FilterSpec = {
  param: string
  label: string
  value: string
  options: readonly FilterOption[]
}

/**
 * Single `ResourceToolbar` for Initiatives: view dropdown, one `Filter` menu
 * holding every filter facet, one `Display` menu holding grouping and sort,
 * and a left-aligned active filter chip row underneath.
 */
export function InitiativeFilterBar({
  views,
  activeViewId,
  filters,
  display,
  canEdit = false,
  savedFilters,
  savedDisplay,
}: {
  views?: readonly ViewHeadingOption[]
  activeViewId?: string
  filters: readonly FilterSpec[]
  display: readonly FilterSpec[]
  canEdit?: boolean
  savedFilters?: Record<string, unknown>
  savedDisplay?: Record<string, unknown>
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [savingView, setSavingView] = useState(false)
  const [viewName, setViewName] = useState('')
  const [pending, setPending] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  function updateParam(param: string, value: string, defaultValue = 'all') {
    const params = new URLSearchParams(searchParams.toString())
    params.delete('after')
    params.delete('before')
    if (!value || value === defaultValue) {
      params.delete(param)
    } else {
      params.set(param, value)
    }
    const qs = params.toString()
    router.push(`/initiatives${qs ? `?${qs}` : ''}`)
  }

  function clearFilters() {
    const params = new URLSearchParams(searchParams.toString())
    for (const spec of filters) params.delete(spec.param)
    params.delete('after')
    params.delete('before')
    const qs = params.toString()
    router.push(`/initiatives${qs ? `?${qs}` : ''}`)
  }

  const activeChips: ActiveFilterChip[] = []
  for (const spec of filters) {
    if (!spec.value || spec.value === 'all') continue
    const label =
      spec.options.find((option) => option.value === spec.value)?.label ??
      spec.value
    activeChips.push({
      id: spec.param,
      field: spec.label,
      value: label,
      onRemove: () => updateParam(spec.param, 'all'),
      removeLabel: `Remove ${spec.label.toLowerCase()} filter`,
    })
  }

  const dropdownActions: DropdownAction[] = canEdit
    ? [
        {
          label: 'Save view',
          onClick: () => {
            setSavingView(true)
            setSaveError(null)
          },
        },
      ]
    : []

  const controls = (
    <>
      <ListFilterMenu
        label="Filter"
        activeCount={activeChips.length}
        onClear={activeChips.length > 0 ? clearFilters : undefined}
        contentClassName="w-[min(24rem,calc(100vw-2rem))]"
      >
        {filters.map((spec) => (
          <FilterField key={spec.param} label={spec.label}>
            <NativeSelect
              aria-label={spec.label}
              value={spec.value}
              onChange={(event) => updateParam(spec.param, event.target.value)}
              className="w-full"
            >
              {spec.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </NativeSelect>
          </FilterField>
        ))}
      </ListFilterMenu>

      {display.length > 0 ? (
        <ListMenuButton label="Display" contentClassName="w-68">
          <div className="flex flex-col gap-3">
            {display.map((spec) => (
              <FilterField key={spec.param} label={spec.label}>
                <NativeSelect
                  aria-label={spec.label}
                  value={spec.value}
                  onChange={(event) =>
                    updateParam(spec.param, event.target.value, '')
                  }
                  className="w-full"
                >
                  {spec.options.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </NativeSelect>
              </FilterField>
            ))}
          </div>
        </ListMenuButton>
      ) : null}
    </>
  )

  const chipRow =
    activeChips.length > 0 ? (
      <ActiveFilterChips chips={activeChips} onClearAll={clearFilters} />
    ) : undefined

  return (
    <>
      <ResourceToolbar
        titleView={
          views && views.length > 1 ? (
            <ViewHeading
              label="Initiatives"
              paramKey="view"
              basePath="/initiatives"
              value={activeViewId}
              views={views}
            />
          ) : (
            <h1 className="text-title text-fg">Initiatives</h1>
          )
        }
        description="Strategic outcomes that group Projects, with progress and health rolled up."
        controls={controls}
        primaryLabel={canEdit ? 'New Initiative' : undefined}
        primaryHref={canEdit ? '/initiatives/new' : undefined}
        dropdownActions={dropdownActions}
        filters={chipRow}
      />

      {savingView ? (
        <form
          className="border-line bg-card mb-4 flex flex-wrap items-center gap-2 rounded-xl border p-3"
          onSubmit={async (event) => {
            event.preventDefault()
            if (pending || !viewName.trim()) return
            setPending(true)
            setSaveError(null)
            const result = await request('/api/initiatives/views', {
              method: 'POST',
              body: JSON.stringify({
                name: viewName.trim(),
                filters: savedFilters ?? { v: 1 },
                display: savedDisplay ?? { layout: 'list' },
                visibility: 'shared',
              }),
            })
            setPending(false)
            if (result.error) return setSaveError(result.error.message)
            setSavingView(false)
            setViewName('')
            router.refresh()
          }}
        >
          <Input
            aria-label="View name"
            value={viewName}
            onChange={(event) => setViewName(event.target.value)}
            placeholder="View name"
            maxLength={100}
            className="w-56"
            autoFocus
          />
          <Button type="submit" size="sm" disabled={pending || !viewName.trim()}>
            Save
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setSavingView(false)}
          >
            Cancel
          </Button>
          {saveError ? (
            <Callout tone="negative" role="alert" label="View not saved">
              {saveError}
            </Callout>
          ) : null}
        </form>
      ) : null}
    </>
  )
}

'use client'

import { createElement, useState } from 'react'
import { Plus } from '@/components/ui/icons'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  ActiveFilterChips,
  FilterField,
  ListFilterMenu,
  ListMenuButton,
  UrlSearchControl,
  type ActiveFilterChip,
} from '@/components/patterns/list-filter-menu'
import { buildParamsUrl } from '@/components/patterns/filter-href'
import { Callout } from '@/design-system/data/callout'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { useActionCommands } from '@/design-system/adaptive/actions/action-commands'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import {
  ViewHeading,
  type ViewHeadingSection,
} from '@/design-system/data/view-heading'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Button } from '@/design-system/primitives/button'
import type { ViewPreference } from '@/lib/personalization/views'
import { request } from '@/lib/client/request'

export type FilterOption = { value: string; label: string }
export type FilterSpec = {
  param: string
  label: string
  value: string
  options: readonly FilterOption[]
}

/** Created once at module scope so the descriptor stays plain data. */
const SAVE_VIEW_ICON = createElement(Plus, { 'aria-hidden': true })

/**
 * Single `PageHeader` for Initiatives: view dropdown, one `Filter` menu
 * holding every filter facet, one `Display` menu holding grouping and sort,
 * and a left-aligned active filter chip row underneath.
 */
export function InitiativeFilterBar({
  sections,
  preference,
  search,
  activeViewId,
  filters,
  display,
  canEdit = false,
  savedFilters,
  savedDisplay,
}: {
  sections: readonly ViewHeadingSection[]
  preference?: ViewPreference
  search: string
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
    if (!value || value === defaultValue) {
      params.delete(param)
    } else {
      params.set(param, value)
    }
    router.push(buildParamsUrl('/initiatives', params))
  }

  function clearFilters() {
    const params = new URLSearchParams(searchParams.toString())
    for (const spec of filters) params.delete(spec.param)
    router.push(buildParamsUrl('/initiatives', params))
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

  const actions: PageAction[] = canEdit
    ? [
        newAction('initiatives', '/initiatives/new', 'New Initiative'),
        {
          id: 'initiatives.view.save',
          kind: 'command',
          command: 'initiatives.view.save',
          label: 'Save view',
          icon: SAVE_VIEW_ICON,
          placement: 'overflow',
          group: 'views',
        },
      ]
    : []
  useActionCommands({
    'initiatives.view.save': () => {
      setSavingView(true)
      setSaveError(null)
    },
  })

  const controls = (
    <>
      <ListFilterMenu
        label="Filter"
        activeCount={activeChips.length}
        onClear={activeChips.length > 0 ? clearFilters : undefined}
        contentClassName="w-[min(24rem,calc(100vw-2rem))]"
      >
        <UrlSearchControl
          basePath="/initiatives"
          key={search}
          initialValue={search}
          placeholder="Search initiatives"
        />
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
      <PageHeader.Root>
        <PageHeader.Title>
          <ViewHeading
            titleDropdown
            label="Initiatives"
            basePath="/initiatives"
            resource="initiatives.status"
            initialPreference={preference}
            value={activeViewId}
            sections={sections}
          />
          <p className="sr-only">
            Strategic outcomes that group Projects, with progress and health
            rolled up.
          </p>
        </PageHeader.Title>
        <PageHeader.Actions actions={actions} />
        <PageHeader.Controls>
          {controls}
          {chipRow}
        </PageHeader.Controls>
      </PageHeader.Root>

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
          <Button
            type="submit"
            size="sm"
            disabled={pending || !viewName.trim()}
          >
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

'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import type {
  SavedView,
  ProjectViewFilter,
  Project,
} from '@876/projects/contracts'
import type { PortfolioProjectItem } from '@876/projects/project-reads'
import { formatDate } from '@/features/projects/format-date'
import {
  formatProjectHealth,
  formatProjectStatus,
} from '@/features/projects/status-badges'
import { personLabel, type PersonLabels } from '@/lib/people/display'
import { InlineSearchInput } from '@/design-system/forms/inline-search-input'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { Badge } from '@/design-system/primitives/badge'
import {
  projectHealthTone,
  projectStatusTone,
} from '@/features/projects/status-tones'
import { RecordTableRow } from '@/components/patterns/record-table-row'
import {
  DensityControl,
  useListDensity,
} from '@/components/patterns/density-control'
import {
  ActiveFilterChips,
  FilterField,
  ListFilterMenu,
  ListMenuButton,
  type ActiveFilterChip,
} from '@/components/patterns/list-filter-menu'
import { CheckCircleIcon, Plus } from '@/components/ui/icons'
import { Input } from '@/design-system/forms/input'
import { Button, buttonVariants } from '@/design-system/primitives/button'
import { NativeSelect } from '@/design-system/forms/native-select'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import {
  ViewHeading,
  type ViewHeadingSection,
} from '@/design-system/data/view-heading'
import type { DropdownAction } from '@/design-system/layout/floating-actions'

export type PortfolioColumnKey =
  | 'health'
  | 'status'
  | 'lead'
  | 'teams'
  | 'workProgress'
  | 'activeFailedRuns'
  | 'verification'
  | 'docs'
  | 'targetDate'
  | 'lastUpdate'

export type PortfolioGroupBy =
  'none' | 'status' | 'health' | 'lead' | 'team' | 'targetDate'

export type PortfolioLayout = 'list' | 'board'

export const PORTFOLIO_COLUMNS: readonly {
  key: PortfolioColumnKey
  label: string
}[] = [
  { key: 'health', label: 'Health' },
  { key: 'status', label: 'Status' },
  { key: 'lead', label: 'Lead' },
  { key: 'teams', label: 'Teams' },
  { key: 'workProgress', label: 'Work progress' },
  { key: 'activeFailedRuns', label: 'Runs (Active/Failed)' },
  { key: 'verification', label: 'Verification' },
  { key: 'docs', label: 'Docs' },
  { key: 'targetDate', label: 'Target date' },
  { key: 'lastUpdate', label: 'Last update' },
] as const

export const DEFAULT_PORTFOLIO_COLUMNS: PortfolioColumnKey[] = [
  'health',
  'status',
  'lead',
  'teams',
  'workProgress',
  'activeFailedRuns',
  'verification',
  'docs',
  'targetDate',
  'lastUpdate',
]

export type ProjectsPortfolioViewProps = {
  items: PortfolioProjectItem[]
  people: PersonLabels
  availableTeams: { id: string; key: string; name: string }[]
  availableCustomers: string[]
  savedViews: SavedView[]
  activeViewId: string
  appliedFilters: ProjectViewFilter
  initialLayout?: PortfolioLayout
  initialGroupBy?: PortfolioGroupBy
  initialColumns?: PortfolioColumnKey[]
  canEdit: boolean
}

export function groupPortfolioItems(
  items: PortfolioProjectItem[],
  groupBy: PortfolioGroupBy,
  people: PersonLabels
): Array<{ key: string; label: string; items: PortfolioProjectItem[] }> {
  if (groupBy === 'none') {
    return [{ key: 'all', label: 'All Projects', items }]
  }

  const buckets = new Map<
    string,
    { label: string; items: PortfolioProjectItem[] }
  >()

  function add(key: string, label: string, item: PortfolioProjectItem) {
    const existing = buckets.get(key)
    if (existing) {
      existing.items.push(item)
    } else {
      buckets.set(key, { label, items: [item] })
    }
  }

  for (const item of items) {
    const p = item.project
    switch (groupBy) {
      case 'status':
        add(p.status, formatProjectStatus(p.status as Project['status']), item)
        break
      case 'health':
        add(p.health, formatProjectHealth(p.health as Project['health']), item)
        break
      case 'lead': {
        const leadKey = p.leadUserId ?? 'unassigned'
        const leadName = personLabel(people, p.leadUserId, 'No lead')
        add(leadKey, leadName, item)
        break
      }
      case 'team': {
        const primaryTeam = item.teams[0]
        if (primaryTeam) {
          add(
            primaryTeam.teamId,
            `${primaryTeam.name} (${primaryTeam.key})`,
            item
          )
        } else {
          add('no-team', 'No team', item)
        }
        break
      }
      case 'targetDate': {
        if (!p.targetDate) {
          add('no-target', 'No target date', item)
        } else {
          const d = new Date(p.targetDate * 1000)
          const monthKey = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
          add(monthKey, monthKey, item)
        }
        break
      }
    }
  }

  return [...buckets.entries()].map(([key, val]) => ({
    key,
    label: val.label,
    items: val.items,
  }))
}

export function ProjectsPortfolioView({
  items,
  people,
  availableTeams,
  availableCustomers,
  savedViews,
  activeViewId,
  appliedFilters,
  initialLayout = 'list',
  initialGroupBy = 'none',
  initialColumns = DEFAULT_PORTFOLIO_COLUMNS,
  canEdit,
}: ProjectsPortfolioViewProps) {
  const router = useRouter()
  const searchParams = useSearchParams()

  const [layout, setLayout] = useState<PortfolioLayout>(initialLayout)
  const [groupBy, setGroupBy] = useState<PortfolioGroupBy>(initialGroupBy)
  const [visibleColumns, setVisibleColumns] =
    useState<PortfolioColumnKey[]>(initialColumns)
  const [density, setDensity] = useListDensity('projects-portfolio')
  const [searchText, setSearchText] = useState(appliedFilters.q ?? '')
  const committedQuery = useRef(appliedFilters.q ?? '')

  const [isCreatingView, setIsCreatingView] = useState(false)
  const [newViewName, setNewViewName] = useState('')
  const [newViewVisibility, setNewViewVisibility] = useState<
    'personal' | 'shared'
  >('personal')
  const [editingViewId, setEditingViewId] = useState<string | null>(null)
  const [renamedTitle, setRenamedTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function updateSearchParam(
    updates: Record<string, string | null>,
    options?: { replace?: boolean }
  ) {
    const params = new URLSearchParams(searchParams.toString())
    params.delete('view')
    for (const [k, v] of Object.entries(updates)) {
      if (v === null || v === '') {
        params.delete(k)
      } else {
        params.set(k, v)
      }
    }
    const qs = params.toString()
    const href = `/projects${qs ? `?${qs}` : ''}`
    if (options?.replace) {
      router.replace(href)
    } else {
      router.push(href)
    }
  }

  useEffect(() => {
    const trimmed = searchText.trim()
    if (trimmed === committedQuery.current) return
    const timer = setTimeout(() => {
      committedQuery.current = trimmed
      updateSearchParam({ q: trimmed || null }, { replace: true })
    }, 300)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText])

  function toggleColumn(col: PortfolioColumnKey) {
    setVisibleColumns((prev) =>
      prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]
    )
  }

  async function handleCreateSavedView(e: React.FormEvent) {
    e.preventDefault()
    if (!newViewName.trim()) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/saved-views', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjectType: 'project',
          scopeType: 'tenant',
          name: newViewName.trim(),
          visibility: newViewVisibility,
          filters: appliedFilters,
          display: {
            layout,
            groupBy,
            properties: visibleColumns,
          },
        }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error ?? 'Failed to save portfolio view')
      }
      const data = await res.json()
      setIsCreatingView(false)
      setNewViewName('')
      router.push(`/projects?view=${encodeURIComponent(data.data.id)}`)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleRenameView(viewId: string) {
    if (!renamedTitle.trim()) return
    setBusy(true)
    try {
      const res = await fetch(
        `/api/saved-views/${encodeURIComponent(viewId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: renamedTitle.trim() }),
        }
      )
      if (!res.ok) throw new Error('Failed to rename view')
      setEditingViewId(null)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleToggleVisibility(view: SavedView) {
    setBusy(true)
    try {
      const nextVis = view.visibility === 'shared' ? 'personal' : 'shared'
      const res = await fetch(
        `/api/saved-views/${encodeURIComponent(view.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ visibility: nextVis }),
        }
      )
      if (!res.ok) throw new Error('Failed to update visibility')
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleReorderView(viewId: string, newPosition: number) {
    setBusy(true)
    try {
      const res = await fetch(
        `/api/saved-views/${encodeURIComponent(viewId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ position: newPosition }),
        }
      )
      if (!res.ok) throw new Error('Failed to reorder view')
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleDeleteView(viewId: string) {
    setBusy(true)
    try {
      const res = await fetch(
        `/api/saved-views/${encodeURIComponent(viewId)}`,
        {
          method: 'DELETE',
        }
      )
      if (!res.ok) throw new Error('Failed to delete view')
      if (activeViewId === viewId) {
        router.push('/projects')
      }
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const effectiveGroupBy =
    layout === 'board' && groupBy === 'none' ? 'status' : groupBy
  const groups = groupPortfolioItems(items, effectiveGroupBy, people)
  const peopleEntries = Object.entries(people)

  const sections: ViewHeadingSection[] = [
    {
      label: 'DEFAULT VIEWS',
      views: [
        { value: 'active', label: 'Active', href: '/projects' },
        { value: 'all', label: 'All', href: '/projects?status=all' },
        {
          value: 'at-risk',
          label: 'Needs Attention',
          href: '/projects?status=all&health=at-risk,off-track',
        },
        {
          value: 'blocked',
          label: 'Blocked',
          href: '/projects?status=all&blocked=true',
        },
      ],
    },
    ...(savedViews.length > 0
      ? [
          {
            label: 'SAVED VIEWS',
            views: savedViews.map((view) => ({
              value: view.id,
              label: view.name,
              href: `/projects?view=${encodeURIComponent(view.id)}`,
            })),
          },
        ]
      : []),
  ]

  const activeSavedIdx = savedViews.findIndex((v) => v.id === activeViewId)
  const activeSavedView =
    activeSavedIdx >= 0 ? savedViews[activeSavedIdx] : undefined

  const dropdownActions: DropdownAction[] = []
  if (canEdit) {
    dropdownActions.push({
      label: 'Save view',
      onClick: () => {
        setIsCreatingView(true)
        setNewViewName('')
      },
    })
  }
  if (activeSavedView) {
    dropdownActions.push({
      label: 'Rename view',
      separator: dropdownActions.length > 0,
      onClick: () => {
        setRenamedTitle(activeSavedView.name)
        setEditingViewId(activeSavedView.id)
      },
    })
    if (activeSavedIdx > 0) {
      dropdownActions.push({
        label: 'Move left',
        onClick: () =>
          handleReorderView(activeSavedView.id, activeSavedIdx - 1),
      })
    }
    if (activeSavedIdx < savedViews.length - 1) {
      dropdownActions.push({
        label: 'Move right',
        onClick: () =>
          handleReorderView(activeSavedView.id, activeSavedIdx + 2),
      })
    }
    dropdownActions.push({
      label:
        activeSavedView.visibility === 'shared'
          ? 'Make personal'
          : 'Share with workspace',
      onClick: () => handleToggleVisibility(activeSavedView),
    })
    dropdownActions.push({
      label: 'Delete view',
      icon: 'delete',
      destructive: true,
      separator: true,
      onClick: () => handleDeleteView(activeSavedView.id),
    })
  }

  const STATUS_LABELS: Record<string, string> = {
    active: 'Active',
    all: 'All',
    planned: 'Planned',
    paused: 'Paused',
    completed: 'Completed',
    canceled: 'Canceled',
  }
  const HEALTH_LABELS: Record<string, string> = {
    'on-track': 'On track',
    'at-risk': 'At risk',
    'off-track': 'Off track',
    'no-signal': 'No signal',
    'at-risk,off-track': 'At risk, Off track',
  }

  const activeChips: ActiveFilterChip[] = []
  const statusVal = appliedFilters.status?.[0]
  if (statusVal && statusVal !== 'active' && statusVal !== 'all') {
    activeChips.push({
      id: 'status',
      field: 'Status',
      value: STATUS_LABELS[statusVal] ?? statusVal,
      onRemove: () => updateSearchParam({ status: null }),
      removeLabel: 'Remove status filter',
    })
  }
  const healthVal = appliedFilters.health?.join(',')
  if (healthVal) {
    activeChips.push({
      id: 'health',
      field: 'Health',
      value: HEALTH_LABELS[healthVal] ?? healthVal,
      onRemove: () => updateSearchParam({ health: null }),
      removeLabel: 'Remove health filter',
    })
  }
  const leadVal = appliedFilters.leadUserId?.[0]
  if (leadVal) {
    activeChips.push({
      id: 'lead',
      field: 'Lead',
      value: people[leadVal] ?? leadVal,
      onRemove: () => updateSearchParam({ lead: null }),
      removeLabel: 'Remove lead filter',
    })
  }
  const teamVal = appliedFilters.teamId?.[0]
  if (teamVal) {
    const team = availableTeams.find((t) => t.id === teamVal)
    activeChips.push({
      id: 'team',
      field: 'Team',
      value: team ? `${team.name} (${team.key})` : teamVal,
      onRemove: () => updateSearchParam({ team: null }),
      removeLabel: 'Remove team filter',
    })
  }
  const memberVal = appliedFilters.memberUserId?.[0]
  if (memberVal) {
    activeChips.push({
      id: 'member',
      field: 'Member',
      value: people[memberVal] ?? memberVal,
      onRemove: () => updateSearchParam({ member: null }),
      removeLabel: 'Remove member filter',
    })
  }
  const customerVal = appliedFilters.customerId?.[0]
  if (customerVal) {
    activeChips.push({
      id: 'customer',
      field: 'Client',
      value: customerVal,
      onRemove: () => updateSearchParam({ customer: null }),
      removeLabel: 'Remove client filter',
    })
  }
  if (appliedFilters.maxUpdateAgeDays !== undefined) {
    activeChips.push({
      id: 'maxUpdateAgeDays',
      field: 'Updated',
      value: `Last ${appliedFilters.maxUpdateAgeDays} days`,
      onRemove: () => updateSearchParam({ maxUpdateAgeDays: null }),
      removeLabel: 'Remove update age filter',
    })
  }

  const signalFilters = [
    {
      key: 'overdue',
      label: 'Overdue',
      active: appliedFilters.overdue === true,
    },
    {
      key: 'blocked',
      label: 'Blocked work',
      active: appliedFilters.blocked === true,
    },
    {
      key: 'activeRun',
      label: 'Active Run',
      active: appliedFilters.activeRun === true,
    },
    {
      key: 'failedRun',
      label: 'Failed Run',
      active: appliedFilters.failedRun === true,
    },
    {
      key: 'verificationPending',
      label: 'Pending Verification',
      active: appliedFilters.verificationPending === true,
    },
    {
      key: 'docsPending',
      label: 'Pending Docs',
      active: appliedFilters.docsPending === true,
    },
  ] as const

  for (const signal of signalFilters) {
    if (signal.active) {
      activeChips.push({
        id: signal.key,
        value: signal.label,
        onRemove: () => updateSearchParam({ [signal.key]: null }),
        removeLabel: `Remove ${signal.label.toLowerCase()} filter`,
      })
    }
  }

  function clearAllFilters() {
    updateSearchParam({
      status: null,
      health: null,
      lead: null,
      team: null,
      member: null,
      customer: null,
      maxUpdateAgeDays: null,
      overdue: null,
      blocked: null,
      activeRun: null,
      failedRun: null,
      verificationPending: null,
      docsPending: null,
    })
  }

  return (
    <div className="flex flex-col" data-slot="projects-portfolio">
      <ResourceToolbar
        titleView={
          <ViewHeading
            label="Projects"
            basePath="/projects"
            defaultValue="active"
            value={activeViewId}
            sections={sections}
          />
        }
        search={
          <InlineSearchInput
            id="portfolio-q"
            value={searchText}
            onChange={(next) => setSearchText(next)}
            placeholder="Search projects"
            ariaLabel="Search projects"
            className="w-full md:w-56"
          />
        }
        controls={
          <>
            <ListFilterMenu
              label="Filter"
              activeCount={activeChips.length}
              onClear={activeChips.length > 0 ? clearAllFilters : undefined}
              contentClassName="w-[min(24rem,calc(100vw-2rem))]"
            >
              <FilterField label="Status" htmlFor="portfolio-status">
                <NativeSelect
                  id="portfolio-status"
                  aria-label="Status"
                  value={appliedFilters.status?.[0] ?? 'active'}
                  onChange={(e) =>
                    updateSearchParam({
                      status:
                        e.target.value === 'active' ? null : e.target.value,
                    })
                  }
                  className="w-full"
                >
                  <option value="active">Active</option>
                  <option value="all">All</option>
                  <option value="planned">Planned</option>
                  <option value="paused">Paused</option>
                  <option value="completed">Completed</option>
                  <option value="canceled">Canceled</option>
                </NativeSelect>
              </FilterField>

              <FilterField label="Health" htmlFor="portfolio-health">
                <NativeSelect
                  id="portfolio-health"
                  aria-label="Health"
                  value={appliedFilters.health?.join(',') ?? ''}
                  onChange={(e) =>
                    updateSearchParam({ health: e.target.value || null })
                  }
                  className="w-full"
                >
                  <option value="">Any health</option>
                  <option value="on-track">On track</option>
                  <option value="at-risk">At risk</option>
                  <option value="off-track">Off track</option>
                  <option value="no-signal">No signal</option>
                </NativeSelect>
              </FilterField>

              <FilterField label="Lead" htmlFor="portfolio-lead">
                <NativeSelect
                  id="portfolio-lead"
                  aria-label="Lead"
                  value={appliedFilters.leadUserId?.[0] ?? ''}
                  onChange={(e) =>
                    updateSearchParam({ lead: e.target.value || null })
                  }
                  className="w-full"
                >
                  <option value="">All leads</option>
                  {peopleEntries.map(([uid, label]) => (
                    <option key={uid} value={uid}>
                      {label}
                    </option>
                  ))}
                </NativeSelect>
              </FilterField>

              <FilterField label="Team" htmlFor="portfolio-team">
                <NativeSelect
                  id="portfolio-team"
                  aria-label="Team"
                  value={appliedFilters.teamId?.[0] ?? ''}
                  onChange={(e) =>
                    updateSearchParam({ team: e.target.value || null })
                  }
                  className="w-full"
                >
                  <option value="">All teams</option>
                  {availableTeams.map((team) => (
                    <option key={team.id} value={team.id}>
                      {team.name} ({team.key})
                    </option>
                  ))}
                </NativeSelect>
              </FilterField>

              <FilterField label="Member" htmlFor="portfolio-member">
                <NativeSelect
                  id="portfolio-member"
                  aria-label="Member"
                  value={appliedFilters.memberUserId?.[0] ?? ''}
                  onChange={(e) =>
                    updateSearchParam({ member: e.target.value || null })
                  }
                  className="w-full"
                >
                  <option value="">Anyone</option>
                  {peopleEntries.map(([uid, label]) => (
                    <option key={uid} value={uid}>
                      {label}
                    </option>
                  ))}
                </NativeSelect>
              </FilterField>

              {availableCustomers.length > 0 ? (
                <FilterField label="Client" htmlFor="portfolio-customer">
                  <NativeSelect
                    id="portfolio-customer"
                    aria-label="Client"
                    value={appliedFilters.customerId?.[0] ?? ''}
                    onChange={(e) =>
                      updateSearchParam({ customer: e.target.value || null })
                    }
                    className="w-full"
                  >
                    <option value="">All clients</option>
                    {availableCustomers.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </NativeSelect>
                </FilterField>
              ) : null}

              <FilterField label="Updated within" htmlFor="portfolio-update-age">
                <NativeSelect
                  id="portfolio-update-age"
                  aria-label="Updated within"
                  value={
                    appliedFilters.maxUpdateAgeDays !== undefined
                      ? String(appliedFilters.maxUpdateAgeDays)
                      : ''
                  }
                  onChange={(e) =>
                    updateSearchParam({
                      maxUpdateAgeDays: e.target.value || null,
                    })
                  }
                  className="w-full"
                >
                  <option value="">Any time</option>
                  <option value="7">Last 7 days</option>
                  <option value="14">Last 14 days</option>
                  <option value="30">Last 30 days</option>
                </NativeSelect>
              </FilterField>

              <fieldset className="border-line space-y-1.5 border-t pt-3">
                <legend className="text-fg-muted text-caption mb-1 font-medium">
                  Signals
                </legend>
                {signalFilters.map((signal) => (
                  <label
                    key={signal.key}
                    className="text-fg text-small flex cursor-pointer items-center gap-2 py-0.5"
                  >
                    <input
                      type="checkbox"
                      checked={signal.active}
                      onChange={() =>
                        updateSearchParam({
                          [signal.key]: signal.active ? null : 'true',
                        })
                      }
                      className="accent-primary size-4 rounded"
                    />
                    <span>{signal.label}</span>
                  </label>
                ))}
              </fieldset>
            </ListFilterMenu>

            <ListMenuButton label="Display" contentClassName="w-72">
              <div className="flex flex-col gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <span className="text-fg-muted text-caption font-medium">
                    Layout
                  </span>
                  <div
                    role="group"
                    aria-label="Portfolio layout"
                    className="ds-segmented w-fit"
                  >
                    <button
                      type="button"
                      aria-pressed={layout === 'list'}
                      onClick={() => setLayout('list')}
                      className="ds-segment"
                    >
                      List
                    </button>
                    <button
                      type="button"
                      aria-pressed={layout === 'board'}
                      onClick={() => setLayout('board')}
                      className="ds-segment"
                    >
                      Board
                    </button>
                  </div>
                </div>

                <FilterField label="Group by" htmlFor="portfolio-group-by">
                  <NativeSelect
                    id="portfolio-group-by"
                    aria-label="Group by"
                    value={groupBy}
                    onChange={(e) =>
                      setGroupBy(e.target.value as PortfolioGroupBy)
                    }
                    className="w-full"
                  >
                    <option value="none">None</option>
                    <option value="status">Status</option>
                    <option value="health">Health</option>
                    <option value="lead">Lead</option>
                    <option value="team">Team</option>
                    <option value="targetDate">Target date</option>
                  </NativeSelect>
                </FilterField>

                {layout === 'list' ? (
                  <div className="flex flex-col gap-1.5">
                    <span className="text-fg-muted text-caption font-medium">
                      Density
                    </span>
                    <DensityControl value={density} onChange={setDensity} />
                  </div>
                ) : null}

                <fieldset
                  aria-label="Visible portfolio columns"
                  className="border-line space-y-1.5 border-t pt-3"
                >
                  <legend className="text-fg-muted text-caption mb-1 font-medium">
                    Columns ({visibleColumns.length})
                  </legend>
                  {PORTFOLIO_COLUMNS.map((col) => {
                    const checked = visibleColumns.includes(col.key)
                    return (
                      <label
                        key={col.key}
                        className="text-fg text-small flex cursor-pointer items-center gap-2 py-0.5"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleColumn(col.key)}
                          className="accent-primary size-4 rounded"
                        />
                        <span>{col.label}</span>
                      </label>
                    )
                  })}
                </fieldset>
              </div>
            </ListMenuButton>
          </>
        }
        primaryLabel="New project"
        primaryHref="/projects/new"
        dropdownActions={dropdownActions}
        filters={
          activeChips.length > 0 ? (
            <ActiveFilterChips
              chips={activeChips}
              onClearAll={clearAllFilters}
            />
          ) : undefined
        }
      />

      {editingViewId ? (
        <div className="border-line bg-card mb-4 flex flex-wrap items-center gap-2 rounded-xl border p-3">
          <Input
            aria-label="Rename saved view"
            value={renamedTitle}
            onChange={(e) => setRenamedTitle(e.target.value)}
            className="w-56"
            autoFocus
          />
          <Button
            size="sm"
            onClick={() => handleRenameView(editingViewId)}
            disabled={busy || !renamedTitle.trim()}
            aria-label="Confirm rename"
          >
            <CheckCircleIcon className="size-3.5" />
            Save
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setEditingViewId(null)}
          >
            Cancel
          </Button>
          {error ? <span className="text-bad-fg text-xs">{error}</span> : null}
        </div>
      ) : null}

      {isCreatingView ? (
        <form
          onSubmit={handleCreateSavedView}
          className="border-line bg-card mb-4 flex flex-wrap items-end gap-3 rounded-xl border p-4"
        >
          <div className="flex flex-col gap-1">
            <label
              htmlFor="portfolio-view-name"
              className="text-caption text-fg-muted"
            >
              View Name
            </label>
            <Input
              id="portfolio-view-name"
              placeholder="e.g. Q4 At-risk deliveries"
              value={newViewName}
              onChange={(e) => setNewViewName(e.target.value)}
              className="w-56"
              autoFocus
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="portfolio-view-vis"
              className="text-caption text-fg-muted"
            >
              Visibility
            </label>
            <NativeSelect
              id="portfolio-view-vis"
              value={newViewVisibility}
              onChange={(e) =>
                setNewViewVisibility(e.target.value as 'personal' | 'shared')
              }
            >
              <option value="personal">Personal (only me)</option>
              <option value="shared">Shared (workspace)</option>
            </NativeSelect>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="submit"
              size="sm"
              disabled={busy || !newViewName.trim()}
            >
              Save
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setIsCreatingView(false)}
            >
              Cancel
            </Button>
          </div>
          {error ? <span className="text-bad-fg text-xs">{error}</span> : null}
        </form>
      ) : null}

      {/* Portfolio Content: List or Board */}
      {items.length === 0 ? (
        <Card className="gap-0 py-0">
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No projects yet</EmptyTitle>
              <EmptyDescription>
                Create a project or adjust your portfolio filters to see
                matching projects.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              {
                <Link
                  href={'/projects/new'}
                  className={buttonVariants({ size: 'sm' })}
                >
                  <Plus aria-hidden="true" />
                  New project
                </Link>
              }
            </EmptyContent>
          </Empty>
        </Card>
      ) : layout === 'board' ? (
        <div
          data-slot="portfolio-board"
          className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
        >
          {groups.map((group) => (
            <section
              key={group.key}
              aria-label={group.label}
              className="border-line bg-raised flex flex-col gap-3 rounded-xl border p-3"
            >
              <header className="flex items-center justify-between px-1">
                <h3 className="text-fg text-small font-semibold">
                  {group.label}
                </h3>
                <span className="text-fg-muted text-caption tabular-nums">
                  {group.items.length}
                </span>
              </header>
              <div className="flex flex-col gap-2.5">
                {group.items.map((item) => (
                  <PortfolioBoardCard
                    key={item.project.id}
                    item={item}
                    people={people}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((group) => {
            const uniqueStatuses = new Set(
              group.items.map((item) => item.project.status)
            )
            const uniqueHealths = new Set(
              group.items.map((item) => item.project.health)
            )
            const foldStatus =
              group.items.length >= 2 && uniqueStatuses.size === 1
            const foldHealth =
              group.items.length >= 2 && uniqueHealths.size === 1
            const effectiveColumns = visibleColumns.filter(
              (col) =>
                !(col === 'status' && foldStatus) &&
                !(col === 'health' && foldHealth)
            )
            const metaNotes = [
              `${group.items.length} ${group.items.length === 1 ? 'project' : 'projects'}`,
              foldStatus && group.items[0]
                ? `All ${formatProjectStatus(group.items[0].project.status as Project['status'])}`
                : null,
              foldHealth && group.items[0]
                ? `All ${formatProjectHealth(group.items[0].project.health as Project['health'])}`
                : null,
            ]
              .filter(Boolean)
              .join(' · ')

            return (
              <Card key={group.key} aria-label={group.label}>
                <CardHeader>
                  {effectiveGroupBy !== 'none' ? (
                    <CardTitle>{group.label}</CardTitle>
                  ) : null}
                  <CardDescription>{metaNotes}</CardDescription>
                </CardHeader>
                <CardContent className="px-0">
                  <Table density={density}>
                    <TableCaption className="sr-only">
                      {group.label}
                    </TableCaption>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Project</TableHead>
                        {PORTFOLIO_COLUMNS.filter((c) =>
                          effectiveColumns.includes(c.key)
                        ).map((c) => (
                          <TableHead key={c.key}>{c.label}</TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {group.items.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={1 + effectiveColumns.length}
                            className="py-8"
                          >
                            <Empty>
                              <EmptyHeader>
                                <EmptyTitle>
                                  No projects in this group
                                </EmptyTitle>
                                <EmptyDescription>
                                  No projects match this bucket.
                                </EmptyDescription>
                              </EmptyHeader>
                            </Empty>
                          </TableCell>
                        </TableRow>
                      ) : (
                        group.items.map((item) => (
                          <PortfolioTableRow
                            key={item.project.id}
                            item={item}
                            people={people}
                            visibleColumns={effectiveColumns}
                          />
                        ))
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}

function PortfolioTableRow({
  item,
  people,
  visibleColumns,
}: {
  item: PortfolioProjectItem
  people: PersonLabels
  visibleColumns: PortfolioColumnKey[]
}) {
  const { project, teams, progress, blockedIssueCount, lastUpdateAt } = item
  const href = `/projects/${project.id}`
  const verPending =
    progress.verification.pending + progress.verification.failed

  const isHealthException =
    project.health === 'at-risk' || project.health === 'off-track'
  const isStatusNormal = project.status === 'active'
  const statusTone = projectStatusTone(project.status as Project['status'])

  return (
    <RecordTableRow href={href}>
      <TableCell className="max-w-0 min-w-56">
        <div className="flex items-center gap-2">
          <Link
            href={href}
            className="text-fg text-body focus-visible:outline-info block min-w-0 truncate rounded-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {project.name}
          </Link>
          {blockedIssueCount > 0 && (
            <span className="text-bad-fg text-caption font-medium">
              {blockedIssueCount} blocked
            </span>
          )}
        </div>
        <span className="ds-cell-meta truncate">
          {project.description
            ? `${project.key} · ${project.description}`
            : project.key}
        </span>
      </TableCell>

      {visibleColumns.includes('health') && (
        <TableCell>
          {isHealthException ? (
            <Badge
              tone={projectHealthTone(project.health as Project['health'])}
            >
              {formatProjectHealth(project.health as Project['health'])}
            </Badge>
          ) : (
            <span className="text-fg-muted text-xs">
              {formatProjectHealth(project.health as Project['health'])}
            </span>
          )}
        </TableCell>
      )}

      {visibleColumns.includes('status') && (
        <TableCell>
          {isStatusNormal ? (
            <span className="text-fg-muted text-xs">
              {formatProjectStatus(project.status as Project['status'])}
            </span>
          ) : (
            <Badge
              className={statusTone === 'positive' ? 'max-md:hidden' : undefined}
              variant={isHealthException ? 'dot' : 'pill'}
              tone={statusTone}
            >
              {formatProjectStatus(project.status as Project['status'])}
            </Badge>
          )}
        </TableCell>
      )}

      {visibleColumns.includes('lead') && (
        <TableCell
          className={project.leadUserId ? 'text-fg-body' : 'text-fg-muted'}
        >
          {personLabel(people, project.leadUserId, 'No lead')}
        </TableCell>
      )}

      {visibleColumns.includes('teams') && (
        <TableCell>
          {teams.length === 0 ? (
            <span className="text-fg-muted text-xs">—</span>
          ) : (
            <div className="flex flex-wrap gap-1">
              {teams.slice(0, 2).map((t) => (
                <span
                  key={t.teamId}
                  className="border-line bg-filled text-fg-muted rounded-xs border px-1.5 py-0.5 text-xs"
                >
                  {t.key}
                </span>
              ))}
              {teams.length > 2 && (
                <span className="text-fg-muted text-xs">
                  +{teams.length - 2}
                </span>
              )}
            </div>
          )}
        </TableCell>
      )}

      {visibleColumns.includes('workProgress') && (
        <TableCell className="text-right text-xs tabular-nums">
          <span className="text-fg font-medium">
            {progress.work.completed}/{progress.work.total}
          </span>
          {progress.work.countRatio !== null && (
            <span className="text-fg-muted ml-1">
              ({Math.round(progress.work.countRatio * 100)}%)
            </span>
          )}
        </TableCell>
      )}

      {visibleColumns.includes('activeFailedRuns') && (
        <TableCell className="text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-fg-body">{progress.runs.active} active</span>
            {progress.runs.failed > 0 && (
              <span className="text-bad-fg font-medium">
                {progress.runs.failed} failed
              </span>
            )}
          </div>
        </TableCell>
      )}

      {visibleColumns.includes('verification') && (
        <TableCell className="text-xs">
          {progress.verification.failed > 0 ? (
            <span className="text-bad-fg font-medium">
              {progress.verification.failed} failed
            </span>
          ) : verPending > 0 ? (
            <span className="text-amber-fg font-medium">
              {progress.verification.pending} pending
            </span>
          ) : (
            <span className="text-fg-muted">
              {progress.verification.verified} verified
            </span>
          )}
        </TableCell>
      )}

      {visibleColumns.includes('docs') && (
        <TableCell className="text-xs">
          {progress.documentation.pending > 0 ? (
            <span className="text-amber-fg font-medium">
              {progress.documentation.pending} pending
            </span>
          ) : (
            <span className="text-fg-muted">
              {progress.documentation.current} current
            </span>
          )}
        </TableCell>
      )}

      {visibleColumns.includes('targetDate') && (
        <TableCell className="text-fg-body text-right text-xs tabular-nums">
          {project.targetDate ? formatDate(project.targetDate) : '—'}
        </TableCell>
      )}

      {visibleColumns.includes('lastUpdate') && (
        <TableCell className="text-fg-muted text-right text-xs tabular-nums">
          {lastUpdateAt ? formatDate(lastUpdateAt) : 'No updates'}
        </TableCell>
      )}
    </RecordTableRow>
  )
}

function PortfolioBoardCard({
  item,
  people,
}: {
  item: PortfolioProjectItem
  people: PersonLabels
}) {
  const { project, teams, progress, blockedIssueCount } = item
  const isHealthException =
    project.health === 'at-risk' || project.health === 'off-track'
  const isStatusNormal = project.status === 'active'
  return (
    <Card className="flex flex-col gap-2.5 p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link
            href={`/projects/${project.id}`}
            className="text-fg hover:text-info block truncate text-sm font-semibold hover:underline"
          >
            {project.name}
          </Link>
          <span className="text-fg-muted font-mono text-xs">{project.key}</span>
        </div>
        {isHealthException ? (
          <Badge tone={projectHealthTone(project.health as Project['health'])}>
            {formatProjectHealth(project.health as Project['health'])}
          </Badge>
        ) : !isStatusNormal ? (
          <Badge tone={projectStatusTone(project.status as Project['status'])}>
            {formatProjectStatus(project.status as Project['status'])}
          </Badge>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        {isHealthException && !isStatusNormal && (
          <span className="text-fg-muted">
            {formatProjectStatus(project.status as Project['status'])}
          </span>
        )}
        {blockedIssueCount > 0 && (
          <span className="text-bad-fg font-medium">
            {blockedIssueCount} blocked
          </span>
        )}
        {teams.map((t) => (
          <span key={t.teamId} className="text-fg-muted font-mono text-[11px]">
            {t.key}
          </span>
        ))}
      </div>

      <div className="border-line text-fg-muted flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-xs">
        <span>
          Work: {progress.work.completed}/{progress.work.total}
        </span>
        <span>
          Runs: {progress.runs.active} active
          {progress.runs.failed > 0 ? ` · ${progress.runs.failed} failed` : ''}
        </span>
      </div>

      <div className="text-fg-muted flex items-center justify-between text-[11px]">
        <span>{personLabel(people, project.leadUserId, 'No lead')}</span>
        <span>
          {project.targetDate ? formatDate(project.targetDate) : 'No target'}
        </span>
      </div>
    </Card>
  )
}

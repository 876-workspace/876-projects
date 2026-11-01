'use client'

import { useState } from 'react'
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
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuPortal,
} from '@/components/ui/components/dropdown-menu'
import {
  ProjectsMenuContent,
  ProjectsMenuItem,
} from '@/design-system/primitives/projects-menu'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsTableRow } from '@/design-system/data/projects-table-row'
import { StatusChip } from '@/design-system/data/status-dot'
import {
  projectHealthTone,
  projectStatusTone,
} from '@/design-system/data/status-tones'
import {
  CheckCircleIcon,
  Globe,
  Lock,
  MoreHorizontalIcon,
  Plus,
} from '@/components/ui/icons'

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
  const [showColumnPicker, setShowColumnPicker] = useState(false)

  const [isCreatingView, setIsCreatingView] = useState(false)
  const [newViewName, setNewViewName] = useState('')
  const [newViewVisibility, setNewViewVisibility] = useState<
    'personal' | 'shared'
  >('personal')
  const [editingViewId, setEditingViewId] = useState<string | null>(null)
  const [renamedTitle, setRenamedTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function updateSearchParam(updates: Record<string, string | null>) {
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
    router.push(`/projects${qs ? `?${qs}` : ''}`)
  }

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

  return (
    <div className="flex flex-col gap-5" data-slot="projects-portfolio">
      {/* SavedView Tab Rail */}
      <div className="border-line flex flex-wrap items-center justify-between gap-2 border-b pb-1">
        <nav
          aria-label="Project portfolio views"
          className="flex flex-wrap items-center gap-1"
        >
          <Link
            href="/projects"
            aria-current={activeViewId === 'active' ? 'page' : undefined}
            className={`inline-flex min-h-[44px] items-center rounded-sm px-3.5 py-2 text-sm font-medium transition-colors ${
              activeViewId === 'active'
                ? 'border-info bg-surface text-fg border-b-2 font-semibold shadow-xs'
                : 'text-fg-muted hover:bg-surface-2 hover:text-fg'
            }`}
          >
            Active
          </Link>
          <Link
            href="/projects?status=all"
            aria-current={activeViewId === 'all' ? 'page' : undefined}
            className={`inline-flex min-h-[44px] items-center rounded-sm px-3.5 py-2 text-sm font-medium transition-colors ${
              activeViewId === 'all'
                ? 'border-info bg-surface text-fg border-b-2 font-semibold shadow-xs'
                : 'text-fg-muted hover:bg-surface-2 hover:text-fg'
            }`}
          >
            All
          </Link>
          <Link
            href="/projects?status=all&health=at-risk,off-track"
            aria-current={activeViewId === 'at-risk' ? 'page' : undefined}
            className={`inline-flex min-h-[44px] items-center rounded-sm px-3.5 py-2 text-sm font-medium transition-colors ${
              activeViewId === 'at-risk'
                ? 'border-info bg-surface text-fg border-b-2 font-semibold shadow-xs'
                : 'text-fg-muted hover:bg-surface-2 hover:text-fg'
            }`}
          >
            Needs Attention
          </Link>
          <Link
            href="/projects?status=all&blocked=true"
            aria-current={activeViewId === 'blocked' ? 'page' : undefined}
            className={`inline-flex min-h-[44px] items-center rounded-sm px-3.5 py-2 text-sm font-medium transition-colors ${
              activeViewId === 'blocked'
                ? 'border-info bg-surface text-fg border-b-2 font-semibold shadow-xs'
                : 'text-fg-muted hover:bg-surface-2 hover:text-fg'
            }`}
          >
            Blocked
          </Link>

          {savedViews.map((view, idx) => {
            const isActive = activeViewId === view.id
            const isEditing = editingViewId === view.id

            if (isEditing) {
              return (
                <div
                  key={view.id}
                  className="inline-flex min-h-[44px] items-center gap-1.5 px-2"
                >
                  <ProjectsInput
                    value={renamedTitle}
                    onChange={(e) => setRenamedTitle(e.target.value)}
                    className="h-9 w-36 text-xs"
                    autoFocus
                  />
                  <ProjectsButton
                    size="sm"
                    onClick={() => handleRenameView(view.id)}
                    disabled={busy}
                    aria-label="Confirm rename"
                  >
                    <CheckCircleIcon className="size-3.5" />
                  </ProjectsButton>
                  <ProjectsButton
                    size="sm"
                    variant="ghost"
                    onClick={() => setEditingViewId(null)}
                  >
                    Cancel
                  </ProjectsButton>
                </div>
              )
            }

            return (
              <div
                key={view.id}
                className={`inline-flex min-h-[44px] items-center gap-1 rounded-sm px-3 py-1 text-sm font-medium transition-colors ${
                  isActive
                    ? 'border-info bg-surface text-fg border-b-2 font-semibold shadow-xs'
                    : 'text-fg-muted hover:bg-surface-2 hover:text-fg'
                }`}
              >
                <Link
                  href={`/projects?view=${encodeURIComponent(view.id)}`}
                  aria-current={isActive ? 'page' : undefined}
                  className="inline-flex items-center gap-1.5"
                >
                  {view.visibility === 'shared' ? (
                    <Globe
                      className="text-fg-muted size-3"
                      aria-label="Shared view"
                    />
                  ) : (
                    <Lock
                      className="text-fg-muted size-3"
                      aria-label="Personal view"
                    />
                  )}
                  <span>{view.name}</span>
                </Link>

                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger
                    aria-label={`Actions for view ${view.name}`}
                    className="focus-visible:outline-info text-fg-muted hover:text-fg inline-flex size-8 items-center justify-center rounded-sm focus-visible:outline-2"
                  >
                    <MoreHorizontalIcon className="size-4" />
                  </DropdownMenuTrigger>
                  <DropdownMenuPortal>
                    <ProjectsMenuContent align="end">
                      <ProjectsMenuItem
                        onClick={() => {
                          setRenamedTitle(view.name)
                          setEditingViewId(view.id)
                        }}
                      >
                        Rename
                      </ProjectsMenuItem>
                      {idx > 0 && (
                        <ProjectsMenuItem
                          onClick={() => handleReorderView(view.id, idx - 1)}
                        >
                          Move left
                        </ProjectsMenuItem>
                      )}
                      {idx < savedViews.length - 1 && (
                        <ProjectsMenuItem
                          onClick={() => handleReorderView(view.id, idx + 2)}
                        >
                          Move right
                        </ProjectsMenuItem>
                      )}
                      <ProjectsMenuItem
                        onClick={() => handleToggleVisibility(view)}
                      >
                        {view.visibility === 'shared'
                          ? 'Make personal'
                          : 'Share with workspace'}
                      </ProjectsMenuItem>
                      <ProjectsMenuItem
                        className="text-danger focus:text-danger"
                        onClick={() => handleDeleteView(view.id)}
                      >
                        Delete view
                      </ProjectsMenuItem>
                    </ProjectsMenuContent>
                  </DropdownMenuPortal>
                </DropdownMenu>
              </div>
            )
          })}
        </nav>

        {canEdit && !isCreatingView && (
          <ProjectsButton
            size="sm"
            variant="ghost"
            onClick={() => {
              setIsCreatingView(true)
              setNewViewName('')
            }}
            className="min-h-[44px]"
          >
            <Plus className="size-3.5" />
            Save view
          </ProjectsButton>
        )}
      </div>

      {isCreatingView && (
        <form
          onSubmit={handleCreateSavedView}
          className="border-line bg-surface flex flex-wrap items-center gap-3 rounded-md border p-3"
        >
          <div className="flex flex-col gap-1">
            <label
              htmlFor="portfolio-view-name"
              className="text-caption text-fg-muted"
            >
              View Name
            </label>
            <ProjectsInput
              id="portfolio-view-name"
              placeholder="e.g. Q4 At-risk deliveries"
              value={newViewName}
              onChange={(e) => setNewViewName(e.target.value)}
              className="h-9 w-56"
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
            <select
              id="portfolio-view-vis"
              value={newViewVisibility}
              onChange={(e) =>
                setNewViewVisibility(e.target.value as 'personal' | 'shared')
              }
              className="border-line bg-surface text-fg min-h-[44px] rounded-sm border px-2 text-sm"
            >
              <option value="personal">Personal (only me)</option>
              <option value="shared">Shared (workspace)</option>
            </select>
          </div>
          <div className="flex items-end gap-2 pt-5">
            <ProjectsButton
              type="submit"
              size="sm"
              disabled={busy || !newViewName.trim()}
              className="min-h-[44px]"
            >
              Save
            </ProjectsButton>
            <ProjectsButton
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setIsCreatingView(false)}
              className="min-h-[44px]"
            >
              Cancel
            </ProjectsButton>
          </div>
          {error && <span className="text-danger text-xs">{error}</span>}
        </form>
      )}

      {/* Portfolio Filter & Display Controls */}
      <div className="border-line bg-surface flex flex-col gap-3 rounded-lg border p-3">
        <div className="flex flex-wrap items-end gap-3">
          {/* Search */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="portfolio-q"
              className="text-caption text-fg-muted font-medium"
            >
              Search
            </label>
            <input
              id="portfolio-q"
              type="search"
              defaultValue={appliedFilters.q ?? ''}
              placeholder="Filter by name or key…"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  updateSearchParam({
                    q:
                      (e.currentTarget as HTMLInputElement).value.trim() ||
                      null,
                  })
                }
              }}
              onBlur={(e) => {
                const next = e.currentTarget.value.trim()
                if (next !== (appliedFilters.q ?? '')) {
                  updateSearchParam({ q: next || null })
                }
              }}
              className="border-line bg-surface text-fg min-h-[44px] w-44 rounded-sm border px-2.5 text-xs"
            />
          </div>

          {/* Status */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="portfolio-status"
              className="text-caption text-fg-muted font-medium"
            >
              Status
            </label>
            <select
              id="portfolio-status"
              value={appliedFilters.status?.[0] ?? 'active'}
              onChange={(e) =>
                updateSearchParam({
                  status: e.target.value === 'active' ? null : e.target.value,
                })
              }
              className="border-line bg-surface text-fg min-h-[44px] rounded-sm border px-2.5 text-xs"
            >
              <option value="active">Active</option>
              <option value="all">All statuses</option>
              <option value="planned">Planned</option>
              <option value="paused">Paused</option>
              <option value="completed">Completed</option>
              <option value="canceled">Canceled</option>
            </select>
          </div>

          {/* Health */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="portfolio-health"
              className="text-caption text-fg-muted font-medium"
            >
              Health
            </label>
            <select
              id="portfolio-health"
              value={appliedFilters.health?.join(',') ?? ''}
              onChange={(e) =>
                updateSearchParam({ health: e.target.value || null })
              }
              className="border-line bg-surface text-fg min-h-[44px] rounded-sm border px-2.5 text-xs"
            >
              <option value="">Any health</option>
              <option value="on-track">On track</option>
              <option value="at-risk">At risk</option>
              <option value="off-track">Off track</option>
              <option value="no-signal">No signal</option>
            </select>
          </div>

          {/* Lead */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="portfolio-lead"
              className="text-caption text-fg-muted font-medium"
            >
              Lead
            </label>
            <select
              id="portfolio-lead"
              value={appliedFilters.leadUserId?.[0] ?? ''}
              onChange={(e) =>
                updateSearchParam({ lead: e.target.value || null })
              }
              className="border-line bg-surface text-fg min-h-[44px] rounded-sm border px-2.5 text-xs"
            >
              <option value="">All leads</option>
              {peopleEntries.map(([uid, label]) => (
                <option key={uid} value={uid}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {/* Participating Team */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="portfolio-team"
              className="text-caption text-fg-muted font-medium"
            >
              Team
            </label>
            <select
              id="portfolio-team"
              value={appliedFilters.teamId?.[0] ?? ''}
              onChange={(e) =>
                updateSearchParam({ team: e.target.value || null })
              }
              className="border-line bg-surface text-fg min-h-[44px] rounded-sm border px-2.5 text-xs"
            >
              <option value="">All teams</option>
              {availableTeams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name} ({team.key})
                </option>
              ))}
            </select>
          </div>

          {/* Collaborator / Member */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="portfolio-member"
              className="text-caption text-fg-muted font-medium"
            >
              Member
            </label>
            <select
              id="portfolio-member"
              value={appliedFilters.memberUserId?.[0] ?? ''}
              onChange={(e) =>
                updateSearchParam({ member: e.target.value || null })
              }
              className="border-line bg-surface text-fg min-h-[44px] rounded-sm border px-2.5 text-xs"
            >
              <option value="">Anyone</option>
              {peopleEntries.map(([uid, label]) => (
                <option key={uid} value={uid}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {/* Client / Customer */}
          {availableCustomers.length > 0 && (
            <div className="flex flex-col gap-1">
              <label
                htmlFor="portfolio-customer"
                className="text-caption text-fg-muted font-medium"
              >
                Client
              </label>
              <select
                id="portfolio-customer"
                value={appliedFilters.customerId?.[0] ?? ''}
                onChange={(e) =>
                  updateSearchParam({ customer: e.target.value || null })
                }
                className="border-line bg-surface text-fg min-h-[44px] rounded-sm border px-2.5 text-xs"
              >
                <option value="">All clients</option>
                {availableCustomers.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Latest update age */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="portfolio-update-age"
              className="text-caption text-fg-muted font-medium"
            >
              Updated within
            </label>
            <select
              id="portfolio-update-age"
              value={
                appliedFilters.maxUpdateAgeDays !== undefined
                  ? String(appliedFilters.maxUpdateAgeDays)
                  : ''
              }
              onChange={(e) =>
                updateSearchParam({ maxUpdateAgeDays: e.target.value || null })
              }
              className="border-line bg-surface text-fg min-h-[44px] rounded-sm border px-2.5 text-xs"
            >
              <option value="">Any time</option>
              <option value="7">Last 7 days</option>
              <option value="14">Last 14 days</option>
              <option value="30">Last 30 days</option>
            </select>
          </div>
        </div>

        {/* Signal filter chips + Layout & Grouping bar */}
        <div className="border-line flex flex-wrap items-center justify-between gap-3 border-t pt-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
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
            ].map((chip) => (
              <button
                key={chip.key}
                type="button"
                aria-pressed={chip.active}
                onClick={() =>
                  updateSearchParam({
                    [chip.key]: chip.active ? null : 'true',
                  })
                }
                className={`focus-visible:outline-info inline-flex min-h-[44px] items-center gap-1.5 rounded-sm border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 ${
                  chip.active
                    ? 'border-info bg-info/15 text-fg font-semibold'
                    : 'border-line bg-surface-2 text-fg-muted hover:text-fg'
                }`}
              >
                <span>{chip.label}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Group By */}
            <div className="flex items-center gap-1.5">
              <label
                htmlFor="portfolio-group-by"
                className="text-caption text-fg-muted font-medium"
              >
                Group by:
              </label>
              <select
                id="portfolio-group-by"
                value={groupBy}
                onChange={(e) => setGroupBy(e.target.value as PortfolioGroupBy)}
                className="border-line bg-surface text-fg min-h-[44px] rounded-sm border px-2 text-xs"
              >
                <option value="none">None</option>
                <option value="status">Status</option>
                <option value="health">Health</option>
                <option value="lead">Lead</option>
                <option value="team">Team</option>
                <option value="targetDate">Target date</option>
              </select>
            </div>

            {/* Layout switch */}
            <div
              role="group"
              aria-label="Portfolio layout"
              className="border-line bg-surface-2 inline-flex rounded-sm border p-0.5"
            >
              <button
                type="button"
                aria-pressed={layout === 'list'}
                onClick={() => setLayout('list')}
                className={`min-h-[44px] rounded-xs px-3 text-xs font-medium ${
                  layout === 'list'
                    ? 'bg-surface text-fg font-semibold shadow-xs'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                List
              </button>
              <button
                type="button"
                aria-pressed={layout === 'board'}
                onClick={() => setLayout('board')}
                className={`min-h-[44px] rounded-xs px-3 text-xs font-medium ${
                  layout === 'board'
                    ? 'bg-surface text-fg font-semibold shadow-xs'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                Board
              </button>
            </div>

            {/* Column configuration */}
            <button
              type="button"
              aria-expanded={showColumnPicker}
              onClick={() => setShowColumnPicker((v) => !v)}
              className="border-line bg-surface hover:bg-surface-2 text-fg min-h-[44px] rounded-sm border px-3 text-xs font-medium"
            >
              Columns ({visibleColumns.length})
            </button>
          </div>
        </div>

        {showColumnPicker && (
          <div
            aria-label="Visible portfolio columns"
            className="border-line bg-surface-2 flex flex-wrap items-center gap-2 rounded-sm border p-2.5"
          >
            {PORTFOLIO_COLUMNS.map((col) => {
              const checked = visibleColumns.includes(col.key)
              return (
                <label
                  key={col.key}
                  className="border-line bg-surface text-fg inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xs border px-2.5 py-1 text-xs"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleColumn(col.key)}
                  />
                  <span>{col.label}</span>
                </label>
              )
            })}
          </div>
        )}
      </div>

      {/* Portfolio Content: List or Board */}
      {items.length === 0 ? (
        <ProjectsCard className="p-8 text-center">
          <h2 className="text-fg text-base font-semibold">No projects yet</h2>
          <p className="text-fg-muted mt-1 text-sm">
            Create a project or adjust your portfolio filters to see matching
            projects.
          </p>
          <div className="mt-4">
            <ProjectsButton
              href="/projects/new"
              size="sm"
              className="min-h-[44px]"
            >
              <Plus aria-hidden="true" />
              New project
            </ProjectsButton>
          </div>
        </ProjectsCard>
      ) : layout === 'board' ? (
        <div
          data-slot="portfolio-board"
          className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
        >
          {groups.map((group) => (
            <section
              key={group.key}
              aria-label={group.label}
              className="border-line bg-surface-2/60 flex flex-col gap-3 rounded-lg border p-3"
            >
              <header className="flex items-center justify-between px-1">
                <h3 className="text-fg text-sm font-semibold">{group.label}</h3>
                <span className="border-line bg-surface text-fg-muted rounded-full border px-2 py-0.5 text-xs">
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
          {groups.map((group) => (
            <ProjectsTableCard
              key={group.key}
              ariaLabel={group.label}
              title={effectiveGroupBy !== 'none' ? group.label : undefined}
              description={`${group.items.length} ${group.items.length === 1 ? 'project' : 'projects'} in this view`}
            >
              <ProjectsTable
                caption={group.label}
                columns={[
                  { key: 'project', header: 'Project' },
                  ...PORTFOLIO_COLUMNS.filter((c) =>
                    visibleColumns.includes(c.key)
                  ).map((c) => ({
                    key: c.key,
                    header: c.label,
                  })),
                ]}
              >
                {group.items.length === 0 ? (
                  <ProjectsTableEmpty
                    colSpan={1 + visibleColumns.length}
                    title="No projects in this group"
                    description="No projects match this bucket."
                  />
                ) : (
                  group.items.map((item) => (
                    <PortfolioTableRow
                      key={item.project.id}
                      item={item}
                      people={people}
                      visibleColumns={visibleColumns}
                    />
                  ))
                )}
              </ProjectsTable>
            </ProjectsTableCard>
          ))}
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

  return (
    <ProjectsTableRow href={href}>
      <td className="max-w-0 min-w-56">
        <div className="flex items-center gap-2">
          <Link
            href={href}
            className="projects-cell-title focus-visible:outline-info rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {project.name}
          </Link>
          {blockedIssueCount > 0 && (
            <StatusChip tone="negative">{blockedIssueCount} blocked</StatusChip>
          )}
        </div>
        <span className="projects-cell-meta">
          {project.description
            ? `${project.key} · ${project.description}`
            : project.key}
        </span>
      </td>

      {visibleColumns.includes('health') && (
        <td>
          <StatusChip
            tone={projectHealthTone(project.health as Project['health'])}
          >
            {formatProjectHealth(project.health as Project['health'])}
          </StatusChip>
        </td>
      )}

      {visibleColumns.includes('status') && (
        <td>
          <StatusChip
            tone={projectStatusTone(project.status as Project['status'])}
          >
            {formatProjectStatus(project.status as Project['status'])}
          </StatusChip>
        </td>
      )}

      {visibleColumns.includes('lead') && (
        <td className={project.leadUserId ? 'text-fg-body' : 'text-fg-subtle'}>
          {personLabel(people, project.leadUserId, 'No lead')}
        </td>
      )}

      {visibleColumns.includes('teams') && (
        <td>
          {teams.length === 0 ? (
            <span className="text-fg-subtle text-xs">—</span>
          ) : (
            <div className="flex flex-wrap gap-1">
              {teams.slice(0, 2).map((t) => (
                <span
                  key={t.teamId}
                  className="border-line bg-surface-2 text-fg-muted rounded-xs border px-1.5 py-0.5 text-xs"
                >
                  {t.key}
                </span>
              ))}
              {teams.length > 2 && (
                <span className="text-fg-subtle text-xs">
                  +{teams.length - 2}
                </span>
              )}
            </div>
          )}
        </td>
      )}

      {visibleColumns.includes('workProgress') && (
        <td className="projects-numeric text-xs">
          <span className="text-fg font-medium">
            {progress.work.completed}/{progress.work.total}
          </span>
          {progress.work.countRatio !== null && (
            <span className="text-fg-muted ml-1">
              ({Math.round(progress.work.countRatio * 100)}%)
            </span>
          )}
        </td>
      )}

      {visibleColumns.includes('activeFailedRuns') && (
        <td className="text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-fg-body">{progress.runs.active} active</span>
            {progress.runs.failed > 0 && (
              <StatusChip tone="negative">
                {progress.runs.failed} failed
              </StatusChip>
            )}
          </div>
        </td>
      )}

      {visibleColumns.includes('verification') && (
        <td className="text-xs">
          {progress.verification.failed > 0 ? (
            <StatusChip tone="negative">
              {progress.verification.failed} failed
            </StatusChip>
          ) : verPending > 0 ? (
            <StatusChip tone="warning">
              {progress.verification.pending} pending
            </StatusChip>
          ) : (
            <span className="text-fg-muted">
              {progress.verification.verified} verified
            </span>
          )}
        </td>
      )}

      {visibleColumns.includes('docs') && (
        <td className="text-xs">
          {progress.documentation.pending > 0 ? (
            <StatusChip tone="warning">
              {progress.documentation.pending} pending
            </StatusChip>
          ) : (
            <span className="text-fg-muted">
              {progress.documentation.current} current
            </span>
          )}
        </td>
      )}

      {visibleColumns.includes('targetDate') && (
        <td className="projects-numeric text-fg-body text-xs">
          {project.targetDate ? formatDate(project.targetDate) : '—'}
        </td>
      )}

      {visibleColumns.includes('lastUpdate') && (
        <td className="projects-numeric text-fg-muted text-xs">
          {lastUpdateAt ? formatDate(lastUpdateAt) : 'No updates'}
        </td>
      )}
    </ProjectsTableRow>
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
  return (
    <ProjectsCard className="flex flex-col gap-2.5 p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link
            href={`/projects/${project.id}`}
            className="text-fg hover:text-info block truncate text-sm font-semibold hover:underline"
          >
            {project.name}
          </Link>
          <span className="text-fg-subtle font-mono text-xs">
            {project.key}
          </span>
        </div>
        <StatusChip
          tone={projectHealthTone(project.health as Project['health'])}
        >
          {formatProjectHealth(project.health as Project['health'])}
        </StatusChip>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <StatusChip
          tone={projectStatusTone(project.status as Project['status'])}
        >
          {formatProjectStatus(project.status as Project['status'])}
        </StatusChip>
        {blockedIssueCount > 0 && (
          <StatusChip tone="negative">{blockedIssueCount} blocked</StatusChip>
        )}
        {teams.map((t) => (
          <span
            key={t.teamId}
            className="border-line bg-surface-2 text-fg-muted rounded-xs border px-1.5 py-0.5 text-[11px]"
          >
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

      <div className="text-fg-subtle flex items-center justify-between text-[11px]">
        <span>{personLabel(people, project.leadUserId, 'No lead')}</span>
        <span>
          {project.targetDate ? formatDate(project.targetDate) : 'No target'}
        </span>
      </div>
    </ProjectsCard>
  )
}

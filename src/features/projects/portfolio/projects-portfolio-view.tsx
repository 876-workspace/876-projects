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
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuPortal,
} from '@/components/ui/components/dropdown-menu'
import { InlineSearchInput } from '@/components/ui/components/inline-search-input'
import {
  ProjectsMenuContent,
  ProjectsMenuItem,
} from '@/design-system/primitives/projects-menu'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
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
import { useTableDensity } from '@/design-system/data/table-density'
import { ProjectsEmptyState } from '@/design-system/surfaces/projects-empty-state'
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
  savedViews,
  activeViewId,
  appliedFilters,
  initialLayout = 'list',
  initialGroupBy = 'none',
  canEdit,
}: ProjectsPortfolioViewProps) {
  const router = useRouter()
  const searchParams = useSearchParams()

  const layout = initialLayout
  const groupBy = initialGroupBy
  const visibleColumns: PortfolioColumnKey[] = ['workProgress', 'lead']
  const [density] = useTableDensity('projects-portfolio')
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

  return (
    <div className="flex flex-col gap-5" data-slot="projects-portfolio">
      {/* SavedView Tab Rail */}
      <div className="projects-tab-rail flex flex-wrap items-center justify-between gap-2">
        <nav
          aria-label="Project portfolio views"
          className="projects-tab-track"
        >
          {savedViews.map((view, idx) => {
            const isActive = activeViewId === view.id
            const isEditing = editingViewId === view.id

            if (isEditing) {
              return (
                <div
                  key={view.id}
                  className="inline-flex min-h-10 items-center gap-1.5 px-2"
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
                className="projects-tab gap-1"
                data-active={isActive ? 'true' : undefined}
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
                    className="focus-visible:outline-info text-fg-muted hover:text-fg inline-flex size-7 items-center justify-center rounded-sm focus-visible:outline-2"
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
                        className="text-bad-fg focus:text-bad-fg"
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
          >
            <Plus className="size-3.5" />
            Save view
          </ProjectsButton>
        )}
      </div>

      {isCreatingView && (
        <form
          onSubmit={handleCreateSavedView}
          className="border-line bg-card flex flex-wrap items-end gap-3 rounded-xl border p-4"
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
            <ProjectsNativeSelect
              id="portfolio-view-vis"
              value={newViewVisibility}
              onChange={(e) =>
                setNewViewVisibility(e.target.value as 'personal' | 'shared')
              }
            >
              <option value="personal">Personal (only me)</option>
              <option value="shared">Shared (workspace)</option>
            </ProjectsNativeSelect>
          </div>
          <div className="flex items-center gap-2">
            <ProjectsButton
              type="submit"
              size="sm"
              disabled={busy || !newViewName.trim()}
            >
              Save
            </ProjectsButton>
            <ProjectsButton
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setIsCreatingView(false)}
            >
              Cancel
            </ProjectsButton>
          </div>
          {error && <span className="text-bad-fg text-xs">{error}</span>}
        </form>
      )}

      {/* Portfolio Filter & Display Controls */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-2.5">
          {/* Search */}
          <div className="min-w-0 flex-1 sm:max-w-xs">
            <label htmlFor="portfolio-q" className="sr-only">
              Search
            </label>
            <InlineSearchInput
              id="portfolio-q"
              value={searchText}
              onChange={(next) => setSearchText(next)}
              placeholder="Filter by name or key…"
              ariaLabel="Search projects"
              className="w-full"
            />
          </div>
        </div>
      </div>

      {/* Portfolio Content: List or Board */}
      {items.length === 0 ? (
        <ProjectsCard padding={false}>
          <ProjectsEmptyState
            title="No projects yet"
            description="Create a project or adjust your portfolio filters to see matching projects."
            action={
              <ProjectsButton href="/projects/new" size="sm">
                <Plus aria-hidden="true" />
                New project
              </ProjectsButton>
            }
          />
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
              className="border-line bg-surface flex flex-col gap-3 rounded-xl border p-3"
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
            return (
              <ProjectsTableCard
                key={group.key}
                ariaLabel={group.label}
                title={effectiveGroupBy !== 'none' ? group.label : undefined}
              >
                <ProjectsTable
                  caption={group.label}
                  density={density}
                  columns={[
                    { key: 'project', header: 'Project' },
                    { key: 'openWork', header: 'Open work' },
                    { key: 'workProgress', header: 'Work progress' },
                    { key: 'lead', header: 'Lead' },
                  ]}
                >
                  {group.items.length === 0 ? (
                    <ProjectsTableEmpty
                      colSpan={4}
                      title="No projects in this group"
                      description="No projects match this bucket."
                    />
                  ) : (
                    group.items.map((item) => (
                      <PortfolioTableRow
                        key={item.project.id}
                        item={item}
                        people={people}
                      />
                    ))
                  )}
                </ProjectsTable>
              </ProjectsTableCard>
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
}: {
  item: PortfolioProjectItem
  people: PersonLabels
}) {
  const { project, progress } = item
  const href = `/projects/${project.id}`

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
        </div>
      </td>
      <td className="projects-numeric text-xs">
        {progress.work.started + progress.work.notStarted}
      </td>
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
      <td className={project.leadUserId ? 'text-fg-body' : 'text-fg-subtle'}>
        {personLabel(people, project.leadUserId, 'No lead')}
      </td>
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
  const isHealthException =
    project.health === 'at-risk' || project.health === 'off-track'
  const isStatusNormal = project.status === 'active'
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
        {isHealthException ? (
          <StatusChip
            tone={projectHealthTone(project.health as Project['health'])}
          >
            {formatProjectHealth(project.health as Project['health'])}
          </StatusChip>
        ) : !isStatusNormal ? (
          <StatusChip
            tone={projectStatusTone(project.status as Project['status'])}
          >
            {formatProjectStatus(project.status as Project['status'])}
          </StatusChip>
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

      <div className="text-fg-subtle flex items-center justify-between text-[11px]">
        <span>{personLabel(people, project.leadUserId, 'No lead')}</span>
        <span>
          {project.targetDate ? formatDate(project.targetDate) : 'No target'}
        </span>
      </div>
    </ProjectsCard>
  )
}

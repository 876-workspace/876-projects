'use client'

import { ListFilterMenu } from '@/components/patterns/list-filter-menu'
import { buildParamsUrl } from '@/components/patterns/filter-href'
import { PROJECT_STATUS_VIEWS } from '@/features/projects/status-options'
import type { ViewPreference } from '@/lib/personalization/views'
import { createElement, useEffect, useMemo, useRef, useState } from 'react'
import type { LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import type {
  SavedView,
  ProjectViewFilter,
  Project,
} from '@876/projects/contracts'
import type { PortfolioProjectItem } from '@876/projects/project-reads'
import { formatDate } from '@/features/projects/format-date'
import { ProjectMark } from '@/features/projects/project-mark'
import {
  formatProjectHealth,
  formatProjectStatus,
} from '@/features/projects/status-badges'
import { personLabel, type PersonLabels } from '@/lib/people/display'
import { InlineSearchInput } from '@/design-system/forms/inline-search-input'
import {
  DataTable,
  type DataTableColumnMeta,
} from '@/design-system/data/data-table'
import { Badge } from '@/design-system/primitives/badge'
import {
  projectHealthTone,
  projectStatusTone,
} from '@/features/projects/status-tones'
import { useListDensity } from '@/components/patterns/density-control'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircleIcon,
  Lock,
  Pencil,
  Plus,
  Share2,
  Trash,
} from '@/components/ui/icons'
import { Input } from '@/design-system/forms/input'
import { Button, buttonVariants } from '@/design-system/primitives/button'
import { NativeSelect } from '@/design-system/forms/native-select'
import {
  Card,
  CardContent,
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
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { useActionCommands } from '@/design-system/adaptive/actions/action-commands'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import {
  ViewHeading,
  type ViewHeadingSection,
} from '@/design-system/data/view-heading'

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
  preference?: ViewPreference
  appliedFilters: ProjectViewFilter
  initialLayout?: PortfolioLayout
  initialGroupBy?: PortfolioGroupBy
  initialColumns?: PortfolioColumnKey[]
  canEdit: boolean
}

/** Created once at module scope so the descriptors stay plain data. */
const VIEW_ICONS = {
  save: createElement(Plus, { 'aria-hidden': true }),
  rename: createElement(Pencil, { 'aria-hidden': true }),
  left: createElement(ArrowLeft, { 'aria-hidden': true }),
  right: createElement(ArrowRight, { 'aria-hidden': true }),
  share: createElement(Share2, { 'aria-hidden': true }),
  personal: createElement(Lock, { 'aria-hidden': true }),
  delete: createElement(Trash, { 'aria-hidden': true }),
}

/** A saved-view command for the header's ⋯ menu. */
function viewCommand(
  command: string,
  label: string,
  icon: keyof typeof VIEW_ICONS
): PageAction {
  return {
    id: command,
    kind: 'command',
    command,
    label,
    icon: VIEW_ICONS[icon],
    placement: 'overflow',
    group: 'views',
  }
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
  preference,
  appliedFilters,
  initialLayout = 'list',
  initialGroupBy = 'none',
  canEdit,
}: ProjectsPortfolioViewProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const selectedSavedId = searchParams.get('view') ?? activeViewId

  const layout = initialLayout
  const groupBy = initialGroupBy
  const visibleColumns: PortfolioColumnKey[] = ['workProgress', 'lead']
  const [density] = useListDensity('projects-portfolio')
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
    const href = buildParamsUrl('/projects', params)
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
      if (selectedSavedId === viewId) {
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

  const sections: ViewHeadingSection[] = [
    {
      label: 'DEFAULT VIEWS',
      views: PROJECT_STATUS_VIEWS,
    },
    ...(savedViews.length > 0
      ? [
          {
            label: 'SAVED VIEWS',
            views: savedViews.map((view) => ({
              value: view.id,
              label: view.name,
              viewRef: `saved:${view.id}` as const,
              href: `/projects?view=${encodeURIComponent(view.id)}`,
            })),
          },
        ]
      : []),
  ]

  const activeSavedIdx = savedViews.findIndex((v) => v.id === selectedSavedId)
  const activeSavedView =
    activeSavedIdx >= 0 ? savedViews[activeSavedIdx] : undefined

  // View actions in the header's ⋯ menu (and the phone top bar's).
  const viewActions: PageAction[] = []
  if (canEdit)
    viewActions.push(viewCommand('projects.view.save', 'Save view', 'save'))
  if (activeSavedView) {
    viewActions.push(
      viewCommand('projects.view.rename', 'Rename view', 'rename')
    )
    if (activeSavedIdx > 0)
      viewActions.push(
        viewCommand('projects.view.move-left', 'Move left', 'left')
      )
    if (activeSavedIdx < savedViews.length - 1)
      viewActions.push(
        viewCommand('projects.view.move-right', 'Move right', 'right')
      )
    viewActions.push(
      activeSavedView.visibility === 'shared'
        ? viewCommand('projects.view.visibility', 'Make personal', 'personal')
        : viewCommand(
            'projects.view.visibility',
            'Share with workspace',
            'share'
          )
    )
    viewActions.push({
      ...viewCommand('projects.view.delete', 'Delete view', 'delete'),
      tone: 'destructive',
      group: 'danger',
    })
  }
  useActionCommands({
    'projects.view.save': () => {
      setIsCreatingView(true)
      setNewViewName('')
    },
    'projects.view.rename': () => {
      if (!activeSavedView) return
      setRenamedTitle(activeSavedView.name)
      setEditingViewId(activeSavedView.id)
    },
    'projects.view.move-left': () => {
      if (activeSavedView)
        handleReorderView(activeSavedView.id, activeSavedIdx - 1)
    },
    'projects.view.move-right': () => {
      if (activeSavedView)
        handleReorderView(activeSavedView.id, activeSavedIdx + 2)
    },
    'projects.view.visibility': () => {
      if (activeSavedView) handleToggleVisibility(activeSavedView)
    },
    'projects.view.delete': () => {
      if (activeSavedView) handleDeleteView(activeSavedView.id)
    },
  })

  const portfolioColumns = useMemo<ColumnDef<PortfolioProjectItem, unknown>[]>(
    () => [
      {
        id: 'project',
        accessorFn: (row) => row.project.name,
        enableSorting: false,
        meta: {
          mobile: 'primary',
          cellClassName: 'max-w-0 min-w-56',
        } satisfies DataTableColumnMeta,
        header: 'Project',
        cell: ({ row }) => {
          const { project } = row.original
          const href = `/projects/${project.id}`
          return (
            <div className="flex items-center gap-2">
              <ProjectMark
                name={project.name}
                identity={project.identity}
                className="size-6 shrink-0"
              />
              <Link
                href={href}
                className="text-fg text-body focus-visible:outline-info block min-w-0 truncate rounded-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {project.name}
              </Link>
            </div>
          )
        },
      },
      {
        id: 'openWork',
        accessorFn: (row) =>
          row.progress.work.started + row.progress.work.notStarted,
        enableSorting: false,
        meta: {
          mobile: 'hidden',
          cellClassName: 'text-right text-xs tabular-nums',
        } satisfies DataTableColumnMeta,
        header: 'Open work',
        cell: ({ row }) =>
          row.original.progress.work.started +
          row.original.progress.work.notStarted,
      },
      {
        id: 'workProgress',
        accessorFn: (row) =>
          `${row.progress.work.completed}/${row.progress.work.total}`,
        enableSorting: false,
        meta: {
          mobile: 'trailing',
          cellClassName: 'text-right text-xs tabular-nums',
        } satisfies DataTableColumnMeta,
        header: 'Work progress',
        cell: ({ row }) => {
          const { progress } = row.original
          return (
            <>
              <span className="text-fg font-medium">
                {progress.work.completed}/{progress.work.total}
              </span>
              {progress.work.countRatio !== null && (
                <span className="text-fg-muted ml-1">
                  ({Math.round(progress.work.countRatio * 100)}%)
                </span>
              )}
            </>
          )
        },
      },
      {
        id: 'lead',
        accessorFn: (row) =>
          personLabel(people, row.project.leadUserId, 'No lead'),
        enableSorting: false,
        meta: {
          mobile: 'meta',
        } satisfies DataTableColumnMeta,
        header: 'Lead',
        cell: ({ row }) => {
          const { project } = row.original
          return (
            <span
              className={project.leadUserId ? 'text-fg-body' : 'text-fg-muted'}
            >
              {personLabel(people, project.leadUserId, 'No lead')}
            </span>
          )
        },
      },
    ],
    [people]
  )

  return (
    <div className="flex flex-col" data-slot="projects-portfolio">
      <PageHeader.Root>
        <PageHeader.Title>
          <ViewHeading
            titleDropdown
            label="Projects"
            basePath="/projects"
            defaultValue="active"
            resource="projects.status"
            enablePins
            initialPreference={preference}
            value={activeViewId}
            sections={sections}
          />
        </PageHeader.Title>
        <PageHeader.Actions
          actions={[
            newAction('projects', '/projects/new', 'New project'),
            ...viewActions,
          ]}
        />
        <PageHeader.Controls>
          <ListFilterMenu>
            <InlineSearchInput
              id="portfolio-q"
              value={searchText}
              onChange={(next) => setSearchText(next)}
              placeholder="Search projects"
              ariaLabel="Search projects"
              className="w-full"
            />
          </ListFilterMenu>
        </PageHeader.Controls>
      </PageHeader.Root>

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
            return (
              <Card key={group.key} aria-label={group.label}>
                <CardHeader>
                  {effectiveGroupBy !== 'none' ? (
                    <CardTitle>{group.label}</CardTitle>
                  ) : null}
                </CardHeader>
                <CardContent className="px-0">
                  <DataTable
                    columns={portfolioColumns}
                    data={group.items}
                    density={density}
                    caption={group.label}
                    getRowId={(item) => item.project.id}
                    getRowHref={(item) => `/projects/${item.project.id}`}
                    emptyState={
                      <Empty>
                        <EmptyHeader>
                          <EmptyTitle>No projects in this group</EmptyTitle>
                          <EmptyDescription>
                            No projects match this bucket.
                          </EmptyDescription>
                        </EmptyHeader>
                      </Empty>
                    }
                  />
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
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
        <div className="flex min-w-0 items-center gap-2">
          <ProjectMark
            name={project.name}
            identity={project.identity}
            className="size-6 shrink-0"
          />
          <div className="min-w-0">
            <Link
              href={`/projects/${project.id}`}
              className="text-fg hover:text-info block truncate text-sm font-semibold hover:underline"
            >
              {project.name}
            </Link>
            <span className="text-fg-muted font-mono text-xs">
              {project.key}
            </span>
          </div>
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

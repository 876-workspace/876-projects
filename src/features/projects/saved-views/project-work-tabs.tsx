'use client'

import { createElement, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  ISSUE_DISPLAY_GROUP_LABELS,
  ISSUE_DISPLAY_PROPERTIES,
  ISSUE_DISPLAY_PROPERTIES_LABELS,
  createIssueFilter,
  type IssueFilter,
  type IssuePriority,
  type SavedView,
} from '@876/projects/contracts'

import { cn } from '@/lib/utils'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircleIcon,
  CheckIcon,
  ChevronsUpDown,
  EyeOff,
  Lock,
  Pencil,
  Plus,
  RectangleGroup,
  Share2,
  Trash,
} from '@/components/ui/icons'
import {
  ActiveFilterChips,
  FilterField,
  ListFilterMenu,
  ListMenuButton,
  type ActiveFilterChip,
} from '@/components/patterns/list-filter-menu'
import {
  ListViewSwitcher,
  useListViewPreferenceContext,
} from '@/design-system/data/list-view-switcher'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { useActionCommands } from '@/design-system/adaptive/actions/action-commands'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { ViewHeading } from '@/design-system/data/view-heading'
import { Checkbox } from '@/design-system/forms/checkbox'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Button } from '@/design-system/primitives/button'
import {
  GROUP_OPTIONS,
  PRIORITY_LABELS,
} from '@/features/projects/components/issue-filter-bar'
import { useIssuesGridControls } from '@/features/projects/components/issues-grid-controls'
import { ISSUES_GRID_SORT_OPTIONS } from '@/features/projects/components/issues-grid-model'
import { ISSUE_STATUS_VIEWS } from '@/features/projects/issue-status-views'
import type { ViewPreference } from '@/lib/personalization/views'

import {
  buildProjectIssuesHref,
  buildProjectIssueViewSections,
} from './work-filter'

export type ParticipatingTeam = {
  teamId: string
  key: string
  name: string
}

export type ProjectWorkTabsProps = {
  title?: string
  projectId: string
  currentView: string
  statusValue?: string
  explicitStatus?: string
  statusPreference?: ViewPreference
  savedViews: SavedView[]
  participatingTeams: ParticipatingTeam[]
  selectedTeamId?: string
  selectedPriority?: IssuePriority
  currentFilters?: IssueFilter | null
  canEdit: boolean
  newIssueHref?: string
}

const PROJECT_GROUP_OPTIONS = GROUP_OPTIONS.filter(
  (option) => option.value !== 'project'
)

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

/** A saved-view command for the header's overflow menu. */
function viewCommand(
  name: string,
  label: string,
  icon: keyof typeof VIEW_ICONS
): PageAction {
  const command = `project-issues.view.${name}`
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

export function ProjectWorkTabs({
  title = 'Issues',
  projectId,
  currentView,
  statusValue = 'active',
  explicitStatus,
  statusPreference,
  savedViews,
  participatingTeams,
  selectedTeamId,
  selectedPriority,
  currentFilters,
  canEdit,
  newIssueHref,
}: ProjectWorkTabsProps) {
  const router = useRouter()
  const viewContext = useListViewPreferenceContext()
  const gridControls = useIssuesGridControls()
  const isGridView = viewContext?.view === 'grid' && gridControls !== null

  const [isCreating, setIsCreating] = useState(false)
  const [newViewName, setNewViewName] = useState('')
  const [newViewVisibility, setNewViewVisibility] = useState<
    'personal' | 'shared'
  >('personal')
  const [editingViewId, setEditingViewId] = useState<string | null>(null)
  const [renamedTitle, setRenamedTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const basePath = `/projects/${encodeURIComponent(projectId)}/issues`

  function buildHref(
    viewId: string,
    overrides?: { teamId?: string; priority?: string }
  ) {
    const teamId =
      overrides && 'teamId' in overrides ? overrides.teamId : selectedTeamId
    const priority =
      overrides && 'priority' in overrides
        ? overrides.priority
        : selectedPriority
    return buildProjectIssuesHref(projectId, viewId, {
      status: explicitStatus,
      teamId: teamId || undefined,
      priority: priority || undefined,
    })
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    if (!newViewName.trim()) return
    if (currentFilters === null) {
      setError(
        'Adjust the filters before saving. A condition is invalid or the filter is too large.'
      )
      return
    }
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/saved-views', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjectType: 'issue',
          scopeType: 'project',
          scopeId: projectId,
          name: newViewName.trim(),
          visibility: newViewVisibility,
          filters: currentFilters ?? createIssueFilter(),
          display: { layout: 'list' },
        }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error ?? 'Failed to save view')
      }
      const data = await res.json()
      setIsCreating(false)
      setNewViewName('')
      router.push(buildHref(data.data.id))
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleRename(viewId: string) {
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

  async function handleReorder(viewId: string, newPosition: number) {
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

  async function handleDelete(viewId: string) {
    setBusy(true)
    try {
      const res = await fetch(
        `/api/saved-views/${encodeURIComponent(viewId)}`,
        {
          method: 'DELETE',
        }
      )
      if (!res.ok) throw new Error('Failed to delete view')
      if (currentView === viewId) {
        router.push(buildHref('all'))
      }
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const sections = buildProjectIssueViewSections(projectId, savedViews, {
    teamId: selectedTeamId,
    priority: selectedPriority,
  })
  const selectedView = currentView !== 'all' ? currentView : undefined
  const statusOptions = ISSUE_STATUS_VIEWS.map((view) => ({
    ...view,
    href: buildProjectIssuesHref(projectId, 'all', {
      status: view.value,
      teamId: selectedTeamId,
      priority: selectedPriority,
    }),
  }))
  const headingSections = [
    { label: 'Status', views: statusOptions },
    ...sections.map((section) => ({
      ...section,
      views: section.views.filter((view) => view.value !== 'all'),
    })),
  ]

  const activeSavedIndex = savedViews.findIndex((v) => v.id === currentView)
  const activeSavedView =
    activeSavedIndex >= 0 ? savedViews[activeSavedIndex] : undefined

  const viewActions: PageAction[] = []
  if (canEdit) viewActions.push(viewCommand('save', 'Save view', 'save'))
  if (activeSavedView) {
    viewActions.push(viewCommand('rename', 'Rename view', 'rename'))
    if (activeSavedIndex > 0)
      viewActions.push(viewCommand('move-left', 'Move left', 'left'))
    if (activeSavedIndex < savedViews.length - 1)
      viewActions.push(viewCommand('move-right', 'Move right', 'right'))
    viewActions.push(
      activeSavedView.visibility === 'shared'
        ? viewCommand('visibility', 'Make personal', 'personal')
        : viewCommand('visibility', 'Share with team', 'share'),
      {
        ...viewCommand('delete', 'Delete view', 'delete'),
        tone: 'destructive',
        group: 'danger',
      }
    )
  }
  useActionCommands({
    'project-issues.view.save': () => {
      setIsCreating(true)
      setNewViewName('')
    },
    'project-issues.view.rename': () => {
      if (!activeSavedView) return
      setRenamedTitle(activeSavedView.name)
      setEditingViewId(activeSavedView.id)
    },
    'project-issues.view.move-left': () => {
      if (activeSavedView)
        handleReorder(activeSavedView.id, activeSavedIndex - 1)
    },
    'project-issues.view.move-right': () => {
      if (activeSavedView)
        handleReorder(activeSavedView.id, activeSavedIndex + 1)
    },
    'project-issues.view.visibility': () => {
      if (activeSavedView) handleToggleVisibility(activeSavedView)
    },
    'project-issues.view.delete': () => {
      if (activeSavedView) handleDelete(activeSavedView.id)
    },
  })

  const selectedTeam = selectedTeamId
    ? participatingTeams.find((team) => team.teamId === selectedTeamId)
    : undefined

  const chips: ActiveFilterChip[] = []
  if (selectedTeam) {
    chips.push({
      id: 'team',
      field: 'Team',
      value: `${selectedTeam.name} (${selectedTeam.key})`,
      onRemove: () => router.push(buildHref(currentView, { teamId: '' })),
      removeLabel: 'Remove team filter',
    })
  }
  if (selectedPriority) {
    chips.push({
      id: 'priority',
      field: 'Priority',
      value: PRIORITY_LABELS[selectedPriority] ?? selectedPriority,
      onRemove: () => router.push(buildHref(currentView, { priority: '' })),
      removeLabel: 'Remove priority filter',
    })
  }
  if (isGridView && gridControls.groupBy !== 'none') {
    chips.push({
      id: 'group',
      field: 'Group',
      value:
        ISSUE_DISPLAY_GROUP_LABELS[gridControls.groupBy] ??
        gridControls.groupBy,
      onRemove: () => gridControls.setGroupBy('none'),
      removeLabel: 'Remove group filter',
    })
  }

  const urlFilterCount = (selectedTeam ? 1 : 0) + (selectedPriority ? 1 : 0)

  const clearAllFilters = () => {
    if (isGridView && gridControls.groupBy !== 'none') {
      gridControls.setGroupBy('none')
    }
    if (urlFilterCount > 0) {
      router.push(buildHref(currentView, { teamId: '', priority: '' }))
    }
  }

  const showFilterMenu =
    participatingTeams.length > 0 || isGridView || Boolean(selectedPriority)
  const hiddenPropertyCount = gridControls
    ? ISSUE_DISPLAY_PROPERTIES.length - gridControls.properties.length
    : 0
  const currentSortLabel =
    ISSUES_GRID_SORT_OPTIONS.find(
      (option) => option.value === gridControls?.sortKey
    )?.label ?? 'Sort'

  const controls =
    viewContext || showFilterMenu ? (
      <>
        {viewContext ? (
          <ListViewSwitcher
            value={viewContext.view}
            options={viewContext.options}
            onValueChange={viewContext.setView}
            disabled={viewContext.pending}
          />
        ) : null}

        {isGridView ? (
          <ListMenuButton
            label="Hide fields"
            count={hiddenPropertyCount}
            icon={
              <EyeOff
                aria-hidden="true"
                className="text-fg-muted size-3.5 shrink-0"
              />
            }
            contentClassName="w-60"
          >
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-fg-muted text-caption font-medium">
                  Visible columns
                </span>
                {hiddenPropertyCount > 0 ? (
                  <button
                    type="button"
                    onClick={gridControls.showAllProperties}
                    className="text-fg-muted hover:text-fg text-caption cursor-pointer font-medium underline-offset-4 hover:underline"
                  >
                    Show all
                  </button>
                ) : null}
              </div>
              <div className="flex flex-col gap-1.5">
                {ISSUE_DISPLAY_PROPERTIES.map((property) => {
                  const checked = gridControls.properties.includes(property)
                  return (
                    <label
                      key={property}
                      className="text-fg text-small hover:bg-hover rounded-control flex cursor-pointer items-center gap-2.5 px-1.5 py-1 transition-colors"
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() =>
                          gridControls.toggleProperty(property)
                        }
                      />
                      <span>{ISSUE_DISPLAY_PROPERTIES_LABELS[property]}</span>
                    </label>
                  )
                })}
              </div>
            </div>
          </ListMenuButton>
        ) : null}

        {showFilterMenu ? (
          <ListFilterMenu
            label="Filter"
            activeCount={urlFilterCount}
            onClear={
              urlFilterCount > 0
                ? () =>
                    router.push(
                      buildHref(currentView, { teamId: '', priority: '' })
                    )
                : undefined
            }
          >
            {participatingTeams.length > 0 ? (
              <FilterField label="Team" htmlFor="project-issues-team-filter">
                <NativeSelect
                  id="project-issues-team-filter"
                  aria-label="Team"
                  value={selectedTeamId ?? ''}
                  onChange={(e) =>
                    router.push(
                      buildHref(currentView, { teamId: e.target.value })
                    )
                  }
                  className="w-full"
                >
                  <option value="">All teams</option>
                  {participatingTeams.map((team) => (
                    <option key={team.teamId} value={team.teamId}>
                      {team.name} ({team.key})
                    </option>
                  ))}
                </NativeSelect>
              </FilterField>
            ) : null}
            <FilterField
              label="Priority"
              htmlFor="project-issues-priority-filter"
            >
              <NativeSelect
                id="project-issues-priority-filter"
                aria-label="Priority"
                value={selectedPriority ?? ''}
                onChange={(e) =>
                  router.push(
                    buildHref(currentView, { priority: e.target.value })
                  )
                }
                className="w-full"
              >
                <option value="">All priorities</option>
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
                <option value="none">None</option>
              </NativeSelect>
            </FilterField>
          </ListFilterMenu>
        ) : null}

        {isGridView ? (
          <>
            <ListMenuButton
              label={
                gridControls.groupBy === 'none'
                  ? 'Group'
                  : `Group: ${ISSUE_DISPLAY_GROUP_LABELS[gridControls.groupBy]}`
              }
              ariaLabel="Group issues"
              icon={
                <RectangleGroup
                  aria-hidden="true"
                  className="text-fg-muted size-3.5 shrink-0"
                />
              }
              contentClassName="w-56"
            >
              <div
                role="radiogroup"
                aria-label="Group issues by"
                className="flex flex-col gap-1"
              >
                {PROJECT_GROUP_OPTIONS.map((option) => {
                  const active = gridControls.groupBy === option.value
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => gridControls.setGroupBy(option.value)}
                      className={cn(
                        'text-small rounded-control flex cursor-pointer items-center justify-between px-2.5 py-1.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)',
                        active
                          ? 'bg-accent-soft text-fg font-medium'
                          : 'text-fg hover:bg-hover'
                      )}
                    >
                      <span>{option.label}</span>
                      {active ? (
                        <CheckIcon
                          aria-hidden="true"
                          className="text-accent-fg size-3.5 shrink-0"
                        />
                      ) : null}
                    </button>
                  )
                })}
              </div>
            </ListMenuButton>

            <ListMenuButton
              label={
                gridControls.sortKey === 'updated-desc'
                  ? 'Sort'
                  : currentSortLabel
              }
              ariaLabel="Sort issues"
              icon={
                <ChevronsUpDown
                  aria-hidden="true"
                  className="text-fg-muted size-3.5 shrink-0"
                />
              }
              contentClassName="w-60"
            >
              <div
                role="radiogroup"
                aria-label="Sort issues by"
                className="flex flex-col gap-1"
              >
                {ISSUES_GRID_SORT_OPTIONS.map((option) => {
                  const active = gridControls.sortKey === option.value
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => gridControls.setSortKey(option.value)}
                      className={cn(
                        'text-small rounded-control flex cursor-pointer items-center justify-between px-2.5 py-1.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)',
                        active
                          ? 'bg-accent-soft text-fg font-medium'
                          : 'text-fg hover:bg-hover'
                      )}
                    >
                      <span>{option.label}</span>
                      {active ? (
                        <CheckIcon
                          aria-hidden="true"
                          className="text-accent-fg size-3.5 shrink-0"
                        />
                      ) : null}
                    </button>
                  )
                })}
              </div>
            </ListMenuButton>
          </>
        ) : null}
      </>
    ) : undefined

  return (
    <>
      <PageHeader.Root>
        <PageHeader.Title>
          <ViewHeading
            titleDropdown
            label={title}
            basePath={basePath}
            resource="project-issues.status"
            initialPreference={statusPreference}
            value={
              !explicitStatus ? (selectedView ?? statusValue) : statusValue
            }
            sections={headingSections}
          />
        </PageHeader.Title>
        <PageHeader.Actions
          actions={[
            ...(newIssueHref
              ? [newAction('project-issues', newIssueHref, 'New issue')]
              : []),
            ...viewActions,
          ]}
        />
        <PageHeader.Controls>
          {controls}
          {chips.length > 0 ? (
            <ActiveFilterChips chips={chips} onClearAll={clearAllFilters} />
          ) : null}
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
            onClick={() => handleRename(editingViewId)}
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

      {isCreating ? (
        <form
          onSubmit={handleCreate}
          className="border-line bg-card mb-4 flex flex-wrap items-end gap-3 rounded-xl border p-4"
        >
          <div className="flex flex-col gap-1">
            <label htmlFor="view-name" className="text-caption text-fg-muted">
              View Name
            </label>
            <Input
              id="view-name"
              placeholder="e.g. High priority bugs"
              value={newViewName}
              onChange={(e) => setNewViewName(e.target.value)}
              className="w-52"
              autoFocus
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="view-vis" className="text-caption text-fg-muted">
              Visibility
            </label>
            <NativeSelect
              id="view-vis"
              value={newViewVisibility}
              onChange={(e) =>
                setNewViewVisibility(e.target.value as 'personal' | 'shared')
              }
            >
              <option value="personal">Personal (only me)</option>
              <option value="shared">Shared (entire team)</option>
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
              onClick={() => setIsCreating(false)}
            >
              Cancel
            </Button>
          </div>
          {error ? (
            <span role="alert" className="text-bad-fg text-xs">
              {error}
            </span>
          ) : null}
        </form>
      ) : null}
    </>
  )
}

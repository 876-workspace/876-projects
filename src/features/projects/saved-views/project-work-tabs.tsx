'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { SavedView } from '@876/projects/contracts'
import { createIssueFilter, type IssueFilter } from '@876/projects/contracts'
import { CheckCircleIcon } from '@/components/ui/icons'
import {
  ActiveFilterChips,
  FilterField,
  ListFilterMenu,
  type ActiveFilterChip,
} from '@/components/patterns/list-filter-menu'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import {
  ViewHeading,
  type ViewHeadingSection,
} from '@/design-system/data/view-heading'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import type { DropdownAction } from '@/design-system/layout/floating-actions'
import { Button } from '@/design-system/primitives/button'

export type ParticipatingTeam = {
  teamId: string
  key: string
  name: string
}

export type ProjectWorkTabsProps = {
  title?: string
  projectId: string
  currentView: string
  savedViews: SavedView[]
  participatingTeams: ParticipatingTeam[]
  selectedTeamId?: string
  currentFilters?: IssueFilter
  canEdit: boolean
  newIssueHref?: string
}

const SYSTEM_VIEWS = [
  { id: 'all', label: 'All' },
  { id: 'mine', label: 'My work' },
  { id: 'blocked', label: 'Blocked' },
  { id: 'agent-active', label: 'Agent active' },
  { id: 'needs-verification', label: 'Needs verification' },
] as const

export function ProjectWorkTabs({
  title = 'Issues',
  projectId,
  currentView,
  savedViews,
  participatingTeams,
  selectedTeamId,
  currentFilters,
  canEdit,
  newIssueHref,
}: ProjectWorkTabsProps) {
  const router = useRouter()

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

  function buildHref(viewId: string, teamId?: string) {
    const params = new URLSearchParams()
    if (viewId && viewId !== 'all') {
      params.set('view', viewId)
    }
    const team = teamId !== undefined ? teamId : selectedTeamId
    if (team) {
      params.set('team', team)
    }
    const qs = params.toString()
    return `${basePath}${qs ? `?${qs}` : ''}`
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    if (!newViewName.trim()) return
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

  const sections: ViewHeadingSection[] = [
    {
      label: 'DEFAULT VIEWS',
      views: SYSTEM_VIEWS.map((tab) => ({
        value: tab.id,
        label: tab.label,
        href: buildHref(tab.id),
      })),
    },
    ...(savedViews.length > 0
      ? [
          {
            label: 'SAVED VIEWS',
            views: savedViews.map((view) => ({
              value: view.id,
              label: view.name,
              href: buildHref(view.id),
            })),
          },
        ]
      : []),
  ]

  const activeSavedIndex = savedViews.findIndex((v) => v.id === currentView)
  const activeSavedView =
    activeSavedIndex >= 0 ? savedViews[activeSavedIndex] : undefined

  const dropdownActions: DropdownAction[] = []
  if (canEdit) {
    dropdownActions.push({
      label: 'Save view',
      onClick: () => {
        setIsCreating(true)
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
    if (activeSavedIndex > 0) {
      dropdownActions.push({
        label: 'Move left',
        onClick: () => handleReorder(activeSavedView.id, activeSavedIndex - 1),
      })
    }
    if (activeSavedIndex < savedViews.length - 1) {
      dropdownActions.push({
        label: 'Move right',
        onClick: () => handleReorder(activeSavedView.id, activeSavedIndex + 1),
      })
    }
    dropdownActions.push({
      label:
        activeSavedView.visibility === 'shared'
          ? 'Make personal'
          : 'Share with team',
      onClick: () => handleToggleVisibility(activeSavedView),
    })
    dropdownActions.push({
      label: 'Delete view',
      icon: 'delete',
      destructive: true,
      separator: true,
      onClick: () => handleDelete(activeSavedView.id),
    })
  }

  const selectedTeam = selectedTeamId
    ? participatingTeams.find((team) => team.teamId === selectedTeamId)
    : undefined

  const chips: ActiveFilterChip[] = selectedTeam
    ? [
        {
          id: 'team',
          field: 'Team',
          value: `${selectedTeam.name} (${selectedTeam.key})`,
          onRemove: () => router.push(buildHref(currentView, '')),
          removeLabel: 'Remove team filter',
        },
      ]
    : []

  const filterControl =
    participatingTeams.length > 0 ? (
      <ListFilterMenu
        label="Filter"
        activeCount={chips.length}
        onClear={
          chips.length > 0
            ? () => router.push(buildHref(currentView, ''))
            : undefined
        }
      >
        <FilterField label="Team" htmlFor="project-issues-team-filter">
          <NativeSelect
            id="project-issues-team-filter"
            aria-label="Team"
            value={selectedTeamId ?? ''}
            onChange={(e) =>
              router.push(buildHref(currentView, e.target.value))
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
      </ListFilterMenu>
    ) : undefined

  return (
    <>
      <ResourceToolbar
        titleView={
          <ViewHeading
            label={title}
            paramKey="view"
            basePath={basePath}
            defaultValue="all"
            value={currentView}
            sections={sections}
          />
        }
        controls={filterControl}
        primaryLabel={newIssueHref ? 'New issue' : undefined}
        primaryHref={newIssueHref}
        dropdownActions={dropdownActions}
        filters={
          chips.length > 0 ? (
            <ActiveFilterChips
              chips={chips}
              onClearAll={() => router.push(buildHref(currentView, ''))}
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
          {error ? <span className="text-bad-fg text-xs">{error}</span> : null}
        </form>
      ) : null}
    </>
  )
}

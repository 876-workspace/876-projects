'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import type { SavedView } from '@876/projects/contracts'
import { createIssueFilter, type IssueFilter } from '@876/projects/contracts'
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
import {
  MoreHorizontalIcon,
  Plus,
  CheckCircleIcon,
  Globe,
  Lock,
} from '@/components/ui/icons'

export type ParticipatingTeam = {
  teamId: string
  key: string
  name: string
}

export type ProjectWorkTabsProps = {
  projectId: string
  currentView: string
  savedViews: SavedView[]
  participatingTeams: ParticipatingTeam[]
  selectedTeamId?: string
  currentFilters?: IssueFilter
  canEdit: boolean
}

const SYSTEM_VIEWS = [
  { id: 'all', label: 'All' },
  { id: 'mine', label: 'My work' },
  { id: 'blocked', label: 'Blocked' },
  { id: 'agent-active', label: 'Agent active' },
  { id: 'needs-verification', label: 'Needs verification' },
] as const

export function ProjectWorkTabs({
  projectId,
  currentView,
  savedViews,
  participatingTeams,
  selectedTeamId,
  currentFilters,
  canEdit,
}: ProjectWorkTabsProps) {
  const router = useRouter()
  const searchParams = useSearchParams()

  const [isCreating, setIsCreating] = useState(false)
  const [newViewName, setNewViewName] = useState('')
  const [newViewVisibility, setNewViewVisibility] = useState<
    'personal' | 'shared'
  >('personal')
  const [editingViewId, setEditingViewId] = useState<string | null>(null)
  const [renamedTitle, setRenamedTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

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
    return `/projects/${encodeURIComponent(projectId)}/issues${qs ? `?${qs}` : ''}`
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

  return (
    <div className="flex flex-col gap-3">
      {/* SavedView / System view tab rail */}
      <div className="border-line flex flex-wrap items-center justify-between gap-2 border-b pb-1">
        <nav
          aria-label="Work views"
          className="flex flex-wrap items-center gap-1"
        >
          {SYSTEM_VIEWS.map((tab) => {
            const isActive = currentView === tab.id
            return (
              <Link
                key={tab.id}
                href={buildHref(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`inline-flex min-h-[44px] items-center rounded-sm px-3.5 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-surface text-fg border-info border-b-2 font-semibold shadow-xs'
                    : 'text-fg-muted hover:text-fg hover:bg-surface-2'
                }`}
              >
                {tab.label}
              </Link>
            )
          })}

          {savedViews.map((view, index) => {
            const isActive = currentView === view.id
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
                    className="h-8 w-36 text-xs"
                    autoFocus
                  />
                  <ProjectsButton
                    size="sm"
                    onClick={() => handleRename(view.id)}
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
                    ? 'bg-surface text-fg border-info border-b-2 font-semibold shadow-xs'
                    : 'text-fg-muted hover:text-fg hover:bg-surface-2'
                }`}
              >
                <Link
                  href={buildHref(view.id)}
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
                    className="focus-visible:outline-info text-fg-muted hover:text-fg inline-flex size-11 items-center justify-center rounded-sm focus-visible:outline-2"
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
                      {index > 0 && (
                        <ProjectsMenuItem
                          onClick={() => handleReorder(view.id, index - 1)}
                        >
                          Move left
                        </ProjectsMenuItem>
                      )}
                      {index < savedViews.length - 1 && (
                        <ProjectsMenuItem
                          onClick={() => handleReorder(view.id, index + 1)}
                        >
                          Move right
                        </ProjectsMenuItem>
                      )}
                      <ProjectsMenuItem
                        onClick={() => handleToggleVisibility(view)}
                      >
                        {view.visibility === 'shared'
                          ? 'Make personal'
                          : 'Share with team'}
                      </ProjectsMenuItem>
                      <ProjectsMenuItem
                        className="text-danger focus:text-danger"
                        onClick={() => handleDelete(view.id)}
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

        {canEdit && !isCreating && (
          <ProjectsButton
            size="sm"
            variant="ghost"
            onClick={() => {
              setIsCreating(true)
              setNewViewName('')
            }}
            className="min-h-[44px]"
          >
            <Plus className="size-3.5" />
            Save view
          </ProjectsButton>
        )}
      </div>

      {/* Inline Create SavedView panel */}
      {isCreating && (
        <form
          onSubmit={handleCreate}
          className="border-line bg-surface flex flex-wrap items-center gap-3 rounded-md border p-3"
        >
          <div className="flex flex-col gap-1">
            <label htmlFor="view-name" className="text-caption text-fg-muted">
              View Name
            </label>
            <ProjectsInput
              id="view-name"
              placeholder="e.g. High priority bugs"
              value={newViewName}
              onChange={(e) => setNewViewName(e.target.value)}
              className="h-9 w-52"
              autoFocus
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="view-vis" className="text-caption text-fg-muted">
              Visibility
            </label>
            <select
              id="view-vis"
              value={newViewVisibility}
              onChange={(e) =>
                setNewViewVisibility(e.target.value as 'personal' | 'shared')
              }
              className="border-line bg-surface text-fg h-9 rounded-sm border px-2 text-sm"
            >
              <option value="personal">Personal (only me)</option>
              <option value="shared">Shared (entire team)</option>
            </select>
          </div>
          <div className="flex items-end gap-2 pt-5">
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
              onClick={() => setIsCreating(false)}
            >
              Cancel
            </ProjectsButton>
          </div>
          {error && <span className="text-danger text-xs">{error}</span>}
        </form>
      )}

      {/* Participating Teams filter chips */}
      {participatingTeams.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-caption text-fg-muted mr-1 font-medium">
            Teams:
          </span>
          {participatingTeams.map((team) => {
            const isSelected = selectedTeamId === team.teamId
            return (
              <button
                key={team.teamId}
                type="button"
                onClick={() => {
                  const nextTeam = isSelected ? undefined : team.teamId
                  router.push(buildHref(currentView, nextTeam))
                }}
                data-active={isSelected}
                className={`focus-visible:outline-info inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-2 ${
                  isSelected
                    ? 'border-info bg-info/10 text-fg font-semibold'
                    : 'border-line bg-surface text-fg-muted hover:border-line-hover hover:text-fg'
                }`}
              >
                <span>{team.name}</span>
                <span className="text-fg-subtle text-[10px]">({team.key})</span>
                {isSelected && (
                  <span className="text-info ml-1 font-bold">×</span>
                )}
              </button>
            )
          })}
          {selectedTeamId && (
            <button
              type="button"
              onClick={() => router.push(buildHref(currentView, ''))}
              className="text-caption text-info hover:underline"
            >
              Clear team filter
            </button>
          )}
        </div>
      )}
    </div>
  )
}

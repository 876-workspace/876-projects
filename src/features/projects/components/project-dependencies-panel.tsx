'use client'

import { recordDisplayName } from '@/lib/records/display-name'
import { useState } from 'react'
import { request } from '@/lib/client/request'
import { Card, CardContent } from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'
import { ActionButton } from '@/design-system/primitives/action-button'
import { RecordSelect } from '@/features/pickers/record-select'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

export type DependencyProjectSummary = {
  id: string
  key: string
  name: string
  status: string
  health: string
  targetDate: number | null
}

export type ProjectDependencyItem = {
  id: string
  projectId: string
  dependsOnProjectId: string
  note: string | null
  createdByUserId?: string | null
  createdAt?: number
  project?: DependencyProjectSummary
}

export type ProjectCandidateOption = {
  id: string
  key: string
  name: string
}

const TERMINAL_PROJECT_STATUSES = new Set(['completed', 'canceled'])

export function isBlockingDependencyStatus(
  status: string | undefined
): boolean {
  if (!status) return true
  return !TERMINAL_PROJECT_STATUSES.has(status)
}

export function formatDependencyStatusLabel(status: string | undefined): {
  glyph: string
  statusLabel: string
  stateText: string
} {
  switch (status) {
    case 'completed':
      return {
        glyph: '✓',
        statusLabel: 'Completed',
        stateText: 'Resolved prerequisite',
      }
    case 'canceled':
      return {
        glyph: '—',
        statusLabel: 'Canceled',
        stateText: 'Canceled prerequisite',
      }
    case 'paused':
      return {
        glyph: '!',
        statusLabel: 'Paused',
        stateText: 'Active blocker',
      }
    case 'active':
      return {
        glyph: '●',
        statusLabel: 'Active',
        stateText: 'Active blocker',
      }
    default:
      return {
        glyph: '○',
        statusLabel: status
          ? status.charAt(0).toUpperCase() + status.slice(1)
          : 'Planned',
        stateText: 'Active blocker',
      }
  }
}

export function ProjectDependenciesPanel({
  projectId,
  dependsOn,
  dependedOnBy,
  availableProjects = [],
  canEdit = false,
  onAddDependency,
  onRemoveDependency,
}: {
  projectId: string
  dependsOn: ProjectDependencyItem[]
  dependedOnBy: ProjectDependencyItem[]
  availableProjects?: ProjectCandidateOption[]
  canEdit?: boolean
  onAddDependency?: (input: {
    dependsOnProjectId: string
    note: string | null
  }) => Promise<void> | void
  onRemoveDependency?: (dependencyId: string) => Promise<void> | void
}) {
  const unsaved = useUnsavedChanges()
  const [selectedProjectId, setSelectedProjectId] = useState('')
  const [note, setNote] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const existingUpstreamIds = new Set([
    projectId,
    ...dependsOn.map((edge) => edge.dependsOnProjectId),
  ])
  const selectableProjects = availableProjects.filter(
    (candidate) => !existingUpstreamIds.has(candidate.id)
  )

  async function handleAdd(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedProjectId || pending) return
    setPending(true)
    setError(null)
    const trimmedNote = note.trim() === '' ? null : note.trim()
    try {
      if (onAddDependency) {
        await onAddDependency({
          dependsOnProjectId: selectedProjectId,
          note: trimmedNote,
        })
      } else {
        const result = await request<unknown>(
          `/api/projects/${encodeURIComponent(projectId)}/dependencies`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              dependsOnProjectId: selectedProjectId,
              note: trimmedNote,
            }),
          }
        )
        if (result.error) {
          setError(result.error.message)
          return
        }
      }
      unsaved.markClean()
      setSelectedProjectId('')
      setNote('')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'The project dependency could not be added.'
      )
    } finally {
      setPending(false)
    }
  }

  async function handleRemove(dependencyId: string) {
    if (pending) return
    setPending(true)
    setError(null)
    try {
      if (onRemoveDependency) {
        await onRemoveDependency(dependencyId)
      } else {
        const result = await request<unknown>(
          `/api/projects/${encodeURIComponent(projectId)}/dependencies/${encodeURIComponent(dependencyId)}`,
          { method: 'DELETE' }
        )
        if (result.error) {
          setError(result.error.message)
        }
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'The project dependency could not be removed.'
      )
    } finally {
      setPending(false)
    }
  }

  const activeBlockerCount = dependsOn.filter((edge) =>
    isBlockingDependencyStatus(edge.project?.status)
  ).length

  return (
    <Card>
      <CardContent>
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-fg text-small font-semibold">
                Project dependencies
              </h2>
              <p className="text-fg-muted text-caption mt-1">
                Directed prerequisites (depends on) and downstream projects
                (depended on by).
              </p>
            </div>
            <span
              className="rounded-control border-line bg-surface-muted text-fg text-caption inline-flex min-h-11 items-center gap-1.5 border px-3 py-1.5 font-medium"
              aria-label="Active dependency blockers"
            >
              <span aria-hidden="true">
                {activeBlockerCount > 0 ? '!' : '✓'}
              </span>
              <span>
                {activeBlockerCount === 0
                  ? '0 active blockers'
                  : `${activeBlockerCount} active ${activeBlockerCount === 1 ? 'blocker' : 'blockers'}`}
              </span>
            </span>
          </div>

          {error ? (
            <Callout
              tone="negative"
              role="alert"
              label="Dependency update failed"
            >
              {error}
            </Callout>
          ) : null}

          <div className="grid gap-4 md:grid-cols-2">
            <section
              aria-labelledby="depends-on-heading"
              className="flex flex-col gap-2"
            >
              <h3
                id="depends-on-heading"
                className="text-fg text-caption font-semibold tracking-wide uppercase"
              >
                Depends on ({dependsOn.length})
              </h3>
              {dependsOn.length === 0 ? (
                <p className="text-fg-muted text-caption">
                  No upstream project dependencies.
                </p>
              ) : (
                <ul className="divide-line divide-y">
                  {dependsOn.map((edge) => {
                    const target = edge.project
                    const statusMeta = formatDependencyStatusLabel(
                      target?.status
                    )
                    const targetName = target
                      ? `${target.key} · ${target.name}`
                      : edge.dependsOnProjectId
                    return (
                      <li
                        key={edge.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                      >
                        <div className="flex flex-col gap-1">
                          <a
                            href={`/projects/${encodeURIComponent(edge.dependsOnProjectId)}`}
                            className="text-fg text-small inline-flex min-h-11 items-center font-medium underline-offset-2 hover:underline"
                          >
                            {targetName}
                          </a>
                          <div className="text-fg-muted text-caption flex flex-wrap items-center gap-2">
                            <span>
                              <span aria-hidden="true">
                                {statusMeta.glyph}{' '}
                              </span>
                              Status: {statusMeta.statusLabel} (
                              {statusMeta.stateText})
                            </span>
                            {edge.note ? (
                              <span>· Note: {edge.note}</span>
                            ) : null}
                          </div>
                        </div>
                        {canEdit ? (
                          <ActionButton
                            type="button"
                            variant="secondary"
                            className="min-h-11 min-w-11 px-3"
                            busy={pending}
                            aria-label={`Remove dependency on ${recordDisplayName(target?.name, 'unavailable project', edge.dependsOnProjectId)}`}
                            onClick={() => void handleRemove(edge.id)}
                          >
                            Remove
                          </ActionButton>
                        ) : null}
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

            <section
              aria-labelledby="depended-on-by-heading"
              className="flex flex-col gap-2"
            >
              <h3
                id="depended-on-by-heading"
                className="text-fg text-caption font-semibold tracking-wide uppercase"
              >
                Depended on by ({dependedOnBy.length})
              </h3>
              {dependedOnBy.length === 0 ? (
                <p className="text-fg-muted text-caption">
                  No downstream projects depend on this project.
                </p>
              ) : (
                <ul className="divide-line divide-y">
                  {dependedOnBy.map((edge) => {
                    const dependent = edge.project
                    const statusMeta = formatDependencyStatusLabel(
                      dependent?.status
                    )
                    const dependentName = dependent
                      ? `${dependent.key} · ${dependent.name}`
                      : edge.projectId
                    return (
                      <li
                        key={edge.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                      >
                        <div className="flex flex-col gap-1">
                          <a
                            href={`/projects/${encodeURIComponent(edge.projectId)}`}
                            className="text-fg text-small inline-flex min-h-11 items-center font-medium underline-offset-2 hover:underline"
                          >
                            {dependentName}
                          </a>
                          <div className="text-fg-muted text-caption flex flex-wrap items-center gap-2">
                            <span>
                              <span aria-hidden="true">
                                {statusMeta.glyph}{' '}
                              </span>
                              Status: {statusMeta.statusLabel}
                            </span>
                            {edge.note ? (
                              <span>· Note: {edge.note}</span>
                            ) : null}
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          </div>

          {canEdit ? (
            <form
              {...unsaved.formProps}
              className="border-line flex flex-wrap items-end gap-3 border-t pt-3"
              onSubmit={(event) => void handleAdd(event)}
            >
              {unsaved.prompt}
              <label className="text-fg text-caption flex min-w-56 flex-col gap-1.5 font-medium">
                Depends on project
                <RecordSelect
                  kind="project"
                  className="min-h-11"
                  aria-label="Depends on project"
                  required
                  value={selectedProjectId}
                  onValueChange={(next) => setSelectedProjectId(next)}
                  options={selectableProjects.map((item) => ({
                    value: item.id,
                    name: `${item.key} · ${item.name}`,
                  }))}
                  placeholder="Choose a project"
                  offers={(id) =>
                    id !== projectId && !existingUpstreamIds.has(id)
                  }
                />
              </label>
              <label className="text-fg text-caption flex min-w-56 flex-1 flex-col gap-1.5 font-medium">
                Dependency note (optional)
                <input
                  type="text"
                  aria-label="Dependency note"
                  maxLength={500}
                  placeholder="Why this prerequisite is needed"
                  className="rounded-control border-line bg-raised min-h-11 border px-3 py-2"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                />
              </label>
              <ActionButton
                type="submit"
                className="min-h-11 min-w-11 px-4"
                busy={pending}
                disabled={!selectedProjectId}
              >
                Add dependency
              </ActionButton>
            </form>
          ) : null}
        </div>
      </CardContent>
    </Card>
  )
}

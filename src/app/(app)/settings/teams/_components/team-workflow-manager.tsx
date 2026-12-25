'use client'

import { useState } from 'react'
import type { WorkflowState } from '@876/projects/contracts'
import { request } from '@/lib/client/request'
import { Card, CardContent } from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

const CATEGORIES = [
  { value: 'backlog', label: 'Backlog' },
  { value: 'unstarted', label: 'Unstarted' },
  { value: 'started', label: 'Started' },
  { value: 'completed', label: 'Completed' },
  { value: 'canceled', label: 'Canceled' },
] as const
type Category = (typeof CATEGORIES)[number]['value']
type Archived = { archived: true; movedIssueCount: number }

const categoryLabel = (value: string) =>
  CATEGORIES.find((item) => item.value === value)?.label ?? value
const sortStates = (states: WorkflowState[]) =>
  [...states].sort((a, b) => a.position - b.position)
const slug = (name: string) =>
  name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

function errorMessage(error: { code: string; message: string }): string {
  if (
    error.code === 'projects/team-not-found' ||
    error.code === 'projects/not-found'
  )
    return 'This Team or workflow state was not found, or you cannot manage this Team.'
  if (error.code === 'projects/team-workflow-not-customized')
    return 'This Team still uses the default workflow. Customize it first.'
  if (error.code === 'projects/workflow-state-replacement-invalid')
    return 'Choose a different replacement state from this Team workflow.'
  return error.message
}

export function TeamWorkflowManager({
  teamId,
  initialStates,
  canManage,
  loadError = null,
}: {
  teamId: string
  initialStates: WorkflowState[]
  canManage: boolean
  loadError?: string | null
}) {
  const unsaved2 = useUnsavedChanges()
  const unsaved = useUnsavedChanges()
  const [states, setStates] = useState(() =>
    sortStates(initialStates.filter((state) => !state.archivedAt))
  )
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editing, setEditing] = useState<{
    id: string
    name: string
    color: string
  } | null>(null)
  const [archiving, setArchiving] = useState<{
    id: string
    replacementId: string
  } | null>(null)
  const [draft, setDraft] = useState<{
    name: string
    category: Category
    color: string
  }>({ name: '', category: 'started', color: '#6b7280' })

  const base = `/api/teams/${encodeURIComponent(teamId)}/workflow-states`

  async function call<T>(
    path: string,
    method: string,
    body?: unknown
  ): Promise<T | null> {
    setPending(true)
    setError(null)
    setNotice(null)
    try {
      const result = await request<T>(path, {
        method,
        headers: body ? { 'content-type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      })
      if (result.error) {
        setError(errorMessage(result.error))
        return null
      }
      return result.data
    } catch {
      setError(
        'The workflow could not be changed. Check your connection and try again.'
      )
      return null
    } finally {
      setPending(false)
    }
  }

  const replaceState = (next: WorkflowState) =>
    setStates((current) =>
      sortStates(
        current.map((state) =>
          state.id === next.id
            ? next
            : next.isDefault && state.category === next.category
              ? { ...state, isDefault: false }
              : state
        )
      )
    )

  async function customize() {
    const result = await call<WorkflowState[]>(`${base}/customize`, 'POST')
    if (result) {
      setStates(sortStates(result.filter((state) => !state.archivedAt)))
      setNotice('This Team now has its own workflow.')
    }
  }

  async function addState() {
    const name = draft.name.trim()
    const key = slug(name)
    if (!name || !key) return setError('Enter a name for the state.')
    const result = await call<WorkflowState>(base, 'POST', {
      key,
      name,
      category: draft.category,
      color: draft.color,
    })
    if (result) {
      unsaved2.markClean()
      setStates((current) => sortStates([...current, result]))
      setDraft({ ...draft, name: '' })
      setNotice(`Added ${result.name}.`)
    }
  }

  async function saveEdit() {
    if (!editing) return
    const name = editing.name.trim()
    if (!name) return setError('Enter a name for the state.')
    const result = await call<WorkflowState>(
      `${base}/${encodeURIComponent(editing.id)}`,
      'PATCH',
      { name, color: editing.color }
    )
    if (result) {
      unsaved.markClean()
      replaceState(result)
      setEditing(null)
    }
  }

  async function setDefault(state: WorkflowState) {
    const result = await call<WorkflowState>(
      `${base}/${encodeURIComponent(state.id)}`,
      'PATCH',
      { isDefault: true }
    )
    if (result) {
      replaceState(result)
      setNotice(
        `${result.name} is now the default ${categoryLabel(result.category).toLowerCase()} state.`
      )
    }
  }

  async function move(state: WorkflowState, direction: -1 | 1) {
    const peers = states.filter((item) => item.category === state.category)
    const target =
      peers[peers.findIndex((item) => item.id === state.id) + direction]
    if (!target) return
    const ids = states.map((item) => item.id)
    const from = ids.indexOf(state.id)
    const to = ids.indexOf(target.id)
    ids[from] = target.id
    ids[to] = state.id
    const result = await call<WorkflowState[]>(`${base}/reorder`, 'POST', {
      stateIds: ids,
    })
    if (result) setStates(sortStates(result.filter((item) => !item.archivedAt)))
  }

  async function archive(state: WorkflowState, replacementStateId?: string) {
    const result = await call<Archived>(
      `${base}/${encodeURIComponent(state.id)}/archive`,
      'POST',
      replacementStateId ? { replacementStateId } : {}
    )
    if (result) {
      setStates((current) => current.filter((item) => item.id !== state.id))
      setArchiving(null)
      setNotice(
        `Archived ${state.name}. ${result.movedIssueCount} ${result.movedIssueCount === 1 ? 'Issue was' : 'Issues were'} moved.`
      )
    }
  }

  async function requestArchive(state: WorkflowState) {
    setPending(true)
    setError(null)
    setNotice(null)
    let result
    try {
      result = await request<Archived>(
        `${base}/${encodeURIComponent(state.id)}/archive`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: '{}',
        }
      )
    } catch {
      setPending(false)
      return setError(
        'The workflow could not be changed. Check your connection and try again.'
      )
    }
    setPending(false)
    if (result.error) {
      if (
        result.error.code === 'projects/workflow-state-replacement-required'
      ) {
        setArchiving({ id: state.id, replacementId: '' })
        return setError(
          `${state.name} holds Issues. Choose a replacement state to move them to.`
        )
      }
      return setError(errorMessage(result.error))
    }
    setStates((current) => current.filter((item) => item.id !== state.id))
    setNotice(
      `Archived ${state.name}. ${result.data.movedIssueCount} ${result.data.movedIssueCount === 1 ? 'Issue was' : 'Issues were'} moved.`
    )
  }

  return (
    <Card>
      <CardContent>
        <h2 className="text-fg text-small font-semibold">Workflow</h2>
        <p className="text-fg-muted text-caption mt-1">
          The states Issues in this Team move through. Teams without their own
          states use the workspace defaults.
        </p>
        <div aria-live="polite">
          {loadError ? (
            <div className="mt-3">
              <Callout
                tone="negative"
                role="alert"
                label="Workflow could not be loaded"
              >
                {loadError}
              </Callout>
            </div>
          ) : null}
          {error ? (
            <div className="mt-3">
              <Callout
                tone="negative"
                role="alert"
                label="Workflow not changed"
              >
                {error}
              </Callout>
            </div>
          ) : null}
          {notice ? (
            <p className="text-fg text-caption mt-3" role="status">
              {notice}
            </p>
          ) : null}
        </div>

        {states.length === 0 && !loadError ? (
          <div className="mt-3">
            <p className="text-fg-muted text-caption">
              This Team uses the workspace default workflow.
            </p>
            {canManage ? (
              <Button
                type="button"
                className="mt-3"
                loading={pending}
                onClick={customize}
              >
                Customize workflow for this Team
              </Button>
            ) : (
              <p className="text-fg-muted text-caption mt-1">
                Only Team owners can customize it.
              </p>
            )}
          </div>
        ) : null}

        {CATEGORIES.map((category) => {
          const group = states.filter(
            (state) => state.category === category.value
          )
          if (!group.length) return null
          return (
            <section
              key={category.value}
              aria-label={`${category.label} states`}
              className="mt-4"
            >
              <h3 className="text-fg-muted text-caption font-medium">
                {category.label}
              </h3>
              <ul className="divide-line mt-1 divide-y">
                {group.map((state, index) => (
                  <li
                    key={state.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-2"
                  >
                    {editing?.id === state.id ? (
                      <form
                        {...unsaved.formProps}
                        className="flex flex-wrap items-center gap-2"
                        onSubmit={(event) => {
                          event.preventDefault()
                          void saveEdit()
                        }}
                      >
                        {unsaved.prompt}
                        <Input
                          aria-label={`Name for ${state.name}`}
                          value={editing.name}
                          onChange={(event) =>
                            setEditing({ ...editing, name: event.target.value })
                          }
                          required
                        />
                        <input
                          type="color"
                          aria-label={`Color for ${state.name}`}
                          value={editing.color}
                          onChange={(event) =>
                            setEditing({
                              ...editing,
                              color: event.target.value,
                            })
                          }
                        />
                        <ActionButton type="submit" busy={pending}>
                          Save
                        </ActionButton>
                        <Button
                          type="button"
                          variant="ghost"
                          disabled={pending}
                          onClick={() =>
                            unsaved.requestLeave(() => setEditing(null))
                          }
                        >
                          Cancel
                        </Button>
                      </form>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="inline-block size-3 rounded-full border"
                          style={{ backgroundColor: state.color }}
                        />
                        <span className="text-fg text-small">{state.name}</span>
                        <span className="text-fg-muted text-caption">
                          {category.label}, color {state.color}
                        </span>
                        {state.isDefault ? (
                          <span className="text-fg text-caption font-medium">
                            Default
                          </span>
                        ) : null}
                      </div>
                    )}
                    {canManage && editing?.id !== state.id ? (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={pending || index === 0}
                          aria-label={`Move ${state.name} up`}
                          onClick={() => move(state, -1)}
                        >
                          Up
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={pending || index === group.length - 1}
                          aria-label={`Move ${state.name} down`}
                          onClick={() => move(state, 1)}
                        >
                          Down
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={pending}
                          aria-label={`Edit ${state.name}`}
                          onClick={() =>
                            setEditing({
                              id: state.id,
                              name: state.name,
                              color: state.color,
                            })
                          }
                        >
                          Edit
                        </Button>
                        {!state.isDefault ? (
                          <ActionButton
                            type="button"
                            variant="secondary"
                            busy={pending}
                            aria-label={`Set ${state.name} as default`}
                            onClick={() => setDefault(state)}
                          >
                            Set default
                          </ActionButton>
                        ) : null}
                        <ActionButton
                          type="button"
                          variant="secondary"
                          busy={pending}
                          disabled={states.length < 2}
                          aria-label={`Archive ${state.name}`}
                          onClick={() => requestArchive(state)}
                        >
                          Archive
                        </ActionButton>
                      </div>
                    ) : null}
                    {archiving?.id === state.id ? (
                      <div className="rounded-control border-line bg-filled w-full border p-3">
                        <label className="text-fg text-caption flex flex-col gap-1.5 font-medium">
                          Replacement state for {state.name}
                          <NativeSelect
                            value={archiving.replacementId}
                            onChange={(event) =>
                              setArchiving({
                                ...archiving,
                                replacementId: event.target.value,
                              })
                            }
                          >
                            <option value="">Choose a replacement</option>
                            {states
                              .filter((item) => item.id !== state.id)
                              .map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.name} ({categoryLabel(item.category)})
                                </option>
                              ))}
                          </NativeSelect>
                        </label>
                        <div className="mt-3 flex gap-2">
                          <ActionButton
                            type="button"
                            busy={pending}
                            disabled={!archiving.replacementId}
                            onClick={() =>
                              archive(state, archiving.replacementId)
                            }
                          >
                            Archive and move Issues
                          </ActionButton>
                          <Button
                            type="button"
                            variant="ghost"
                            disabled={pending}
                            onClick={() => setArchiving(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          )
        })}

        {canManage && states.length > 0 ? (
          <form
            {...unsaved2.formProps}
            className="mt-4 flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              void addState()
            }}
          >
            {unsaved2.prompt}
            <label className="text-fg text-caption flex min-w-48 flex-col gap-1.5 font-medium">
              State name
              <Input
                value={draft.name}
                onChange={(event) =>
                  setDraft({ ...draft, name: event.target.value })
                }
                required
              />
            </label>
            <label className="text-fg text-caption flex flex-col gap-1.5 font-medium">
              Category
              <NativeSelect
                value={draft.category}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    category: event.target.value as Category,
                  })
                }
              >
                {CATEGORIES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </NativeSelect>
            </label>
            <label className="text-fg text-caption flex flex-col gap-1.5 font-medium">
              Color
              <input
                type="color"
                value={draft.color}
                onChange={(event) =>
                  setDraft({ ...draft, color: event.target.value })
                }
              />
            </label>
            <ActionButton type="submit" busy={pending}>
              Add state
            </ActionButton>
          </form>
        ) : null}
      </CardContent>
    </Card>
  )
}

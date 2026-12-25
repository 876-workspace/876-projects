'use client'

import type { Goal, Project, TaskList } from '@876/projects/contracts'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useMemo, useState, type FormEvent } from 'react'

import { taskListsClient } from '@/lib/client'
import { Callout } from '@/design-system/data/callout'
import { FormRow } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { Textarea } from '@/design-system/forms/textarea'
import { Button } from '@/design-system/primitives/button'
import { RecordSelect } from '@/features/pickers/record-select'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

export type TaskListMemberOption = { userId: string; label: string }

type Props =
  | {
      mode: 'create'
      projects: readonly Project[]
      goals: readonly Goal[]
      members: readonly TaskListMemberOption[]
      defaultProjectId?: string
      taskList?: never
    }
  | {
      mode: 'edit'
      projects: readonly Project[]
      goals: readonly Goal[]
      members: readonly TaskListMemberOption[]
      defaultProjectId?: never
      taskList: TaskList
    }

function dateInput(timestamp: number | null | undefined) {
  if (!timestamp) return ''
  return new Date(timestamp * 1000).toISOString().slice(0, 10)
}

function dateTimestamp(value: string) {
  if (!value) return null
  return Math.floor(new Date(`${value}T00:00:00Z`).getTime() / 1000)
}

export function TaskListForm(props: Props) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const editing = props.mode === 'edit'
  const taskList = editing ? props.taskList : null
  const [projectId, setProjectId] = useState(
    taskList?.projectId ?? props.defaultProjectId ?? props.projects[0]?.id ?? ''
  )
  const [goalId, setGoalId] = useState(taskList?.goalId ?? '')
  const [name, setName] = useState(taskList?.name ?? '')
  const [description, setDescription] = useState(taskList?.description ?? '')
  const [ownerUserId, setOwnerUserId] = useState(taskList?.ownerUserId ?? '')
  const [startDate, setStartDate] = useState(dateInput(taskList?.startDate))
  const [targetDate, setTargetDate] = useState(dateInput(taskList?.targetDate))
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)

  const availableGoals = useMemo(
    () => props.goals.filter((goal) => goal.projectId === projectId),
    [props.goals, projectId]
  )

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim() || (!editing && !projectId) || pending) return

    setPending(true)
    setError(null)

    const common = {
      name: name.trim(),
      description: description.trim() || null,
      goalId: goalId || null,
      ownerUserId: ownerUserId || null,
      startDate: dateTimestamp(startDate),
      targetDate: dateTimestamp(targetDate),
    }

    const result = editing
      ? await taskListsClient.update(props.taskList.id, common)
      : await taskListsClient.create({ ...common, projectId })

    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/task-list-save-failed',
          message: 'The task list could not be saved.',
        }
      )
      return
    }

    unsaved.markClean()
    router.push(`/projects/${encodeURIComponent(result.data.projectId)}`)
    router.refresh()
  }

  return (
    <form
      {...unsaved.formProps}
      onSubmit={onSubmit}
      className="flex max-w-3xl flex-col gap-5"
    >
      {unsaved.prompt}
      {error ? (
        <Callout tone="negative" role="alert" label="Task list not saved">
          {error.message}
        </Callout>
      ) : null}

      {!editing ? (
        <FormRow label="Project" htmlFor="task-list-project" required>
          <RecordSelect
            kind="project"
            id="task-list-project"
            value={projectId}
            onValueChange={(next) => {
              setProjectId(next)
              setGoalId('')
            }}
            options={props.projects.map((item) => ({
              value: item.id,
              name: item.name,
            }))}
            placeholder={
              props.projects.length === 0
                ? 'No projects available'
                : 'Select a project'
            }
          />
        </FormRow>
      ) : null}

      <FormRow label="Goal" htmlFor="task-list-goal">
        <RecordSelect
          kind="goal"
          id="task-list-goal"
          disabled={!projectId}
          value={goalId}
          onValueChange={(next) => setGoalId(next)}
          options={availableGoals.map((item) => ({
            value: item.id,
            name: item.name,
          }))}
          placeholder="No goal"
          clearLabel="No goal"
          projectId={projectId}
        />
      </FormRow>

      <FormRow label="Name" htmlFor="task-list-name" required>
        <Input
          id="task-list-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Backend groundwork"
          autoFocus
        />
      </FormRow>

      <FormRow label="Description" htmlFor="task-list-description">
        <Textarea
          id="task-list-description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          rows={5}
          placeholder="What this task list covers."
        />
      </FormRow>

      <FormRow label="Owner" htmlFor="task-list-owner">
        <RecordSelect
          kind="person"
          id="task-list-owner"
          value={ownerUserId}
          onValueChange={(next) => setOwnerUserId(next)}
          options={props.members.map((item) => ({
            value: item.userId,
            name: item.label,
          }))}
          placeholder="Unassigned"
          clearLabel="Unassigned"
        />
      </FormRow>

      <div className="grid gap-5 sm:grid-cols-2">
        <FormRow label="Start date" htmlFor="task-list-start-date">
          <Input
            id="task-list-start-date"
            type="date"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
          />
        </FormRow>
        <FormRow label="Target date" htmlFor="task-list-target-date">
          <Input
            id="task-list-target-date"
            type="date"
            value={targetDate}
            onChange={(event) => setTargetDate(event.target.value)}
          />
        </FormRow>
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() => unsaved.requestLeave(() => router.back())}
          disabled={pending}
        >
          Cancel
        </Button>
        <Button
          type="submit"

          loading={pending}
          disabled={!name.trim() || (!editing && !projectId)}
        >
          {editing ? 'Save changes' : 'Add'}
        </Button>
      </div>
    </form>
  )
}

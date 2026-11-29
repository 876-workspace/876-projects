'use client'

import { ProjectsLayoutRenderer } from '@/features/projects/components/layout-renderer'
import type { Layout, LayoutValues } from '@876/projects/layout-rules'
import type {
  GoalCustomField,
  GoalCustomFieldValue,
  GoalDetail,
  Project,
} from '@876/projects/contracts'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { ProjectsFormRow } from '@/design-system/forms/projects-form-row'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsTextarea } from '@/design-system/primitives/projects-textarea'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { goalsClient } from '@/lib/client'
import {
  customFieldInputValue,
  descriptorLabel,
  isLayoutRuleError,
  layoutDateTimestamp,
  layoutRuleErrorTitle,
  layoutText,
  layoutTextOrNull,
  missingLayoutFields,
  goalLayoutDescriptors,
  goalToLayoutValues,
  readLayoutFormValues,
} from './layout-form-helpers.js'

export type GoalMemberOption = { userId: string; label: string }

type LayoutProps = {
  /** Server-resolved layout; when present the fields render through it. */
  layout?: Layout | null
  customFields?: readonly GoalCustomField[]
  customValues?: readonly GoalCustomFieldValue[]
}

type Props =
  | ({
      mode: 'create'
      projects: readonly Project[]
      members: readonly GoalMemberOption[]
      goal?: never
    } & LayoutProps)
  | ({
      mode: 'edit'
      projects: readonly Project[]
      members: readonly GoalMemberOption[]
      goal: GoalDetail
      parentGoals?: readonly Pick<GoalDetail, 'id' | 'name' | 'key'>[]
    } & LayoutProps)

function keyFromName(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

function dateInput(timestamp: number | null | undefined) {
  if (!timestamp) return ''
  return new Date(timestamp * 1000).toISOString().slice(0, 10)
}

function dateTimestamp(value: string) {
  if (!value) return null
  return Math.floor(new Date(`${value}T00:00:00Z`).getTime() / 1000)
}

export function GoalForm(props: Props) {
  const router = useRouter()
  const editing = props.mode === 'edit'
  const goal = editing ? props.goal : null
  const [projectId, setProjectId] = useState(
    goal?.projectId ?? props.projects[0]?.id ?? ''
  )
  const [name, setName] = useState(goal?.name ?? '')
  const [summary, setSummary] = useState(goal?.summary ?? '')
  const [key, setKey] = useState(goal?.key ?? '')
  const [description, setDescription] = useState(goal?.description ?? '')
  const [status, setStatus] = useState(goal?.status ?? 'open')
  const [ownerUserId, setOwnerUserId] = useState(goal?.ownerUserId ?? '')
  const [parentGoalId, setParentGoalId] = useState(goal?.parentGoalId ?? '')
  const [startDate, setStartDate] = useState(dateInput(goal?.startDate))
  const [targetDate, setTargetDate] = useState(dateInput(goal?.targetDate))
  const [position, setPosition] = useState(String(goal?.position ?? 0))
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )
  const [ruleFields, setRuleFields] = useState<string[]>([])

  const layout = props.layout ?? null
  const useLayout = layout !== null
  const layoutFields = props.customFields ?? []
  const layoutDescriptors = goalLayoutDescriptors(
    layoutFields,
    props.members
  )
  const layoutSeed: LayoutValues = {
    ...(goal
      ? goalToLayoutValues({
          ...goal,
          customFields: (props.customValues ?? []).map((entry) => ({
            fieldKey: entry.fieldKey,
            fieldType: entry.fieldType,
            value: entry.value,
          })),
        })
      : {}),
    ...(goal ? {} : { state: 'open' }),
  }

  const resolvedKey = editing ? key : keyFromName(key || name)
  const parentChange =
    editing && parentGoalId !== (goal?.parentGoalId ?? '')
      ? { parentGoalId: parentGoalId || null }
      : {}
  const parentPicker =
    props.mode === 'edit' && props.parentGoals?.length ? (
      <ProjectsFormRow label="Parent Goal" htmlFor="goal-parent">
        <ProjectsNativeSelect
          id="goal-parent"
          value={parentGoalId}
          onChange={(event) => setParentGoalId(event.target.value)}
          disabled={pending}
        >
          <option value="">No parent Goal</option>
          {props.parentGoals.map((parent) => (
            <option key={parent.id} value={parent.id}>
              {parent.key} · {parent.name}
            </option>
          ))}
        </ProjectsNativeSelect>
      </ProjectsFormRow>
    ) : null

  function layoutCustomWrites(formValues: LayoutValues) {
    const fieldByKey = new Map(
      layoutFields.map((field) => [`cf:${field.key}`, field])
    )
    return [...fieldByKey.entries()].flatMap(([fieldKey, field]) => {
      const raw = formValues[fieldKey]
      if (
        !editing &&
        (raw === undefined ||
          raw === null ||
          raw === '' ||
          (Array.isArray(raw) && raw.length === 0))
      )
        return []
      return [
        {
          fieldId: field.id,
          value: customFieldInputValue(field.fieldType, raw),
        },
      ]
    })
  }

  function reportResultRuleError(
    code: string | undefined,
    message: string,
    formValues: LayoutValues
  ) {
    const missing = missingLayoutFields(layout as Layout, formValues)
    setRuleFields(missing)
    setError({
      code: code ?? 'projects/layout-required-fields',
      message:
        `${layoutRuleErrorTitle(code)}${missing.length > 0 ? ` Missing: ${missing.map((field) => descriptorLabel(layoutDescriptors, field)).join(', ')}` : ''} ${message}`.trim(),
    })
  }

  async function onLayoutSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || !layout) return
    const formValues = readLayoutFormValues(event.currentTarget, layout)

    const formName = layoutText(formValues.title)
    if (!formName || (!editing && !projectId)) {
      const missing = [
        ...(!formName ? ['title' as string] : []),
        ...(!editing && !projectId ? ['project' as string] : []),
      ]
      setRuleFields(missing)
      setError({
        code: 'projects/layout-required-fields',
        message: `${layoutRuleErrorTitle('projects/layout-required-fields')} Missing: ${missing.map((field) => descriptorLabel(layoutDescriptors, field)).join(', ')}`,
      })
      return
    }
    const missing = missingLayoutFields(layout, formValues)
    if (missing.length > 0) {
      setRuleFields(missing)
      setError({
        code: 'projects/layout-required-fields',
        message: `${layoutRuleErrorTitle('projects/layout-required-fields')} Missing: ${missing.map((field) => descriptorLabel(layoutDescriptors, field)).join(', ')}`,
      })
      return
    }

    setPending(true)
    setError(null)
    setRuleFields([])

    const statusValue = layoutText(formValues.state) || 'open'
    const common = {
      name: formName,
      summary: summary.trim() || null,
      description: layoutTextOrNull(formValues.description),
      status: statusValue as 'open' | 'completed' | 'canceled',
      ownerUserId: layoutTextOrNull(formValues.assignee),
      startDate: layoutDateTimestamp(
        typeof formValues.startDate === 'string' ? formValues.startDate : null
      ),
      targetDate: layoutDateTimestamp(
        typeof formValues.dueDate === 'string' ? formValues.dueDate : null
      ),
      position: Number.parseInt(position || '0', 10) || 0,
    }

    const result =
      props.mode === 'edit'
        ? await goalsClient.update(props.goal.id, { ...common, ...parentChange })
        : await goalsClient.create({
            ...common,
            projectId,
            key: keyFromName(key || formName),
          })

    if (result.error || !result.data) {
      setPending(false)
      if (isLayoutRuleError(result.error?.code))
        reportResultRuleError(
          result.error?.code,
          result.error?.message ?? '',
          formValues
        )
      else
        setError(
          result.error ?? {
            code: 'projects/goal-save-failed',
            message: 'The goal could not be saved.',
          }
        )
      return
    }

    const writes = layoutCustomWrites(formValues)
    if (writes.length > 0) {
      const valuesResult = await goalsClient.customFields.set(
        result.data.id,
        writes
      )
      if (valuesResult.error) {
        setPending(false)
        setError(valuesResult.error)
        return
      }
    }

    setPending(false)
    router.push(`/goals/${encodeURIComponent(result.data.id)}`)
    router.refresh()
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (useLayout) return onLayoutSubmit(event)
    if (!name.trim() || !resolvedKey || (!editing && !projectId) || pending)
      return

    setPending(true)
    setError(null)

    const common = {
      name: name.trim(),
      summary: summary.trim() || null,
      description: description.trim() || null,
      status: status as 'open' | 'completed' | 'canceled',
      ownerUserId: ownerUserId || null,
      startDate: dateTimestamp(startDate),
      targetDate: dateTimestamp(targetDate),
      position: Number.parseInt(position || '0', 10) || 0,
    }

    const result =
      props.mode === 'edit'
        ? await goalsClient.update(props.goal.id, { ...common, ...parentChange })
        : await goalsClient.create({
            ...common,
            projectId,
            key: resolvedKey,
          })

    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/goal-save-failed',
          message: 'The goal could not be saved.',
        }
      )
      return
    }

    router.push(`/goals/${encodeURIComponent(result.data.id)}`)
    router.refresh()
  }

  if (useLayout && layout) {
    return (
      <form onSubmit={onSubmit} className="max-w-3xl space-y-5">
        {error ? (
          <ProjectsNotice
            title="Goal not saved"
            description={error.message}
          />
        ) : null}
        {ruleFields.length > 0 ? (
          <ul
            aria-label="Fields to complete"
            className="text-fg-muted text-small"
          >
            {ruleFields.map((fieldKey) => (
              <li key={fieldKey}>
                {descriptorLabel(layoutDescriptors, fieldKey)}
              </li>
            ))}
          </ul>
        ) : null}

        {!editing ? (
          <ProjectsFormRow label="Project" htmlFor="goal-project" required>
            <ProjectsNativeSelect
              id="goal-project"
              value={projectId}
              onChange={(event) => setProjectId(event.target.value)}
              className="w-full"
            >
              {props.projects.length === 0 ? (
                <option value="">No projects available</option>
              ) : null}
              {props.projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </ProjectsNativeSelect>
          </ProjectsFormRow>
        ) : null}

        {!editing ? (
          <ProjectsFormRow label="Key" htmlFor="goal-key" required>
            <ProjectsInput
              id="goal-key"
              value={key}
              onChange={(event) => setKey(event.target.value)}
              placeholder={
                keyFromName(layoutText(layoutSeed.title) || '') ||
                'launch-readiness'
              }
            />
          </ProjectsFormRow>
        ) : null}

        <ProjectsLayoutRenderer
          layout={layout}
          fields={layoutDescriptors}
          values={layoutSeed}
        />

        {parentPicker}

        <ProjectsFormRow label="Summary" htmlFor="goal-summary">
          <ProjectsInput
            id="goal-summary"
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            maxLength={280}
            placeholder="A short, plain-language goal summary."
          />
        </ProjectsFormRow>

        <ProjectsFormRow label="Order" htmlFor="goal-position">
          <ProjectsInput
            id="goal-position"
            type="number"
            value={position}
            onChange={(event) => setPosition(event.target.value)}
          />
        </ProjectsFormRow>

        <div className="flex justify-end gap-2 pt-2">
          <ProjectsButton
            type="button"
            variant="secondary"
            onClick={() => router.back()}
            disabled={pending}
          >
            Cancel
          </ProjectsButton>
          <ProjectsButton type="submit" disabled={pending}>
            {pending
              ? 'Saving…'
              : editing
                ? 'Save changes'
                : 'Create goal'}
          </ProjectsButton>
        </div>
      </form>
    )
  }

  return (
    <form onSubmit={onSubmit} className="max-w-3xl space-y-5">
      {error ? (
        <ProjectsNotice
          title="Goal not saved"
          description={error.message}
        />
      ) : null}

      {!editing ? (
        <ProjectsFormRow label="Project" htmlFor="goal-project" required>
          <ProjectsNativeSelect
            id="goal-project"
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
            className="w-full"
          >
            {props.projects.length === 0 ? (
              <option value="">No projects available</option>
            ) : null}
            {props.projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </ProjectsNativeSelect>
        </ProjectsFormRow>
      ) : null}

      <ProjectsFormRow label="Name" htmlFor="goal-name" required>
        <ProjectsInput
          id="goal-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Launch readiness"
          autoFocus
        />
      </ProjectsFormRow>

      {parentPicker}

      <ProjectsFormRow label="Summary" htmlFor="goal-summary">
        <ProjectsInput
          id="goal-summary"
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
          maxLength={280}
          placeholder="A short, plain-language goal summary."
        />
      </ProjectsFormRow>

      <ProjectsFormRow label="Key" htmlFor="goal-key" required>
        <ProjectsInput
          id="goal-key"
          value={key}
          onChange={(event) => setKey(event.target.value)}
          placeholder={keyFromName(name) || 'launch-readiness'}
          disabled={editing}
        />
      </ProjectsFormRow>

      <ProjectsFormRow label="Description" htmlFor="goal-description">
        <ProjectsTextarea
          id="goal-description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          rows={5}
          placeholder="What this goal is intended to accomplish."
        />
      </ProjectsFormRow>

      <div className="grid gap-5 sm:grid-cols-2">
        <ProjectsFormRow label="Status" htmlFor="goal-status">
          <ProjectsNativeSelect
            id="goal-status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="w-full"
          >
            <option value="open">Open</option>
            <option value="completed">Completed</option>
            <option value="canceled">Canceled</option>
          </ProjectsNativeSelect>
        </ProjectsFormRow>

        <ProjectsFormRow label="Owner" htmlFor="goal-owner">
          <ProjectsNativeSelect
            id="goal-owner"
            value={ownerUserId}
            onChange={(event) => setOwnerUserId(event.target.value)}
            className="w-full"
          >
            <option value="">Unassigned</option>
            {props.members.map((member) => (
              <option key={member.userId} value={member.userId}>
                {member.label}
              </option>
            ))}
          </ProjectsNativeSelect>
        </ProjectsFormRow>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <ProjectsFormRow label="Start date" htmlFor="goal-start-date">
          <ProjectsInput
            id="goal-start-date"
            type="date"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
          />
        </ProjectsFormRow>
        <ProjectsFormRow label="Target date" htmlFor="goal-target-date">
          <ProjectsInput
            id="goal-target-date"
            type="date"
            value={targetDate}
            onChange={(event) => setTargetDate(event.target.value)}
          />
        </ProjectsFormRow>
      </div>

      <ProjectsFormRow label="Order" htmlFor="goal-position">
        <ProjectsInput
          id="goal-position"
          type="number"
          value={position}
          onChange={(event) => setPosition(event.target.value)}
        />
      </ProjectsFormRow>

      <div className="flex justify-end gap-2 pt-2">
        <ProjectsButton
          type="button"
          variant="secondary"
          onClick={() => router.back()}
          disabled={pending}
        >
          Cancel
        </ProjectsButton>
        <ProjectsButton
          type="submit"
          disabled={
            !name.trim() || !resolvedKey || (!editing && !projectId) || pending
          }
        >
          {pending ? 'Saving…' : editing ? 'Save changes' : 'Create goal'}
        </ProjectsButton>
      </div>
    </form>
  )
}

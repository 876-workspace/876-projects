'use client'

import { ProjectsLayoutRenderer } from '@/features/projects/components/layout-renderer'
import type { Layout, LayoutValues } from '@876/projects/layout-rules'
import type {
  MilestoneCustomField,
  MilestoneCustomFieldValue,
  MilestoneDetail,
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

import { milestonesClient } from '@/lib/client'
import {
  customFieldInputValue,
  descriptorLabel,
  isLayoutRuleError,
  layoutDateTimestamp,
  layoutRuleErrorTitle,
  layoutText,
  layoutTextOrNull,
  missingLayoutFields,
  milestoneLayoutDescriptors,
  milestoneToLayoutValues,
  readLayoutFormValues,
} from './layout-form-helpers'

export type MilestoneMemberOption = { userId: string; label: string }

type LayoutProps = {
  /** Server-resolved layout; when present the fields render through it. */
  layout?: Layout | null
  customFields?: readonly MilestoneCustomField[]
  customValues?: readonly MilestoneCustomFieldValue[]
}

type Props =
  | ({
      mode: 'create'
      projects: readonly Project[]
      members: readonly MilestoneMemberOption[]
      milestone?: never
    } & LayoutProps)
  | ({
      mode: 'edit'
      projects: readonly Project[]
      members: readonly MilestoneMemberOption[]
      milestone: MilestoneDetail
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

export function MilestoneForm(props: Props) {
  const router = useRouter()
  const editing = props.mode === 'edit'
  const milestone = editing ? props.milestone : null
  const [projectId, setProjectId] = useState(
    milestone?.projectId ?? props.projects[0]?.id ?? ''
  )
  const [name, setName] = useState(milestone?.name ?? '')
  const [summary, setSummary] = useState(milestone?.summary ?? '')
  const [key, setKey] = useState(milestone?.key ?? '')
  const [description, setDescription] = useState(milestone?.description ?? '')
  const [status, setStatus] = useState(milestone?.status ?? 'open')
  const [ownerUserId, setOwnerUserId] = useState(milestone?.ownerUserId ?? '')
  const [startDate, setStartDate] = useState(dateInput(milestone?.startDate))
  const [targetDate, setTargetDate] = useState(dateInput(milestone?.targetDate))
  const [position, setPosition] = useState(String(milestone?.position ?? 0))
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )
  const [ruleFields, setRuleFields] = useState<string[]>([])

  const layout = props.layout ?? null
  const useLayout = layout !== null
  const layoutFields = props.customFields ?? []
  const layoutDescriptors = milestoneLayoutDescriptors(
    layoutFields,
    props.members
  )
  const layoutSeed: LayoutValues = {
    ...(milestone
      ? milestoneToLayoutValues({
          ...milestone,
          customFields: (props.customValues ?? []).map((entry) => ({
            fieldKey: entry.fieldKey,
            fieldType: entry.fieldType,
            value: entry.value,
          })),
        })
      : {}),
    ...(milestone ? {} : { state: 'open' }),
  }

  const resolvedKey = editing ? key : keyFromName(key || name)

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
        ? await milestonesClient.update(props.milestone.id, common)
        : await milestonesClient.create({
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
            code: 'projects/milestone-save-failed',
            message: 'The milestone could not be saved.',
          }
        )
      return
    }

    const writes = layoutCustomWrites(formValues)
    if (writes.length > 0) {
      const valuesResult = await milestonesClient.customFields.set(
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
    router.push(`/milestones/${encodeURIComponent(result.data.id)}`)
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
        ? await milestonesClient.update(props.milestone.id, common)
        : await milestonesClient.create({
            ...common,
            projectId,
            key: resolvedKey,
          })

    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/milestone-save-failed',
          message: 'The milestone could not be saved.',
        }
      )
      return
    }

    router.push(`/milestones/${encodeURIComponent(result.data.id)}`)
    router.refresh()
  }

  if (useLayout && layout) {
    return (
      <form onSubmit={onSubmit} className="max-w-3xl space-y-5">
        {error ? (
          <ProjectsNotice
            title="Milestone not saved"
            description={error.message}
          />
        ) : null}
        {ruleFields.length > 0 ? (
          <ul
            aria-label="Fields to complete"
            className="text-fg-muted text-[12.5px]"
          >
            {ruleFields.map((fieldKey) => (
              <li key={fieldKey}>
                {descriptorLabel(layoutDescriptors, fieldKey)}
              </li>
            ))}
          </ul>
        ) : null}

        {!editing ? (
          <ProjectsFormRow label="Project" htmlFor="milestone-project" required>
            <ProjectsNativeSelect
              id="milestone-project"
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
          <ProjectsFormRow label="Key" htmlFor="milestone-key" required>
            <ProjectsInput
              id="milestone-key"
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

        <ProjectsFormRow label="Summary" htmlFor="milestone-summary">
          <ProjectsInput
            id="milestone-summary"
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            maxLength={280}
            placeholder="A short, plain-language milestone summary."
          />
        </ProjectsFormRow>

        <ProjectsFormRow label="Order" htmlFor="milestone-position">
          <ProjectsInput
            id="milestone-position"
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
                : 'Create milestone'}
          </ProjectsButton>
        </div>
      </form>
    )
  }

  return (
    <form onSubmit={onSubmit} className="max-w-3xl space-y-5">
      {error ? (
        <ProjectsNotice
          title="Milestone not saved"
          description={error.message}
        />
      ) : null}

      {!editing ? (
        <ProjectsFormRow label="Project" htmlFor="milestone-project" required>
          <ProjectsNativeSelect
            id="milestone-project"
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

      <ProjectsFormRow label="Name" htmlFor="milestone-name" required>
        <ProjectsInput
          id="milestone-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Launch readiness"
          autoFocus
        />
      </ProjectsFormRow>

      <ProjectsFormRow label="Summary" htmlFor="milestone-summary">
        <ProjectsInput
          id="milestone-summary"
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
          maxLength={280}
          placeholder="A short, plain-language milestone summary."
        />
      </ProjectsFormRow>

      <ProjectsFormRow label="Key" htmlFor="milestone-key" required>
        <ProjectsInput
          id="milestone-key"
          value={key}
          onChange={(event) => setKey(event.target.value)}
          placeholder={keyFromName(name) || 'launch-readiness'}
          disabled={editing}
        />
      </ProjectsFormRow>

      <ProjectsFormRow label="Description" htmlFor="milestone-description">
        <ProjectsTextarea
          id="milestone-description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          rows={5}
          placeholder="What this milestone is intended to accomplish."
        />
      </ProjectsFormRow>

      <div className="grid gap-5 sm:grid-cols-2">
        <ProjectsFormRow label="Status" htmlFor="milestone-status">
          <ProjectsNativeSelect
            id="milestone-status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="w-full"
          >
            <option value="open">Open</option>
            <option value="completed">Completed</option>
            <option value="canceled">Canceled</option>
          </ProjectsNativeSelect>
        </ProjectsFormRow>

        <ProjectsFormRow label="Owner" htmlFor="milestone-owner">
          <ProjectsNativeSelect
            id="milestone-owner"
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
        <ProjectsFormRow label="Start date" htmlFor="milestone-start-date">
          <ProjectsInput
            id="milestone-start-date"
            type="date"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
          />
        </ProjectsFormRow>
        <ProjectsFormRow label="Target date" htmlFor="milestone-target-date">
          <ProjectsInput
            id="milestone-target-date"
            type="date"
            value={targetDate}
            onChange={(event) => setTargetDate(event.target.value)}
          />
        </ProjectsFormRow>
      </div>

      <ProjectsFormRow label="Order" htmlFor="milestone-position">
        <ProjectsInput
          id="milestone-position"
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
          {pending ? 'Saving…' : editing ? 'Save changes' : 'Create milestone'}
        </ProjectsButton>
      </div>
    </form>
  )
}

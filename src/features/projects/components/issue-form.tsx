'use client'

import { FormActions } from '@/design-system/adaptive/form/form-actions'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'
import { toggleLabelSelection } from '../label-groups.js'
import { LabelGroupPicker } from './label-group-picker.js'

import {
  WORK_KINDS,
  ISSUE_PRIORITIES,
  type Cycle,
  type CustomField,
  type Issue,
  type Label,
  type Goal,
  type Project,
  type Release,
  type TaskList,
  type WorkItemType,
  type WorkKind,
  type WorkflowState,
} from '@876/projects/contracts'
import { WORK_ITEM_ICON_REGISTRY } from '@876/projects/work-item-icons'
import { ProjectsLayoutRenderer } from '@/features/projects/components/layout-renderer'
import type { Layout, LayoutValues } from '@876/projects/layout-rules'
import type { SerializedTeam } from '@876/projects/teams'
import { MarkdownEditor } from '@/components/ui/components/markdown-editor'
import { useRouter } from 'next/navigation'
import { useMemo, useState, type FormEvent } from 'react'

import { showDependencyWarning } from './dependency-order-confirm.js'
import { showScheduleWarning } from './schedule-warning.js'
import { issuesClient } from '@/lib/client'
import {
  customFieldInputValue,
  descriptorLabel,
  isLayoutRuleError,
  issueLayoutDescriptors,
  issueToLayoutValues,
  layoutDateTimestamp,
  layoutRuleErrorTitle,
  layoutText,
  layoutTextOrNull,
  missingLayoutFields,
  readLayoutFormValues,
} from './layout-form-helpers.js'
import {
  currentIssueRevision,
  offerPropertyUndo,
  projectMoveIsLossless,
  recordIssueRevision,
} from './issue-property-mutation.js'
import { Callout } from '@/design-system/data/callout'
import { FormRow } from '@/design-system/forms/form-row'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Input } from '@/design-system/forms/input'
import { Textarea } from '@/design-system/forms/textarea'
import { RecordSelect } from '@/features/pickers/record-select'

type MemberOption = { userId: string; label: string }

type Props = {
  workItemTypes: WorkItemType[]
  workflowStates: WorkflowState[]
  workflowStatesByTeam?: Record<string, WorkflowState[]>
  projects: Project[]
  teams?: SerializedTeam[]
  goals: Goal[]
  customFields: CustomField[]
  taskLists?: TaskList[]
  cycles?: Cycle[]
  releases?: Release[]
  labels?: Label[]
  members?: MemberOption[]
  issues?: Issue[]
  initialParentIssueId?: string
  issue?: Issue
  unavailableOptions?: readonly IssueEditOption[]
  /** Server-resolved layout; when present the fields render through it. */
  layout?: Layout | null
}

type FieldValue = string | number | boolean | string[] | null

function customFieldOptions(field: CustomField) {
  if (!Array.isArray(field.options)) return []
  return field.options.filter(
    (option): option is { key: string; label: string } =>
      typeof option === 'object' &&
      option !== null &&
      'key' in option &&
      'label' in option &&
      typeof option.key === 'string' &&
      typeof option.label === 'string'
  )
}

function initialFieldValue(field: CustomField): FieldValue {
  if (field.fieldType === 'boolean') return false
  if (field.fieldType === 'multi-select') return []
  return ''
}

function issueFieldValues(issue?: Issue): Record<string, FieldValue> {
  if (!issue) return {}
  return Object.fromEntries(
    issue.customFields.map((field) => [field.fieldId, field.value])
  )
}

function dateTimestamp(value: string): number | null {
  if (!value) return null
  const timestamp = Date.parse(`${value}T00:00:00Z`)
  return Number.isNaN(timestamp) ? null : Math.floor(timestamp / 1000)
}

function dateInputValue(timestamp: number | null): string {
  if (!timestamp) return ''
  return new Date(timestamp * 1000).toISOString().slice(0, 10)
}

function selectedCustomFieldValues(
  fields: CustomField[],
  values: Record<string, FieldValue>,
  includeEmpty: boolean
) {
  return fields.flatMap((field) => {
    const value = values[field.id]
    if (!includeEmpty) {
      if (
        value === undefined ||
        value === '' ||
        (Array.isArray(value) && value.length === 0)
      )
        return []
    }

    return [
      {
        fieldId: field.id,
        value: value === undefined || value === '' ? null : value,
      },
    ]
  })
}

export function NewIssueForm(props: Props) {
  return <IssueForm {...props} />
}

export function EditIssueForm(props: Props & { issue: Issue }) {
  return <IssueForm {...props} issue={props.issue} />
}

type IssueUpdatePatch = Parameters<typeof issuesClient.update>[1]

const editOptionFields = {
  'Work item types': ['typeKey', 'introducedInReleaseId'],
  Statuses: ['status', 'teamId'],
  Projects: ['projectId'],
  Teams: ['teamId'],
  Goals: ['goalId', 'projectId'],
  'Task lists': ['taskListId', 'projectId'],
  Cycles: ['cycleId', 'projectId'],
  Releases: ['introducedInReleaseId', 'projectId', 'typeKey'],
  Labels: ['labelIds'],
  Members: ['assigneeUserId'],
  'Parent issues': ['parentIssueId', 'projectId'],
  'Custom fields': ['customFields', 'typeKey'],
} as const satisfies Record<string, readonly (keyof IssueUpdatePatch)[]>
export type IssueEditOption = keyof typeof editOptionFields

function preserveUnavailableFields(
  input: IssueUpdatePatch,
  unavailableFields: ReadonlySet<keyof IssueUpdatePatch>
): IssueUpdatePatch {
  const patch = { ...input }
  for (const field of unavailableFields) delete patch[field]
  return patch
}

/**
 * True when the update input changes nothing except the project — the
 * precondition for a lossless project-move undo from this form.
 */
function projectMoveOnly(input: IssueUpdatePatch, issue: Issue): boolean {
  const labelSignature = (ids: readonly string[] | undefined) =>
    [...(ids ?? [])].sort().join('\u0000')
  const customFieldSignature = (
    fields: ReadonlyArray<{ fieldId: string; value: unknown }> | undefined
  ) =>
    JSON.stringify(
      [...(fields ?? [])]
        .sort((a, b) => (a.fieldId < b.fieldId ? -1 : 1))
        .map((field) => [field.fieldId, field.value ?? null])
    )
  return (
    input.title === issue.title &&
    (input.summary ?? null) === (issue.summary ?? null) &&
    (input.description ?? null) === issue.description &&
    (input.typeKey ?? issue.typeKey) === issue.typeKey &&
    (input.workKind ?? null) === (issue.workKind ?? null) &&
    (input.status ?? issue.status) === issue.status &&
    (input.priority ?? 'none') === issue.priority &&
    (input.assigneeUserId ?? null) === issue.assigneeUserId &&
    (input.parentIssueId ?? null) === issue.parentIssueId &&
    (input.estimate ?? null) === issue.estimate &&
    (input.dueDate ?? null) === issue.dueDate &&
    (input.plannedStartDate ?? null) === issue.plannedStartDate &&
    (input.plannedFinishDate ?? null) === issue.plannedFinishDate &&
    (input.plannedDurationMinutes ?? null) === issue.plannedDurationMinutes &&
    (input.percentComplete === undefined ||
      input.percentComplete === issue.percentComplete) &&
    (input.goalId ?? null) === (issue.goal?.id ?? null) &&
    (input.taskListId === undefined ||
      input.taskListId === (issue.taskListId ?? null)) &&
    (input.cycleId === undefined ||
      input.cycleId === (issue.cycleId ?? null)) &&
    (input.introducedInReleaseId === undefined ||
      input.introducedInReleaseId === (issue.introducedInReleaseId ?? null)) &&
    (input.teamId === undefined || input.teamId === (issue.teamId ?? null)) &&
    labelSignature(input.labelIds) ===
      labelSignature(issue.labels.map((label) => label.id)) &&
    customFieldSignature(input.customFields) ===
      customFieldSignature(issue.customFields)
  )
}

/**
 * Offers an inverse for a project move from the edit form when the move is
 * the only edit, the revision is current, and the server cleared nothing and
 * reassigned no team.
 */
function offerProjectMoveUndo(
  issue: Issue,
  input: IssueUpdatePatch,
  result: Issue,
  expectedRevision: number,
  refresh: () => void
) {
  recordIssueRevision(issue.identifier, result.revision)
  if (expectedRevision !== issue.revision) return
  if (input.projectId === undefined || input.projectId === issue.projectId)
    return
  if (!projectMoveOnly(input, issue)) return
  if (!projectMoveIsLossless(issue, result)) return
  offerPropertyUndo(
    issue.identifier,
    result.revision,
    { projectId: issue.projectId },
    refresh
  )
}

function IssueForm({
  workItemTypes,
  workflowStates: initialWorkflowStates,
  workflowStatesByTeam = {},
  projects,
  teams = [],
  goals,
  customFields,
  taskLists = [],
  cycles = [],
  releases = [],
  labels = [],
  members = [],
  issues = [],
  initialParentIssueId = '',
  issue,
  unavailableOptions = [],
  layout = null,
}: Props) {
  const router = useRouter()
  const unsaved = useUnsavedChanges()
  const editing = Boolean(issue)
  const unavailableFields = new Set<keyof IssueUpdatePatch>(
    unavailableOptions.flatMap<keyof IssueUpdatePatch>(
      (option) => editOptionFields[option]
    )
  )
  const unavailableNotice = unavailableOptions.length ? (
    <Callout
      tone="warning"
      role="status"
      label="Some options could not be loaded"
    >
      {unavailableOptions.join(', ')}. Saving will leave the affected fields
      unchanged.
    </Callout>
  ) : null
  const [title, setTitle] = useState(issue?.title ?? '')
  const [summary, setSummary] = useState(issue?.summary ?? '')
  const [description, setDescription] = useState(issue?.description ?? '')
  const [projectId, setProjectId] = useState(issue?.projectId ?? '')
  const [teamId, setTeamId] = useState(issue?.teamId ?? '')
  const workflowStates = workflowStatesByTeam[teamId] ?? initialWorkflowStates
  const [typeKey, setTypeKey] = useState(
    issue?.typeKey ?? workItemTypes.find((type) => type.isDefault)?.key ?? ''
  )
  const [workKind, setWorkKind] = useState<WorkKind | ''>(issue?.workKind ?? '')
  const [status, setStatus] = useState(
    issue?.status ?? workflowStates.find((state) => state.isDefault)?.key ?? ''
  )
  function changeTeam(nextTeamId: string) {
    const nextStates = workflowStatesByTeam[nextTeamId] ?? initialWorkflowStates
    const currentCategory = workflowStates.find(
      (state) => state.key === status
    )?.category
    const next =
      nextStates.find((state) => state.key === status) ??
      nextStates.find(
        (state) => state.category === currentCategory && state.isDefault
      ) ??
      nextStates.find((state) => state.category === currentCategory) ??
      nextStates.find((state) => state.isDefault)
    setTeamId(nextTeamId)
    setStatus(next?.key ?? '')
  }
  const [goalId, setGoalId] = useState(issue?.goal?.id ?? '')
  const [taskListId, setTaskListId] = useState(issue?.taskListId ?? '')
  const [cycleId, setCycleId] = useState(issue?.cycleId ?? '')
  const [introducedInReleaseId, setIntroducedInReleaseId] = useState(
    issue?.introducedInReleaseId ?? ''
  )
  const [priority, setPriority] = useState<
    'none' | 'low' | 'medium' | 'high' | 'urgent'
  >(issue?.priority ?? 'none')
  const [assigneeUserId, setAssigneeUserId] = useState(
    issue?.assigneeUserId ?? ''
  )
  const [parentIssueId, setParentIssueId] = useState(
    issue?.parentIssueId ?? initialParentIssueId
  )
  const [estimate, setEstimate] = useState(
    issue?.estimate === null || issue?.estimate === undefined
      ? ''
      : String(issue.estimate)
  )
  const [dueDate, setDueDate] = useState(dateInputValue(issue?.dueDate ?? null))
  const [plannedStart, setPlannedStart] = useState(
    dateInputValue(issue?.plannedStartDate ?? null)
  )
  const [plannedFinish, setPlannedFinish] = useState(
    dateInputValue(issue?.plannedFinishDate ?? null)
  )
  const [plannedDuration, setPlannedDuration] = useState(
    issue?.plannedDurationMinutes === null ||
      issue?.plannedDurationMinutes === undefined
      ? ''
      : String(issue.plannedDurationMinutes)
  )
  const [progress, setProgress] = useState(
    issue?.percentComplete == null ? '' : String(issue.percentComplete)
  )
  const [labelIds, setLabelIds] = useState<string[]>(
    issue?.labels.map((label) => label.id) ?? []
  )
  const [values, setValues] = useState<Record<string, FieldValue>>(() =>
    issueFieldValues(issue)
  )
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code: string; message: string } | null>(
    null
  )
  const [ruleFields, setRuleFields] = useState<string[]>([])
  const useLayout = layout !== null

  const selectedWorkItemType = useMemo(
    () => workItemTypes.find((type) => type.key === typeKey) ?? null,
    [workItemTypes, typeKey]
  )
  const availableGoals = useMemo(
    () => goals.filter((goal) => goal.projectId === projectId),
    [goals, projectId]
  )
  const availableTaskLists = useMemo(
    () => taskLists.filter((taskList) => taskList.projectId === projectId),
    [taskLists, projectId]
  )
  const availableCycles = useMemo(
    () =>
      cycles.filter(
        (cycle) =>
          cycle.status !== 'completed' &&
          (cycle.teamId === null || cycle.teamId === (teamId || null)) &&
          (!projectId ||
            cycle.projectId === null ||
            cycle.projectId === projectId)
      ),
    [cycles, projectId, teamId]
  )
  const applicableFields = useMemo(
    () =>
      customFields.filter(
        (field) =>
          field.typeIds.length === 0 ||
          (selectedWorkItemType !== null &&
            field.typeIds.includes(selectedWorkItemType.id))
      ),
    [customFields, selectedWorkItemType]
  )
  const parentOptions = useMemo(
    () =>
      issues.filter(
        (candidate) =>
          candidate.id !== issue?.id &&
          (!projectId || candidate.projectId === projectId)
      ),
    [issue?.id, issues, projectId]
  )

  const layoutDescriptors = useMemo(
    () =>
      issueLayoutDescriptors({
        customFields: applicableFields,
        workflowStates,
        goals: availableGoals,
        taskLists: availableTaskLists,
        labels,
        members,
      }),
    [
      applicableFields,
      workflowStates,
      availableGoals,
      availableTaskLists,
      labels,
      members,
    ]
  )

  const layoutSeed = useMemo<LayoutValues>(() => {
    const seed = issueToLayoutValues(issue)
    if (!issue) {
      seed.state = workflowStates.find((state) => state.isDefault)?.key ?? null
      seed.priority = 'none'
    }
    return seed
  }, [issue, workflowStates])

  function reportLayoutRuleError(
    code: string | undefined,
    message: string,
    values: LayoutValues
  ) {
    const missing = missingLayoutFields(layout as Layout, values)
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
    const missing = missingLayoutFields(layout, formValues)
    if (missing.length > 0) {
      setRuleFields(missing)
      setError({
        code: 'projects/layout-required-fields',
        message: `${layoutRuleErrorTitle('projects/layout-required-fields')} Missing: ${missing.map((field) => descriptorLabel(layoutDescriptors, field)).join(', ')}`,
      })
      return
    }

    const formTitle = layoutText(formValues.title)
    if (!formTitle) {
      setRuleFields(['title'])
      setError({
        code: 'projects/layout-required-fields',
        message: `${layoutRuleErrorTitle('projects/layout-required-fields')} Missing: Title`,
      })
      return
    }

    setPending(true)
    setError(null)
    setRuleFields([])

    const fieldById = new Map(
      applicableFields.map((field) => [`cf:${field.key}`, field])
    )
    const layoutCustomFields = [...fieldById.entries()].flatMap(
      ([fieldKey, field]) => {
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
      }
    )

    const system = {
      title: formTitle,
      summary: summary.trim() || null,
      description: layoutTextOrNull(formValues.description),
      workKind: workKind || null,
      status: layoutText(formValues.state) || undefined,
      priority: (layoutText(formValues.priority) || 'none') as
        'none' | 'low' | 'medium' | 'high' | 'urgent',
      assigneeUserId: layoutTextOrNull(formValues.assignee),
      estimate:
        layoutText(formValues.estimate) === ''
          ? null
          : Number(layoutText(formValues.estimate)),
      dueDate: layoutDateTimestamp(
        typeof formValues.dueDate === 'string' ? formValues.dueDate : null
      ),
      plannedStartDate: layoutDateTimestamp(
        typeof formValues.startDate === 'string' ? formValues.startDate : null
      ),
      labelIds: Array.isArray(formValues.labels)
        ? formValues.labels
        : formValues.labels
          ? [formValues.labels]
          : [],
      goalId: layoutTextOrNull(formValues.goal),
      taskListId: layoutTextOrNull(formValues.taskList),
    }

    if (issue && (projectId || null) !== issue.projectId) {
      if (
        !goals.some((m) => m.id === system.goalId && m.projectId === projectId)
      )
        system.goalId = null
      if (
        !taskLists.some(
          (list) =>
            list.id === system.taskListId && list.projectId === projectId
        )
      )
        system.taskListId = null
    }
    const layoutInput = preserveUnavailableFields(
      {
        ...system,
        projectId: projectId || null,
        ...(issue && teamId !== (issue.teamId ?? '') ? { teamId } : {}),
        description: system.description,
        typeKey: typeKey || issue?.typeKey,
        status:
          issue &&
          teamId !== (issue.teamId ?? '') &&
          system.status === issue.status
            ? undefined
            : (system.status ?? issue?.status),
        goalId: system.goalId,
        parentIssueId: parentIssueId || null,
        ...(issue && cycleId !== (issue.cycleId ?? '')
          ? { cycleId: cycleId || null }
          : {}),
        ...(issue &&
        typeKey === 'bug' &&
        introducedInReleaseId !== (issue.introducedInReleaseId ?? '')
          ? { introducedInReleaseId: introducedInReleaseId || null }
          : {}),
        ...(layoutCustomFields.length > 0
          ? { customFields: layoutCustomFields }
          : {}),
      },
      unavailableFields
    )
    const expectedRevision = issue
      ? currentIssueRevision(issue.identifier, issue.revision)
      : undefined
    const result = issue
      ? await issuesClient.update(issue.identifier, {
          ...layoutInput,
          expectedRevision,
        })
      : await issuesClient.create({
          ...system,
          projectId: projectId || undefined,
          ...(teamId ? { teamId } : {}),
          typeKey: typeKey || undefined,
          ...(cycleId ? { cycleId } : {}),
          ...(typeKey === 'bug' && introducedInReleaseId
            ? { introducedInReleaseId }
            : {}),
          ...(parentIssueId ? { parentIssueId } : {}),
          ...(system.labelIds.length > 0 ? { labelIds: system.labelIds } : {}),
          ...(layoutCustomFields.length > 0
            ? { customFields: layoutCustomFields }
            : {}),
        })
    setPending(false)

    if (result.error || !result.data) {
      if (isLayoutRuleError(result.error?.code))
        reportLayoutRuleError(
          result.error?.code,
          result.error?.message ?? '',
          formValues
        )
      else
        setError({
          code:
            result.error?.code ??
            (editing ? 'projects/update-failed' : 'projects/create-failed'),
          message: result.error?.message ?? 'Something went wrong.',
        })
      return
    }

    if (issue && expectedRevision !== undefined)
      offerProjectMoveUndo(
        issue,
        layoutInput,
        result.data,
        expectedRevision,
        () => router.refresh()
      )

    showScheduleWarning(result.data)
    showDependencyWarning(result.data)
    unsaved.markClean()
    router.push(`/issues/${result.data.identifier}`)
    router.refresh()
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (useLayout) return onLayoutSubmit(event)
    if (!title.trim() || pending) return

    const requiredMissing = applicableFields.some((field) => {
      if (!field.required) return false
      const value = values[field.id] ?? initialFieldValue(field)
      return (
        value === '' ||
        value === null ||
        (Array.isArray(value) && value.length === 0)
      )
    })
    if (requiredMissing) {
      setError({
        code: 'projects/required-custom-field',
        message: 'Complete all required custom fields.',
      })
      return
    }

    setPending(true)
    setError(null)
    const customFieldValues = selectedCustomFieldValues(
      applicableFields,
      values,
      editing
    )
    const parsedEstimate = estimate === '' ? null : Number(estimate)
    const parsedDueDate = dateTimestamp(dueDate)
    const parsedProgress = progress === '' ? null : Number(progress)

    const updateInput = preserveUnavailableFields(
      {
        title: title.trim(),
        summary: summary.trim() || null,
        projectId: projectId || null,
        description: description.trim() || null,
        typeKey: typeKey || issue?.typeKey,
        workKind: workKind || null,
        status:
          issue && teamId !== (issue.teamId ?? '') && status === issue.status
            ? undefined
            : status || issue?.status,
        ...(issue && teamId !== (issue.teamId ?? '') ? { teamId } : {}),
        goalId: goalId || null,
        priority,
        assigneeUserId: assigneeUserId || null,
        parentIssueId: parentIssueId || null,
        estimate: parsedEstimate,
        dueDate: parsedDueDate,
        plannedStartDate: dateTimestamp(plannedStart),
        plannedFinishDate: dateTimestamp(plannedFinish),
        plannedDurationMinutes:
          plannedDuration === '' ? null : Number(plannedDuration),
        ...(issue && parsedProgress !== (issue.percentComplete ?? null)
          ? { percentComplete: parsedProgress }
          : {}),
        labelIds,
        customFields: customFieldValues,
        ...(issue && taskListId !== (issue.taskListId ?? '')
          ? { taskListId: taskListId || null }
          : {}),
        ...(issue && cycleId !== (issue.cycleId ?? '')
          ? { cycleId: cycleId || null }
          : {}),
        ...(issue &&
        typeKey === 'bug' &&
        introducedInReleaseId !== (issue.introducedInReleaseId ?? '')
          ? { introducedInReleaseId: introducedInReleaseId || null }
          : {}),
      },
      unavailableFields
    )
    const expectedRevision = issue
      ? currentIssueRevision(issue.identifier, issue.revision)
      : undefined
    const result = issue
      ? await issuesClient.update(issue.identifier, {
          ...updateInput,
          expectedRevision,
        })
      : await issuesClient.create({
          title: title.trim(),
          summary: summary.trim() || null,
          projectId: projectId || undefined,
          description: description.trim() || null,
          typeKey: typeKey || undefined,
          ...(workKind ? { workKind } : {}),
          status: status || undefined,
          ...(goalId ? { goalId } : {}),
          ...(taskListId ? { taskListId } : {}),
          ...(cycleId ? { cycleId } : {}),
          ...(typeKey === 'bug' && introducedInReleaseId
            ? { introducedInReleaseId }
            : {}),
          ...(priority !== 'none' ? { priority } : {}),
          ...(assigneeUserId ? { assigneeUserId } : {}),
          ...(parentIssueId ? { parentIssueId } : {}),
          ...(estimate !== '' ? { estimate: parsedEstimate } : {}),
          ...(dueDate ? { dueDate: parsedDueDate } : {}),
          ...(plannedStart
            ? { plannedStartDate: dateTimestamp(plannedStart) }
            : {}),
          ...(plannedFinish
            ? { plannedFinishDate: dateTimestamp(plannedFinish) }
            : {}),
          ...(plannedDuration !== ''
            ? { plannedDurationMinutes: Number(plannedDuration) }
            : {}),
          ...(parsedProgress !== null
            ? { percentComplete: parsedProgress }
            : {}),
          ...(labelIds.length > 0 ? { labelIds } : {}),
          ...(customFieldValues.length > 0
            ? { customFields: customFieldValues }
            : {}),
        })
    setPending(false)

    if (result.error || !result.data) {
      setError({
        code:
          result.error?.code ??
          (editing ? 'projects/update-failed' : 'projects/create-failed'),
        message: result.error?.message ?? 'Something went wrong.',
      })
      return
    }

    if (issue && expectedRevision !== undefined)
      offerProjectMoveUndo(
        issue,
        updateInput,
        result.data,
        expectedRevision,
        () => router.refresh()
      )

    showScheduleWarning(result.data)
    showDependencyWarning(result.data)
    unsaved.markClean()
    router.push(`/issues/${result.data.identifier}`)
    router.refresh()
  }

  if (useLayout && layout) {
    return (
      <form
        onSubmit={onSubmit}
        {...unsaved.formProps}
        className="max-w-2xl space-y-4"
      >
        {unsaved.prompt}
        {unavailableNotice}
        {error ? (
          <Callout
            tone="negative"
            role="alert"
            label={editing ? 'Issue not updated' : 'Issue not created'}
          >
            {error.message}
          </Callout>
        ) : null}
        {ruleFields.length > 0 ? (
          <ul aria-label="Fields to complete" className="text-fg text-small">
            {ruleFields.map((fieldKey) => (
              <li key={fieldKey}>
                {descriptorLabel(layoutDescriptors, fieldKey)}
              </li>
            ))}
          </ul>
        ) : null}
        <FormRow label="Project" htmlFor="project">
          <RecordSelect
            kind="project"
            id="project"
            disabled={unavailableFields.has('projectId')}
            value={projectId}
            onValueChange={(next) => {
              setProjectId(next)
              setCycleId('')
              setParentIssueId('')
            }}
            options={projects.map((item) => ({
              value: item.id,
              name: item.name,
            }))}
            placeholder="No project"
            clearLabel="No project"
          />
        </FormRow>
        {!editing || teams.length > 0 ? (
          <FormRow label="Owning Team" htmlFor="issue-team">
            <RecordSelect
              kind="team"
              id="issue-team"
              disabled={unavailableFields.has('teamId')}
              value={teamId}
              onValueChange={(next) => changeTeam(next)}
              options={[
                ...(issue?.teamId &&
                !teams.some((team) => team.id === issue.teamId)
                  ? [
                      {
                        value: issue.teamId,
                        name: `Current Team (${issue.teamId})`,
                      },
                    ]
                  : []),
                ...teams.map((team) => ({
                  value: team.id,
                  name: `${team.name} (${team.key})`,
                })),
              ]}
              placeholder={
                editing ? 'Leave unassigned' : 'Use the Project lead Team'
              }
              clearLabel={
                issue?.teamId
                  ? undefined
                  : editing
                    ? 'Leave unassigned'
                    : 'Use the Project lead Team'
              }
            />
            <p className="text-fg-muted text-caption mt-1">
              {editing
                ? 'Moving an Issue keeps its identifier and requires the destination Team to be attached to this Project. Issues with parent or child Issues must move as a subtree.'
                : 'The Team must be attached to the selected Project.'}
            </p>
          </FormRow>
        ) : null}
        <FormRow label="Type" htmlFor="type">
          <NativeSelect
            id="type"
            disabled={unavailableFields.has('typeKey')}
            value={typeKey}
            onChange={(event) => setTypeKey(event.target.value)}
            className="w-full"
          >
            <option value="">Default work item type</option>
            {workItemTypes.map((type) => (
              <option key={type.id} value={type.key}>
                {type.name}
              </option>
            ))}
          </NativeSelect>
        </FormRow>
        <FormRow label="Work kind" htmlFor="work-kind">
          <NativeSelect
            id="work-kind"
            value={workKind}
            onChange={(event) =>
              setWorkKind(event.target.value as WorkKind | '')
            }
            className="w-full"
          >
            <option value="">None</option>
            {WORK_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {WORK_ITEM_ICON_REGISTRY[kind].label} —{' '}
                {WORK_ITEM_ICON_REGISTRY[kind].description}
              </option>
            ))}
          </NativeSelect>
        </FormRow>
        <FormRow label="Cycle" htmlFor="cycle">
          <RecordSelect
            kind="cycle"
            id="cycle"
            disabled={unavailableFields.has('cycleId')}
            value={cycleId}
            onValueChange={(next) => setCycleId(next)}
            options={availableCycles.map((item) => ({
              value: item.id,
              name: item.name,
            }))}
            placeholder="No cycle"
            clearLabel="No cycle"
            projectId={projectId || undefined}
            offers={(id) =>
              !cycles.some((cycle) => cycle.id === id) ||
              availableCycles.some((cycle) => cycle.id === id)
            }
          />
        </FormRow>
        <FormRow label="Parent" htmlFor="parent">
          <NativeSelect
            id="parent"
            disabled={unavailableFields.has('parentIssueId')}
            value={parentIssueId}
            onChange={(event) => setParentIssueId(event.target.value)}
            className="w-full"
          >
            <option value="">No parent</option>
            {parentOptions.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.identifier} — {candidate.title}
              </option>
            ))}
          </NativeSelect>
        </FormRow>
        <ProjectsLayoutRenderer
          layout={layout}
          fields={layoutDescriptors}
          values={layoutSeed}
          controlledValues={{ state: status }}
          onValueChange={(key, value) => {
            if (key === 'state' && typeof value === 'string') setStatus(value)
          }}
        />
        <FormRow label="Summary" htmlFor="issue-summary">
          <Input
            id="issue-summary"
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            maxLength={280}
            placeholder="A short, plain-language summary."
          />
        </FormRow>
        <FormActions
          onCancel={() => unsaved.requestLeave(() => router.back())}
          submitLabel={editing ? 'Save changes' : 'Create issue'}
          pending={pending}
        />
      </form>
    )
  }

  return (
    <form
      onSubmit={onSubmit}
      {...unsaved.formProps}
      className="max-w-2xl space-y-4"
    >
      {unsaved.prompt}
      {unavailableNotice}
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label={editing ? 'Issue not updated' : 'Issue not created'}
        >
          {error.message}
        </Callout>
      ) : null}
      <FormRow label="Title" htmlFor="title" required>
        <Input
          id="title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Fix the login redirect"
          autoFocus
        />
      </FormRow>
      <FormRow label="Summary" htmlFor="issue-summary">
        <Input
          id="issue-summary"
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
          maxLength={280}
          placeholder="A short, plain-language summary."
        />
      </FormRow>
      <FormRow label="Description" htmlFor="description">
        <MarkdownEditor
          id="description"
          name="description"
          value={description}
          onValueChange={setDescription}
          placeholder="Describe the issue in Markdown…"
        />
      </FormRow>
      <FormRow label="Project" htmlFor="project">
        <RecordSelect
          kind="project"
          id="project"
          disabled={unavailableFields.has('projectId')}
          value={projectId}
          onValueChange={(next) => {
            setProjectId(next)
            setGoalId('')
            setTaskListId('')
            setCycleId('')
            setParentIssueId('')
          }}
          options={projects.map((item) => ({
            value: item.id,
            name: item.name,
          }))}
          placeholder="No project"
          clearLabel="No project"
        />
      </FormRow>
      {editing && teams.length > 0 ? (
        <FormRow label="Owning Team" htmlFor="issue-team">
          <RecordSelect
            kind="team"
            id="issue-team"
            disabled={unavailableFields.has('teamId')}
            value={teamId}
            onValueChange={(next) => changeTeam(next)}
            options={[
              ...(issue?.teamId &&
              !teams.some((team) => team.id === issue.teamId)
                ? [
                    {
                      value: issue.teamId,
                      name: `Current Team (${issue.teamId})`,
                    },
                  ]
                : []),
              ...teams.map((team) => ({
                value: team.id,
                name: `${team.name} (${team.key})`,
              })),
            ]}
            placeholder={
              editing ? 'Leave unassigned' : 'Use the Project lead Team'
            }
            clearLabel={
              issue?.teamId
                ? undefined
                : editing
                  ? 'Leave unassigned'
                  : 'Use the Project lead Team'
            }
          />
        </FormRow>
      ) : null}
      <FormRow label="Type" htmlFor="type">
        <NativeSelect
          id="type"
          disabled={unavailableFields.has('typeKey')}
          value={typeKey}
          onChange={(event) => setTypeKey(event.target.value)}
          className="w-full"
        >
          <option value="">Default work item type</option>
          {workItemTypes.map((type) => (
            <option key={type.id} value={type.key}>
              {type.name}
            </option>
          ))}
        </NativeSelect>
      </FormRow>
      <FormRow label="Work kind" htmlFor="work-kind">
        <NativeSelect
          id="work-kind"
          value={workKind}
          onChange={(event) => setWorkKind(event.target.value as WorkKind | '')}
          className="w-full"
        >
          <option value="">None</option>
          {WORK_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {WORK_ITEM_ICON_REGISTRY[kind].label} —{' '}
              {WORK_ITEM_ICON_REGISTRY[kind].description}
            </option>
          ))}
        </NativeSelect>
      </FormRow>
      <FormRow label="Status" htmlFor="status">
        <NativeSelect
          id="status"
          disabled={unavailableFields.has('status')}
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="w-full"
        >
          <option value="">Default workflow state</option>
          {workflowStates.map((state) => (
            <option key={state.id} value={state.key}>
              {state.name}
            </option>
          ))}
        </NativeSelect>
      </FormRow>
      <FormRow label="Goal" htmlFor="goal">
        <RecordSelect
          kind="goal"
          id="goal"
          disabled={!projectId || unavailableFields.has('goalId')}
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
      <FormRow label="Task list" htmlFor="task-list">
        <NativeSelect
          id="task-list"
          disabled={!projectId || unavailableFields.has('taskListId')}
          value={taskListId}
          onChange={(event) => setTaskListId(event.target.value)}
          className="w-full"
        >
          <option value="">No task list</option>
          {availableTaskLists.map((taskList) => (
            <option key={taskList.id} value={taskList.id}>
              {taskList.name}
            </option>
          ))}
        </NativeSelect>
      </FormRow>
      <FormRow label="Cycle" htmlFor="cycle">
        <RecordSelect
          kind="cycle"
          id="cycle"
          disabled={unavailableFields.has('cycleId')}
          value={cycleId}
          onValueChange={(next) => setCycleId(next)}
          options={availableCycles.map((item) => ({
            value: item.id,
            name: item.name,
          }))}
          placeholder="No cycle"
          clearLabel="No cycle"
          projectId={projectId || undefined}
          offers={(id) =>
            !cycles.some((cycle) => cycle.id === id) ||
            availableCycles.some((cycle) => cycle.id === id)
          }
        />
      </FormRow>
      {typeKey === 'bug' && (
        // TODO(guidance): "Introduced in" form row label has no copy in guidance/ui-copy.md.
        <FormRow label="Introduced in" htmlFor="introduced-in-release">
          <RecordSelect
            kind="release"
            id="introduced-in-release"
            disabled={unavailableFields.has('introducedInReleaseId')}
            value={introducedInReleaseId}
            onValueChange={(next) => setIntroducedInReleaseId(next)}
            options={releases.map((item) => ({
              value: item.id,
              name: item.version ? `${item.name} (${item.version})` : item.name,
            }))}
            placeholder="None"
            clearLabel="None"
            projectId={projectId}
          />
        </FormRow>
      )}
      <FormRow label="Priority" htmlFor="priority">
        <NativeSelect
          id="priority"
          value={priority}
          onChange={(event) =>
            setPriority(event.target.value as typeof priority)
          }
          className="w-full"
        >
          {ISSUE_PRIORITIES.map((item) => (
            <option key={item} value={item}>
              {item === 'none'
                ? 'No priority'
                : item.charAt(0).toUpperCase() + item.slice(1)}
            </option>
          ))}
        </NativeSelect>
      </FormRow>
      <FormRow label="Assignee" htmlFor="assignee">
        <RecordSelect
          kind="person"
          id="assignee"
          disabled={unavailableFields.has('assigneeUserId')}
          value={assigneeUserId}
          onValueChange={(next) => setAssigneeUserId(next)}
          options={members.map((item) => ({
            value: item.userId,
            name: item.label,
          }))}
          placeholder="Unassigned"
          clearLabel="Unassigned"
        />
      </FormRow>
      <FormRow label="Parent" htmlFor="parent">
        <NativeSelect
          id="parent"
          disabled={unavailableFields.has('parentIssueId')}
          value={parentIssueId}
          onChange={(event) => setParentIssueId(event.target.value)}
          className="w-full"
        >
          <option value="">No parent</option>
          {parentOptions.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {candidate.identifier} — {candidate.title}
            </option>
          ))}
        </NativeSelect>
      </FormRow>
      <FormRow label="Estimate" htmlFor="estimate">
        <Input
          id="estimate"
          type="number"
          min={0}
          max={100}
          step={1}
          value={estimate}
          onChange={(event) => setEstimate(event.target.value)}
          placeholder="Points"
        />
      </FormRow>
      <FormRow label="Due date" htmlFor="due-date">
        <Input
          id="due-date"
          type="date"
          value={dueDate}
          onChange={(event) => setDueDate(event.target.value)}
        />
      </FormRow>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormRow label="Planned start" htmlFor="planned-start">
          <Input
            id="planned-start"
            type="date"
            value={plannedStart}
            onChange={(event) => setPlannedStart(event.target.value)}
          />
        </FormRow>
        <FormRow label="Planned finish" htmlFor="planned-finish">
          <Input
            id="planned-finish"
            type="date"
            value={plannedFinish}
            onChange={(event) => setPlannedFinish(event.target.value)}
          />
        </FormRow>
      </div>
      <FormRow label="Planned duration (minutes)" htmlFor="planned-duration">
        <Input
          id="planned-duration"
          type="number"
          min={0}
          step={1}
          value={plannedDuration}
          onChange={(event) => setPlannedDuration(event.target.value)}
        />
      </FormRow>
      <FormRow label="Percent complete" htmlFor="issue-percent-complete">
        <Input
          id="issue-percent-complete"
          type="number"
          min={0}
          max={100}
          step={1}
          value={progress}
          onChange={(event) => setProgress(event.target.value)}
        />
      </FormRow>
      {labels.length > 0 ? (
        <FormRow label="Labels">
          <LabelGroupPicker
            labels={labels}
            selectedIds={labelIds}
            onToggle={(id) =>
              setLabelIds((current) =>
                toggleLabelSelection(labels, current, id)
              )
            }
          />
        </FormRow>
      ) : null}
      {applicableFields.map((field) => (
        <CustomFieldControl
          key={field.id}
          field={field}
          value={values[field.id] ?? initialFieldValue(field)}
          onChange={(value) =>
            setValues((current) => ({ ...current, [field.id]: value }))
          }
        />
      ))}
      <FormActions
        onCancel={() => unsaved.requestLeave(() => router.back())}
        submitLabel={editing ? 'Save changes' : 'Create issue'}
        pending={pending}
        disabled={!title.trim()}
      />
    </form>
  )
}

function CustomFieldControl({
  field,
  value,
  onChange,
}: {
  field: CustomField
  value: FieldValue
  onChange: (value: FieldValue) => void
}) {
  const options = customFieldOptions(field)
  const inputId = `custom-field-${field.id}`
  if (field.fieldType === 'boolean')
    return (
      <FormRow label={field.label} htmlFor={inputId} required={field.required}>
        <input
          id={inputId}
          type="checkbox"
          checked={value === true}
          onChange={(event) => onChange(event.target.checked)}
        />
      </FormRow>
    )
  if (field.fieldType === 'select')
    return (
      <FormRow label={field.label} htmlFor={inputId} required={field.required}>
        <NativeSelect
          id={inputId}
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => onChange(event.target.value)}
          className="w-full"
        >
          <option value="">Select…</option>
          {options.map((option) => (
            <option key={option.key} value={option.key}>
              {option.label}
            </option>
          ))}
        </NativeSelect>
      </FormRow>
    )
  if (field.fieldType === 'multi-select') {
    const selected = Array.isArray(value) ? value : []
    return (
      <FormRow label={field.label} required={field.required}>
        <div className="space-y-2">
          {options.map((option) => (
            <label
              key={option.key}
              className="text-fg text-small flex items-center gap-2"
            >
              <input
                type="checkbox"
                checked={selected.includes(option.key)}
                onChange={(event) =>
                  onChange(
                    event.target.checked
                      ? [...selected, option.key]
                      : selected.filter((key) => key !== option.key)
                  )
                }
              />
              {option.label}
            </label>
          ))}
        </div>
      </FormRow>
    )
  }
  const inputType =
    field.fieldType === 'date'
      ? 'date'
      : field.fieldType === 'number' || field.fieldType === 'decimal'
        ? 'number'
        : 'text'
  if (field.fieldType === 'textarea') {
    return (
      <FormRow label={field.label} htmlFor={inputId} required={field.required}>
        <Textarea
          id={inputId}
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => onChange(event.target.value)}
          rows={4}
        />
      </FormRow>
    )
  }
  return (
    <FormRow label={field.label} htmlFor={inputId} required={field.required}>
      <Input
        id={inputId}
        type={inputType}
        step={field.fieldType === 'decimal' ? 'any' : undefined}
        value={
          field.fieldType === 'date' && typeof value === 'number'
            ? dateInputValue(value)
            : typeof value === 'string' || typeof value === 'number'
              ? String(value)
              : ''
        }
        onChange={(event) => {
          const raw = event.target.value
          if (field.fieldType === 'date') onChange(dateTimestamp(raw))
          else if (
            field.fieldType === 'number' ||
            field.fieldType === 'decimal'
          )
            onChange(raw === '' ? '' : Number(raw))
          else onChange(raw)
        }}
      />
    </FormRow>
  )
}

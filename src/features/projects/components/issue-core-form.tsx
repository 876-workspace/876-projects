'use client'

import type {
  Issue,
  IssueTemplate,
  IssueDraft,
  IssueDraftFields,
  Project,
  WorkflowState,
} from '@876/projects/contracts'
import {
  ISSUE_TEMPLATE_FIELD_LABELS,
  missingIssueTemplateFields,
} from '@876/projects/contracts'
import { MarkdownEditor } from '@/components/ui/components/markdown-editor'
import { useRouter } from 'next/navigation'
import { useRef, useState, type FormEvent } from 'react'
import { issuesClient } from '@/lib/client'
import { request } from '@/lib/client/request'
import Link from 'next/link'
import { useProjectGoalOptions } from './use-project-goal-options'
import { IssueTemplatePicker } from './issue-template-picker.js'
import { IssueTemplateSchedules } from './issue-template-schedules.js'
import {
  currentIssueRevision,
  offerPropertyUndo,
  projectMoveIsLossless,
  recordIssueRevision,
} from './issue-property-mutation'
import { Callout } from '@/design-system/data/callout'
import { FormRow } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { ActionButton } from '@/design-system/primitives/action-button'
import { RecordSelect } from '@/features/pickers/record-select'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

type Props = {
  issue?: Issue
  initialDraft?: IssueDraft
  initialTemplate?: IssueTemplate | null
  initialProjectId?: string
  selection?: {
    draftId: string
    issueRef: string
    teamId: string | null
    title: string
    description: string
  }
  onCreated?: (issue: Issue) => void
  projects: Project[]
  workflowStates: WorkflowState[]
  members: Array<{ userId: string; label: string }>
  workItemTypes?: Array<{ key: string; name: string }>
  labels?: Array<{ id: string; name: string }>
}

export function IssueCoreForm({
  issue,
  initialDraft,
  initialTemplate = null,
  initialProjectId = '',
  selection,
  onCreated,
  projects,
  workflowStates,
  members,
  workItemTypes = [],
  labels = [],
}: Props) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const initial = initialDraft?.fields
  const [title, setTitle] = useState(
    issue?.title ?? initial?.title ?? selection?.title ?? ''
  )
  const [description, setDescription] = useState(
    issue?.description ?? initial?.description ?? selection?.description ?? ''
  )
  const [projectId, setProjectId] = useState(
    issue?.projectId ?? initial?.projectId ?? initialProjectId
  )
  const [goalId, setGoalId] = useState(issue?.goal?.id ?? '')
  const goalOptions = useProjectGoalOptions(projectId || null)
  const [status, setStatus] = useState(
    issue?.status ??
      initial?.status ??
      workflowStates.find((s) => s.isDefault)?.key ??
      ''
  )
  const [priority, setPriority] = useState<Issue['priority']>(
    issue?.priority ?? initial?.priority ?? 'none'
  )
  const [assigneeUserId, setAssignee] = useState(
    issue?.assigneeUserId ?? initial?.assigneeUserId ?? ''
  )
  const [dueDate, setDueDate] = useState(
    (issue?.dueDate ?? initial?.dueDate) != null
      ? new Date((issue?.dueDate ?? initial?.dueDate ?? 0) * 1000)
          .toISOString()
          .slice(0, 10)
      : ''
  )
  const [template, setTemplate] = useState<IssueTemplate | null>(
    initialTemplate
  )
  const templateId = template?.id ?? initial?.templateId ?? ''
  const [typeKey, setType] = useState('')
  const [labelIds, setLabelIds] = useState<string[]>([])
  const [relationship, setRelationship] = useState<'related' | 'child'>(
    'related'
  )
  const [teamId, setTeamId] = useState(initial?.teamId ?? null)
  const [savedDraft, setSavedDraft] = useState(initialDraft)
  const [saveConfirmation, setSaveConfirmation] = useState(false)
  const busy = useRef(false)
  const [workspaceTemplate, setWorkspaceTemplate] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function applyTemplate(template: IssueTemplate | null) {
    setTemplate(template)
    setType(template?.definition.defaults.typeKey ?? '')
    setLabelIds(template?.definition.defaults.labelIds ?? [])
    setTeamId(template?.teamId ?? null)
    setWorkspaceTemplate(Boolean(template && !template.teamId))
    const defaults = template?.definition.defaults
    if (!defaults) return
    // Prefill so the explicit values the form sends match the template.
    if (!selection && defaults.description !== undefined)
      setDescription(defaults.description ?? '')
    if (defaults.priority) setPriority(defaults.priority)
    if (
      defaults.stateKey &&
      workflowStates.some((s) => s.key === defaults.stateKey)
    )
      setStatus(defaults.stateKey)
    if (defaults.assigneeUserId !== undefined)
      setAssignee(defaults.assigneeUserId ?? '')
    if (
      !selection &&
      defaults.projectId &&
      projects.some((p) => p.id === defaults.projectId)
    )
      changeProject(defaults.projectId)
  }

  function changeProject(next: string) {
    if (next === projectId) return
    setProjectId(next)
    setGoalId('')
  }

  function draftFields(): IssueDraftFields {
    return {
      title,
      description: description || null,
      projectId: projectId || null,
      status: status || null,
      priority,
      assigneeUserId: assigneeUserId || null,
      teamId,
      templateId: templateId || null,
      dueDate: dueDate
        ? Math.floor(Date.parse(`${dueDate}T00:00:00Z`) / 1000)
        : null,
    }
  }

  async function saveDraft() {
    if (issue || busy.current) return
    busy.current = true
    setSaving(true)
    setError(null)
    setSaveConfirmation(false)
    try {
      const target = savedDraft
        ? `/api/issue-drafts/${encodeURIComponent(savedDraft.id)}`
        : '/api/issue-drafts'
      const fields = draftFields()
      const result = await request<IssueDraft>(target, {
        method: savedDraft ? 'PATCH' : 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          savedDraft ? { revision: savedDraft.revision, fields } : fields
        ),
      })
      if (!result.data)
        setError(result.error?.message ?? 'The draft could not be saved.')
      else {
        setSavedDraft(result.data)
        setSaveConfirmation(true)
      }
    } catch {
      setError('The draft could not be saved.')
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current) return
    if (template && !issue) {
      const missing = missingIssueTemplateFields(
        template.definition.requiredFields,
        {
          description,
          assigneeUserId,
          typeKey,
          labelIds,
        }
      )
      if (missing.length) {
        setError(
          `This issue template requires: ${missing.map((field) => ISSUE_TEMPLATE_FIELD_LABELS[field]).join(', ')}.`
        )
        return
      }
    }
    busy.current = true
    setSaving(true)
    setSaveConfirmation(false)
    setError(null)
    try {
      const fields = draftFields()
      const input = {
        title: fields.title.trim(),
        description: fields.description?.trim() || null,
        projectId: fields.projectId,
        ...(!issue && goalId ? { goalId } : {}),
        ...(issue &&
        goalId !== (issue.goal?.id ?? '') &&
        (!goalId || goalOptions.goals.some((goal) => goal.id === goalId))
          ? { goalId: goalId || null }
          : {}),
        status: fields.status ?? undefined,
        priority: fields.priority,
        assigneeUserId: fields.assigneeUserId,
        dueDate: fields.dueDate,
      }
      const expectedRevision = issue
        ? currentIssueRevision(issue.identifier, issue.revision)
        : undefined
      const result = issue
        ? await issuesClient.update(issue.identifier, {
            ...input,
            expectedRevision,
          })
        : await issuesClient.create({
            ...input,
            ...(typeKey ? { typeKey } : {}),
            ...(templateId ? { templateId, labelIds } : {}),
            ...(teamId ? { teamId } : {}),
            ...(savedDraft
              ? {
                  savedDraft: {
                    id: savedDraft.id,
                    revision: savedDraft.revision,
                  },
                }
              : {}),
            ...(selection
              ? {
                  ...(selection.teamId ? { teamId: selection.teamId } : {}),
                  selectionSource: {
                    issueRef: selection.issueRef,
                    draftId: selection.draftId,
                    relationship,
                  },
                }
              : {}),
          })
      if (result.error || !result.data) {
        setError(result.error?.message ?? 'The issue could not be saved.')
        return
      }
      if (issue) {
        recordIssueRevision(issue.identifier, result.data.revision)
        // A project move clears project-scoped structure. Only offer an inverse
        // when this form changed no other field and nothing was cleared.
        if (
          expectedRevision === issue.revision &&
          (input.projectId ?? null) !== issue.projectId &&
          input.title === issue.title &&
          (!('goalId' in input) || input.goalId === (issue.goal?.id ?? null)) &&
          input.description === issue.description &&
          input.status === issue.status &&
          input.priority === issue.priority &&
          input.assigneeUserId === issue.assigneeUserId &&
          input.dueDate === issue.dueDate &&
          projectMoveIsLossless(issue, result.data)
        ) {
          offerPropertyUndo(
            issue.identifier,
            result.data.revision,
            { projectId: issue.projectId },
            () => router.refresh()
          )
        }
      }
      if (onCreated) {
        onCreated(result.data)
        return
      }
      unsaved.markClean()
      router.push(`/issues/${encodeURIComponent(result.data.identifier)}`)
      router.refresh()
    } catch {
      setError('The issue could not be saved. Please try again.')
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  return (
    <form
      {...unsaved.formProps}
      onSubmit={submit}
      className="space-y-5"
      aria-label={issue ? 'Edit issue' : 'Create issue'}
    >
      {unsaved.prompt}
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label="The issue could not be saved"
        >
          {error}
        </Callout>
      ) : null}
      {issue ? null : (
        <IssueTemplatePicker
          value={templateId}
          initialTemplate={initialTemplate}
          onSelect={applyTemplate}
        />
      )}
      <FormRow label="Title" htmlFor="issue-title">
        <Input
          id="issue-title"
          required
          maxLength={300}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </FormRow>
      {!issue ? (
        <FormRow label="Type" htmlFor="issue-type">
          <NativeSelect
            id="issue-type"
            value={typeKey}
            onChange={(event) => setType(event.target.value)}
          >
            <option value="">Use project default</option>
            {workItemTypes.map((type) => (
              <option key={type.key} value={type.key}>
                {type.name}
              </option>
            ))}
          </NativeSelect>
        </FormRow>
      ) : null}
      {!issue && template ? (
        <>
          <FormRow label="Labels" htmlFor="template-issue-labels">
            <NativeSelect
              id="template-issue-labels"
              multiple
              value={labelIds}
              onChange={(event) =>
                setLabelIds(
                  Array.from(event.target.selectedOptions, (item) => item.value)
                )
              }
            >
              {labels.map((label) => (
                <option key={label.id} value={label.id}>
                  {label.name}
                </option>
              ))}
            </NativeSelect>
          </FormRow>
        </>
      ) : null}
      <FormRow label="Description" htmlFor="issue-description">
        <MarkdownEditor
          id="issue-description"
          name="description"
          value={description}
          onValueChange={setDescription}
          placeholder="Describe the issue in Markdown…"
        />
      </FormRow>
      {selection ? (
        <FormRow
          label="Link to source as"
          htmlFor="issue-selection-relationship"
        >
          <NativeSelect
            id="issue-selection-relationship"
            value={relationship}
            onChange={(event) =>
              setRelationship(
                event.target.value === 'child' ? 'child' : 'related'
              )
            }
          >
            <option value="related">Related issue</option>
            <option value="child">Sub-issue</option>
          </NativeSelect>
        </FormRow>
      ) : null}
      <FormRow label="Project" htmlFor="issue-project">
        <RecordSelect
          kind="project"
          id="issue-project"
          disabled={Boolean(selection)}
          value={projectId}
          onValueChange={(next) => changeProject(next)}
          options={[
            ...(projectId &&
            !projects.some((project) => project.id === projectId)
              ? [{ value: projectId, name: 'Saved project unavailable' }]
              : []),
            ...projects.map((item) => ({ value: item.id, name: item.name })),
          ]}
          placeholder="No project"
          clearLabel="No project"
        />
      </FormRow>
      {!issue && workspaceTemplate && templateId && projectId ? (
        <IssueTemplateSchedules
          key={`${projectId}:${templateId}`}
          projectId={projectId}
          templateId={templateId}
          title={title}
        />
      ) : null}
      {projectId ? (
        <FormRow label="Goal" htmlFor="issue-goal">
          <RecordSelect
            kind="goal"
            id="issue-goal"
            disabled={goalOptions.loading || Boolean(goalOptions.error)}
            value={goalId}
            onValueChange={(next) => setGoalId(next)}
            options={[
              ...(issue?.goal &&
              !goalOptions.goals.some((goal) => goal.id === issue.goal?.id)
                ? [{ value: issue.goal.id, name: issue.goal.name }]
                : []),
              ...goalOptions.goals.map((item) => ({
                value: item.id,
                name: item.name,
              })),
            ]}
            placeholder="No goal"
            clearLabel="No goal"
            projectId={projectId || undefined}
          />
          {goalOptions.error ? <p role="status">{goalOptions.error}</p> : null}
        </FormRow>
      ) : null}
      <FormRow label="Status" htmlFor="issue-status">
        <NativeSelect
          id="issue-status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          {status && !workflowStates.some((state) => state.key === status) ? (
            <option value={status}>Saved status unavailable</option>
          ) : null}
          {workflowStates.map((state) => (
            <option key={state.id} value={state.key}>
              {state.name}
            </option>
          ))}
        </NativeSelect>
      </FormRow>
      <FormRow label="Priority" htmlFor="issue-priority">
        <NativeSelect
          id="issue-priority"
          value={priority}
          onChange={(e) => setPriority(e.target.value as Issue['priority'])}
        >
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
          <option value="none">No priority</option>
        </NativeSelect>
      </FormRow>
      <FormRow label="Assignee" htmlFor="issue-assignee">
        <RecordSelect
          kind="person"
          id="issue-assignee"
          value={assigneeUserId}
          onValueChange={(next) => setAssignee(next)}
          options={[
            ...(assigneeUserId &&
            !members.some((member) => member.userId === assigneeUserId)
              ? [{ value: assigneeUserId, name: 'Saved assignee unavailable' }]
              : []),
            ...members.map((item) => ({
              value: item.userId,
              name: item.label,
            })),
          ]}
          placeholder="Unassigned"
          clearLabel="Unassigned"
        />
      </FormRow>
      <FormRow label="Due date" htmlFor="issue-due-date">
        <Input
          id="issue-due-date"
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
        />
      </FormRow>
      <div className="flex flex-wrap items-center gap-3">
        <ActionButton type="submit" busy={saving} disabled={!title.trim()}>
          {issue ? 'Save issue' : savedDraft ? 'Publish issue' : 'Create issue'}
        </ActionButton>
        {issue ? null : (
          <ActionButton
            type="button"
            variant="outline"
            busy={saving}
            onClick={saveDraft}
          >
            {savedDraft ? 'Save draft changes' : 'Save as draft'}
          </ActionButton>
        )}
      </div>
      {saveConfirmation && savedDraft ? (
        <p role="status">
          Draft saved privately.{' '}
          <Link href="/issues/drafts" className="underline">
            My drafts
          </Link>
        </p>
      ) : null}
    </form>
  )
}

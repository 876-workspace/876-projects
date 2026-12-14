'use client'

import type {
  Issue,
  IssueTemplate,
  IssueDraft,
  IssueDraftFields,
  Project,
  WorkflowState,
} from '@876/projects/contracts'
import { MarkdownEditor } from '@/components/ui/components/markdown-editor'
import { useRouter } from 'next/navigation'
import { useRef, useState, type FormEvent } from 'react'
import { issuesClient } from '@/lib/client'
import { request } from '@/lib/client/request'
import Link from 'next/link'
import { IssueTemplatePicker } from './issue-template-picker.js'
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
import { Button } from '@/design-system/primitives/button'

type Props = {
  issue?: Issue
  initialDraft?: IssueDraft
  initialTemplate?: IssueTemplate | null
  initialProjectId?: string
  projects: Project[]
  workflowStates: WorkflowState[]
  members: Array<{ userId: string; label: string }>
}

export function IssueCoreForm({
  issue,
  initialDraft,
  initialTemplate = null,
  initialProjectId = '',
  projects,
  workflowStates,
  members,
}: Props) {
  const router = useRouter()
  const initial = initialDraft?.fields
  const [title, setTitle] = useState(issue?.title ?? initial?.title ?? '')
  const [description, setDescription] = useState(
    issue?.description ?? initial?.description ?? ''
  )
  const [projectId, setProjectId] = useState(
    issue?.projectId ?? initial?.projectId ?? initialProjectId
  )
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
  const [templateId, setTemplateId] = useState(initial?.templateId ?? '')
  const [teamId, setTeamId] = useState(initial?.teamId ?? null)
  const [savedDraft, setSavedDraft] = useState(initialDraft)
  const [saveConfirmation, setSaveConfirmation] = useState(false)
  const busy = useRef(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function applyTemplate(template: IssueTemplate | null) {
    setTemplateId(template?.id ?? '')
    setTeamId(template?.teamId ?? null)
    const defaults = template?.definition.defaults
    if (!defaults) return
    // Prefill so the explicit values the form sends match the template.
    if (defaults.description) setDescription(defaults.description)
    if (defaults.priority) setPriority(defaults.priority)
    if (
      defaults.stateKey &&
      workflowStates.some((s) => s.key === defaults.stateKey)
    )
      setStatus(defaults.stateKey)
    if (defaults.assigneeUserId) setAssignee(defaults.assigneeUserId)
    if (defaults.projectId && projects.some((p) => p.id === defaults.projectId))
      setProjectId(defaults.projectId)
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
            ...(templateId ? { templateId } : {}),
            ...(teamId ? { teamId } : {}),
            ...(savedDraft
              ? {
                  savedDraft: {
                    id: savedDraft.id,
                    revision: savedDraft.revision,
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
      onSubmit={submit}
      className="space-y-5"
      aria-label={issue ? 'Edit issue' : 'Create issue'}
    >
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
      <FormRow label="Description" htmlFor="issue-description">
        <MarkdownEditor
          id="issue-description"
          name="description"
          value={description}
          onValueChange={setDescription}
          placeholder="Describe the issue in Markdown…"
        />
      </FormRow>
      <FormRow label="Project" htmlFor="issue-project">
        <NativeSelect
          id="issue-project"
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
        >
          <option value="">No project</option>
          {projectId &&
          !projects.some((project) => project.id === projectId) ? (
            <option value={projectId}>Saved project unavailable</option>
          ) : null}
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </NativeSelect>
      </FormRow>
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
        <NativeSelect
          id="issue-assignee"
          value={assigneeUserId}
          onChange={(e) => setAssignee(e.target.value)}
        >
          <option value="">Unassigned</option>
          {assigneeUserId &&
          !members.some((member) => member.userId === assigneeUserId) ? (
            <option value={assigneeUserId}>Saved assignee unavailable</option>
          ) : null}
          {members.map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.label}
            </option>
          ))}
        </NativeSelect>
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
        <Button type="submit" disabled={saving || !title.trim()}>
          {saving
            ? 'Saving…'
            : issue
              ? 'Save issue'
              : savedDraft
                ? 'Publish issue'
                : 'Create issue'}
        </Button>
        {issue ? null : (
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={saveDraft}
          >
            {savedDraft ? 'Save draft changes' : 'Save as draft'}
          </Button>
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

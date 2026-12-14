'use client'

import type {
  Issue,
  IssueTemplate,
  Project,
  WorkflowState,
} from '@876/projects/contracts'
import { MarkdownEditor } from '@/components/ui/components/markdown-editor'
import { useRouter } from 'next/navigation'
import { useRef, useState, type FormEvent } from 'react'
import { issuesClient } from '@/lib/client'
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
}

export function IssueCoreForm({
  issue,
  initialProjectId = '',
  selection,
  onCreated,
  projects,
  workflowStates,
  members,
}: Props) {
  const router = useRouter()
  const [title, setTitle] = useState(issue?.title ?? selection?.title ?? '')
  const [description, setDescription] = useState(
    issue?.description ?? selection?.description ?? ''
  )
  const [projectId, setProjectId] = useState(
    issue?.projectId ?? initialProjectId
  )
  const [status, setStatus] = useState(
    issue?.status ?? workflowStates.find((s) => s.isDefault)?.key ?? ''
  )
  const [priority, setPriority] = useState<Issue['priority']>(
    issue?.priority ?? 'none'
  )
  const [assigneeUserId, setAssignee] = useState(issue?.assigneeUserId ?? '')
  const [dueDate, setDueDate] = useState(
    issue?.dueDate
      ? new Date(issue.dueDate * 1000).toISOString().slice(0, 10)
      : ''
  )
  const [templateId, setTemplateId] = useState('')
  const activeSubmission = useRef(false)
  const [relationship, setRelationship] = useState<'related' | 'child'>(
    'related'
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function applyTemplate(template: IssueTemplate | null) {
    setTemplateId(template?.id ?? '')
    const defaults = template?.definition.defaults
    if (!defaults) return
    // Prefill so the explicit values the form sends match the template.
    if (!selection && defaults.description) setDescription(defaults.description)
    if (defaults.priority) setPriority(defaults.priority)
    if (
      defaults.stateKey &&
      workflowStates.some((s) => s.key === defaults.stateKey)
    )
      setStatus(defaults.stateKey)
    if (defaults.assigneeUserId) setAssignee(defaults.assigneeUserId)
    if (
      !selection &&
      defaults.projectId &&
      projects.some((p) => p.id === defaults.projectId)
    )
      setProjectId(defaults.projectId)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (activeSubmission.current) return
    activeSubmission.current = true
    setSaving(true)
    setError(null)
    try {
      const input = {
        title: title.trim(),
        description: description.trim() || null,
        projectId: projectId || null,
        status: status || undefined,
        priority,
        assigneeUserId: assigneeUserId || null,
        dueDate: dueDate
          ? Math.floor(Date.parse(`${dueDate}T00:00:00Z`) / 1000)
          : null,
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
      router.push(`/issues/${encodeURIComponent(result.data.identifier)}`)
      router.refresh()
    } catch {
      setError('The issue could not be saved. Please try again.')
    } finally {
      activeSubmission.current = false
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
        <IssueTemplatePicker value={templateId} onSelect={applyTemplate} />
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
        <NativeSelect
          id="issue-project"
          disabled={Boolean(selection)}
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
        >
          <option value="">No project</option>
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
      <Button type="submit" disabled={saving || !title.trim()}>
        {saving ? 'Saving…' : issue ? 'Save issue' : 'Create issue'}
      </Button>
    </form>
  )
}

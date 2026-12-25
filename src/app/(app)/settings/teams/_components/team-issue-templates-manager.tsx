'use client'

import { useState } from 'react'
import type {
  IssueTemplate,
  IssueTemplateDefinition,
  IssueTemplateField,
  TeamIssueTemplateDefaults,
} from '@876/projects/contracts'
import { ISSUE_TEMPLATE_FIELD_LABELS } from '@876/projects/contracts'
import { request } from '@/lib/client/request'
import { NativeSelect } from '@/design-system/forms/native-select'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { Card, CardContent } from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'
import { Input } from '@/design-system/forms/input'
import { RecordSelect } from '@/features/pickers/record-select'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

const PRIORITIES = ['none', 'low', 'medium', 'high', 'urgent'] as const
type Priority = (typeof PRIORITIES)[number]
const MAX_SUB_ISSUES = 20

type Draft = {
  id: string | null
  name: string
  description: string
  titlePrefix: string
  body: string
  priority: Priority | ''
  stateKey: string
  typeKey: string
  assigneeUserId: string
  labelIds: string[]
  requiredFields: IssueTemplateField[]
  subIssues: string[]
}

const emptyDraft: Draft = {
  id: null,
  name: '',
  description: '',
  titlePrefix: '',
  body: '',
  priority: '',
  stateKey: '',
  typeKey: '',
  assigneeUserId: '',
  labelIds: [],
  requiredFields: [],
  subIssues: [],
}

function toDraft(template: IssueTemplate): Draft {
  const { defaults, subIssues } = template.definition
  return {
    id: template.id,
    name: template.name,
    description: template.description ?? '',
    titlePrefix: defaults.titlePrefix ?? '',
    body: defaults.description ?? '',
    priority: defaults.priority ?? '',
    stateKey: defaults.stateKey ?? '',
    typeKey: defaults.typeKey ?? '',
    assigneeUserId: defaults.assigneeUserId ?? '',
    labelIds: defaults.labelIds ?? [],
    requiredFields: template.definition.requiredFields ?? [],
    subIssues: (subIssues ?? []).map((item) => item.title),
  }
}

function toDefinition(
  draft: Draft,
  previous?: IssueTemplateDefinition
): IssueTemplateDefinition {
  // Preserve defaults that this editor does not expose and defaults for unchanged child blueprints.
  const defaults: IssueTemplateDefinition['defaults'] = {
    ...previous?.defaults,
  }
  const set = <K extends keyof typeof defaults>(
    key: K,
    value: (typeof defaults)[K] | '' | undefined
  ) => {
    if (value === '' || value === undefined) delete defaults[key]
    else defaults[key] = value as (typeof defaults)[K]
  }
  set('titlePrefix', draft.titlePrefix.trim())
  set('description', draft.body.trim())
  set('priority', draft.priority)
  set('stateKey', draft.stateKey)
  set('typeKey', draft.typeKey)
  set('assigneeUserId', draft.assigneeUserId)
  set('labelIds', draft.labelIds.length ? draft.labelIds : undefined)
  const titles = draft.subIssues.map((title) => title.trim()).filter(Boolean)
  return {
    schemaVersion: 1,
    defaults,
    ...(draft.requiredFields.length
      ? { requiredFields: draft.requiredFields }
      : {}),
    ...(titles.length
      ? {
          subIssues: titles.map((title, index) => ({
            title,
            ...(previous?.subIssues?.[index]?.title === title &&
            previous.subIssues[index].defaults
              ? { defaults: previous.subIssues[index].defaults }
              : {}),
          })),
        }
      : {}),
  }
}

function errorMessage(error: { code: string; message: string }): string {
  if (
    error.code === 'projects/team-not-found' ||
    error.code === 'projects/template-not-found'
  )
    return 'This template or Team was not found, or you cannot manage this Team.'
  if (error.code === 'projects/workflow-state-invalid-for-team')
    return 'The chosen state is not part of this Team workflow.'
  return error.message
}

export function TemplatePreview({
  draft,
  stateNames,
}: {
  draft: Draft
  stateNames: Map<string, string>
}) {
  const titles = draft.subIssues.map((title) => title.trim()).filter(Boolean)
  return (
    <section
      aria-label="Template preview"
      className="rounded-control border-line bg-filled border p-3"
    >
      <h4 className="text-fg text-small font-semibold">
        {[draft.titlePrefix.trim(), 'Your title'].filter(Boolean).join(' ')}
      </h4>
      <dl className="text-caption mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="text-fg-muted">Priority</dt>
        <dd className="text-fg">{draft.priority || 'Not set'}</dd>
        <dt className="text-fg-muted">Status</dt>
        <dd className="text-fg">
          {draft.stateKey
            ? (stateNames.get(draft.stateKey) ?? draft.stateKey)
            : 'Team default'}
        </dd>
        <dt className="text-fg-muted">Description</dt>
        <dd className="text-fg whitespace-pre-wrap">
          {draft.body.trim() || 'Empty'}
        </dd>
      </dl>
      <p className="text-fg-muted text-caption mt-2">
        {titles.length
          ? `Creates ${titles.length} sub-${titles.length === 1 ? 'issue' : 'issues'}:`
          : 'Creates no sub-issues.'}
      </p>
      {titles.length ? (
        <ol className="text-fg text-caption list-decimal pl-5">
          {titles.map((title, index) => (
            <li key={`${index}-${title}`}>{title}</li>
          ))}
        </ol>
      ) : null}
    </section>
  )
}

export function TeamIssueTemplatesManager({
  teamId,
  initialTemplates,
  initialDefaults,
  states,
  types = [],
  people = [],
  labels = [],
  canManage,
  loadError = null,
}: {
  teamId: string
  initialTemplates: IssueTemplate[]
  initialDefaults: TeamIssueTemplateDefaults | null
  states: Array<{ key: string; name: string }>
  types?: Array<{ key: string; name: string }>
  people?: Array<{ userId: string; label: string }>
  labels?: Array<{ id: string; name: string }>
  canManage: boolean
  loadError?: string | null
}) {
  const unsaved = useUnsavedChanges()
  const [templates, setTemplates] = useState(initialTemplates)
  const [defaults, setDefaults] = useState<TeamIssueTemplateDefaults | null>(
    initialDefaults
  )
  const [draft, setDraft] = useState<Draft | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const stateNames = new Map(states.map((state) => [state.key, state.name]))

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
        'The templates could not be changed. Check your connection and try again.'
      )
      return null
    } finally {
      setPending(false)
    }
  }

  async function save() {
    if (!draft) return
    const name = draft.name.trim()
    if (!name) return setError('Enter a name for the template.')
    const previous = templates.find((item) => item.id === draft.id)?.definition
    const definition = toDefinition(draft, previous)
    const description = draft.description.trim() || null
    const saved = draft.id
      ? await call<IssueTemplate>(
          `/api/issue-templates/${encodeURIComponent(draft.id)}`,
          'PATCH',
          { name, description, definition }
        )
      : await call<IssueTemplate>('/api/issue-templates', 'POST', {
          name,
          description,
          teamId,
          definition,
        })
    if (!saved) return
    unsaved.markClean()
    setTemplates((current) =>
      draft.id
        ? current.map((item) => (item.id === saved.id ? saved : item))
        : [saved, ...current]
    )
    setDraft(null)
    setNotice(`Saved ${saved.name} as version ${saved.currentVersion}.`)
  }

  async function remove(template: IssueTemplate) {
    const result = await call<{ id: string }>(
      `/api/issue-templates/${encodeURIComponent(template.id)}`,
      'DELETE'
    )
    if (!result) return
    setTemplates((current) => current.filter((item) => item.id !== template.id))
    setDraft((current) => (current?.id === template.id ? null : current))
    setNotice(
      `Deleted ${template.name}. Issues already created keep their template record.`
    )
  }

  async function saveDefaults(next: {
    enabled: boolean
    memberTemplateId: string | null
    nonMemberTemplateId: string | null
  }) {
    const result = await call<TeamIssueTemplateDefaults>(
      `/api/teams/${encodeURIComponent(teamId)}/issue-template-defaults`,
      'PUT',
      next
    )
    if (result) {
      setDefaults(result)
      setNotice('Default templates saved.')
    }
  }

  const current = {
    enabled: defaults?.enabled ?? false,
    memberTemplateId: defaults?.memberTemplateId ?? null,
    nonMemberTemplateId: defaults?.nonMemberTemplateId ?? null,
  }
  const own = templates.filter((item) => item.teamId === teamId)
  const shared = templates.filter((item) => !item.teamId)
  const chooser = (
    label: string,
    field: 'memberTemplateId' | 'nonMemberTemplateId'
  ) => (
    <label className="text-fg text-caption flex min-w-48 flex-col gap-1.5 font-medium">
      {label}
      <NativeSelect
        value={current[field] ?? ''}
        disabled={pending || !canManage}
        onChange={(event) =>
          void saveDefaults({ ...current, [field]: event.target.value || null })
        }
      >
        <option value="">No template</option>
        {templates.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </NativeSelect>
    </label>
  )

  const row = (template: IssueTemplate, editable: boolean) => (
    <li
      key={template.id}
      className="flex flex-wrap items-center justify-between gap-3 py-2"
    >
      <div>
        <span className="text-fg text-small">{template.name}</span>
        <span className="text-fg-muted text-caption ml-2">
          {template.teamId ? 'Team template' : 'Organization template'}, version{' '}
          {template.currentVersion}
        </span>
        {template.description ? (
          <p className="text-fg-muted text-caption">{template.description}</p>
        ) : null}
      </div>
      {editable && canManage ? (
        <div className="flex gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={pending}
            aria-label={`Edit ${template.name}`}
            onClick={() => setDraft(toDraft(template))}
          >
            Edit
          </Button>
          <ActionButton
            type="button"
            variant="secondary"
            busy={pending}
            aria-label={`Delete ${template.name}`}
            onClick={() => void remove(template)}
          >
            Delete
          </ActionButton>
        </div>
      ) : null}
    </li>
  )

  return (
    <Card>
      <CardContent>
        <h2 className="text-fg text-small font-semibold">Issue templates</h2>
        <p className="text-fg-muted text-caption mt-1">
          Starting points for new Issues in this Team: default fields and a
          checklist of sub-issues. Editing a template creates a new version;
          Issues record the version they used.
        </p>
        <div aria-live="polite">
          {loadError ? (
            <div className="mt-3">
              <Callout
                tone="negative"
                role="alert"
                label="Templates could not be loaded"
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
                label="Templates not changed"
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

        {templates.length === 0 && !loadError ? (
          <p className="text-fg-muted text-caption mt-3">
            This Team has no Issue templates yet.
            {canManage ? '' : ' Only Team owners can add them.'}
          </p>
        ) : null}
        {own.length ? (
          <ul className="divide-line mt-3 divide-y" aria-label="Team templates">
            {own.map((item) => row(item, true))}
          </ul>
        ) : null}
        {shared.length ? (
          <ul
            className="divide-line mt-3 divide-y"
            aria-label="Organization templates"
          >
            {shared.map((item) => row(item, false))}
          </ul>
        ) : null}

        {canManage && !draft ? (
          <Button
            type="button"
            className="mt-3"
            disabled={pending}
            onClick={() => setDraft(emptyDraft)}
          >
            New template
          </Button>
        ) : null}

        {draft ? (
          <form
            {...unsaved.formProps}
            className="mt-4 flex flex-col gap-3"
            aria-label={draft.id ? 'Edit template' : 'New template'}
            onSubmit={(event) => {
              event.preventDefault()
              void save()
            }}
          >
            {unsaved.prompt}
            <label className="text-fg text-caption flex flex-col gap-1.5 font-medium">
              Name
              <Input
                value={draft.name}
                maxLength={120}
                required
                onChange={(event) =>
                  setDraft({ ...draft, name: event.target.value })
                }
              />
            </label>
            <label className="text-fg text-caption flex flex-col gap-1.5 font-medium">
              When to use it
              <Input
                value={draft.description}
                maxLength={2000}
                onChange={(event) =>
                  setDraft({ ...draft, description: event.target.value })
                }
              />
            </label>
            <label className="text-fg text-caption flex flex-col gap-1.5 font-medium">
              Title prefix
              <Input
                value={draft.titlePrefix}
                maxLength={300}
                onChange={(event) =>
                  setDraft({ ...draft, titlePrefix: event.target.value })
                }
              />
            </label>
            <label className="text-fg text-caption flex flex-col gap-1.5 font-medium">
              Description (Markdown)
              <textarea
                className="rounded-control border-line bg-raised text-fg min-h-24 border p-2"
                value={draft.body}
                maxLength={10000}
                onChange={(event) =>
                  setDraft({ ...draft, body: event.target.value })
                }
              />
            </label>
            <div className="flex flex-wrap gap-3">
              <label className="text-fg text-caption flex flex-col gap-1.5 font-medium">
                Priority
                <NativeSelect
                  value={draft.priority}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      priority: event.target.value as Priority | '',
                    })
                  }
                >
                  <option value="">Not set</option>
                  {PRIORITIES.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </NativeSelect>
              </label>
              <label className="text-fg text-caption flex flex-col gap-1.5 font-medium">
                Status
                <NativeSelect
                  value={draft.stateKey}
                  onChange={(event) =>
                    setDraft({ ...draft, stateKey: event.target.value })
                  }
                >
                  <option value="">Team default</option>
                  {states.map((state) => (
                    <option key={state.key} value={state.key}>
                      {state.name}
                    </option>
                  ))}
                </NativeSelect>
              </label>
            </div>
            <div className="flex flex-wrap gap-3">
              <label className="text-caption flex flex-col gap-1">
                Default type
                <NativeSelect
                  value={draft.typeKey}
                  onChange={(event) =>
                    setDraft({ ...draft, typeKey: event.target.value })
                  }
                >
                  <option value="">Not set</option>
                  {types.map((type) => (
                    <option key={type.key} value={type.key}>
                      {type.name}
                    </option>
                  ))}
                </NativeSelect>
              </label>
              <label className="text-caption flex flex-col gap-1">
                Default assignee
                <RecordSelect
                  kind="person"
                  value={draft.assigneeUserId}
                  onValueChange={(next) =>
                    setDraft({ ...draft, assigneeUserId: next })
                  }
                  options={people.map((item) => ({
                    value: item.userId,
                    name: item.label,
                  }))}
                  placeholder="Not set"
                  clearLabel="Not set"
                />
              </label>
              <label className="text-caption flex flex-col gap-1">
                Default labels
                <NativeSelect
                  multiple
                  value={draft.labelIds}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      labelIds: Array.from(
                        event.target.selectedOptions,
                        (item) => item.value
                      ),
                    })
                  }
                >
                  {labels.map((label) => (
                    <option key={label.id} value={label.id}>
                      {label.name}
                    </option>
                  ))}
                </NativeSelect>
              </label>
            </div>
            <fieldset className="flex flex-wrap gap-3">
              <legend className="text-caption font-medium">
                Required to create the Issue
              </legend>
              {(
                Object.keys(ISSUE_TEMPLATE_FIELD_LABELS) as IssueTemplateField[]
              ).map((field) => (
                <label
                  className="text-caption flex items-center gap-1"
                  key={field}
                >
                  <input
                    type="checkbox"
                    checked={draft.requiredFields.includes(field)}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        requiredFields: event.target.checked
                          ? [...draft.requiredFields, field]
                          : draft.requiredFields.filter(
                              (item) => item !== field
                            ),
                      })
                    }
                  />
                  {ISSUE_TEMPLATE_FIELD_LABELS[field]}
                </label>
              ))}
            </fieldset>
            <fieldset className="flex flex-col gap-2">
              <legend className="text-fg text-caption font-medium">
                Sub-issues ({draft.subIssues.length} of {MAX_SUB_ISSUES})
              </legend>
              {draft.subIssues.length === 0 ? (
                <p className="text-fg-muted text-caption">
                  No sub-issues. Add one to create it with every Issue.
                </p>
              ) : null}
              {draft.subIssues.map((title, index) => (
                <div key={index} className="flex items-center gap-2">
                  <Input
                    aria-label={`Sub-issue ${index + 1} title`}
                    value={title}
                    maxLength={300}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        subIssues: draft.subIssues.map((item, at) =>
                          at === index ? event.target.value : item
                        ),
                      })
                    }
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    aria-label={`Remove sub-issue ${index + 1}`}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        subIssues: draft.subIssues.filter(
                          (_, at) => at !== index
                        ),
                      })
                    }
                  >
                    Remove
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="secondary"
                disabled={draft.subIssues.length >= MAX_SUB_ISSUES}
                onClick={() =>
                  setDraft({ ...draft, subIssues: [...draft.subIssues, ''] })
                }
              >
                Add sub-issue
              </Button>
            </fieldset>
            <TemplatePreview draft={draft} stateNames={stateNames} />
            <div className="flex gap-2">
              <Button type="submit" loading={pending}>
                Save template
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={pending}
                onClick={() => unsaved.requestLeave(() => setDraft(null))}
              >
                Cancel
              </Button>
            </div>
          </form>
        ) : null}

        <section aria-label="Default templates" className="mt-6">
          <h3 className="text-fg text-small font-semibold">
            Default templates
          </h3>
          <p className="text-fg-muted text-caption mt-1">
            When on, a new Issue in this Team that names no template uses the
            default for its creator.
          </p>
          <label className="text-fg text-caption mt-2 flex items-center gap-2 font-medium">
            <input
              type="checkbox"
              checked={current.enabled}
              disabled={pending || !canManage}
              onChange={(event) =>
                void saveDefaults({ ...current, enabled: event.target.checked })
              }
            />
            Apply default templates
          </label>
          <div className="mt-2 flex flex-wrap gap-3">
            {chooser('For Team members', 'memberTemplateId')}
            {chooser('For non-members (triage)', 'nonMemberTemplateId')}
          </div>
        </section>
      </CardContent>
    </Card>
  )
}

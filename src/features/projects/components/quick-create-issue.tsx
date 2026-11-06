'use client'

import { Plus } from '@/components/ui/icons'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Issue, IssuePriority } from '@876/projects/contracts'

import {
  ProjectsDialog,
  ProjectsDialogContent,
  ProjectsDialogDescription,
  ProjectsDialogFooter,
  ProjectsDialogHeader,
  ProjectsDialogTitle,
} from '@/design-system/overlays/projects-dialog'
import { isEditableTarget } from '@/design-system/overlays/projects-command-menu'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { issuesClient } from '@/lib/client'
import {
  QUICK_CREATE_EVENT,
  openQuickCreateIssue,
  type QuickCreateContext,
} from '@/lib/quick-create'
import type { IssueSearchMatch } from '@/types/issues'

type QuickCreateOptions = {
  teamId?: string | null
  projects: Array<{ id: string; name: string }>
  states: Array<{ key: string; name: string; isDefault: boolean }>
  labels: Array<{ id: string; name: string; color: string | null }>
  members: Array<{ userId: string; label: string }>
}

type QuickDraft = {
  title: string
  several: boolean
  titles: string
  status: string
  priority: IssuePriority
  assigneeUserId: string
  projectId: string
  labelIds: string[]
  dueDate: string
  estimate: string
  parentIssueId: string
}

const DRAFT_PREFIX = '876:issues:quick-create'

export function QuickCreateIssueButton({
  context,
  label = 'Quick create',
}: {
  context?: QuickCreateContext
  label?: string
}) {
  return (
    <ProjectsButton
      type="button"
      variant="secondary"
      size="sm"
      onClick={() => openQuickCreateIssue(context)}
    >
      <Plus aria-hidden="true" />
      {label}
    </ProjectsButton>
  )
}

export function QuickCreateIssueHost({
  orgId,
  userId,
  enabled,
}: {
  orgId: string
  userId: string
  enabled: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [options, setOptions] = useState<QuickCreateOptions | null>(null)
  const [optionsError, setOptionsError] = useState<string | null>(null)
  const [draft, setDraft] = useState<QuickDraft>(emptyDraft())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [suggestions, setSuggestions] = useState<IssueSearchMatch[]>([])
  const draftKeyRef = useRef('')

  const openWith = useCallback(
    (next: QuickCreateContext) => {
      if (!enabled) return
      const key = draftKey(orgId, userId, next)
      draftKeyRef.current = key
      setDraft(loadDraft(key, next))
      setError(null)
      setSuggestions([])
      setOpen(true)
    },
    [enabled, orgId, userId]
  )

  useEffect(() => {
    function onEvent(event: Event) {
      const detail = (event as CustomEvent<QuickCreateContext>).detail
      openWith(detail ?? {})
    }
    function onKeyDown(event: KeyboardEvent) {
      if (open) return
      if (event.key.toLowerCase() !== 'c') return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (isEditableTarget(event.target)) return
      event.preventDefault()
      openWith({})
    }
    window.addEventListener(QUICK_CREATE_EVENT, onEvent)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener(QUICK_CREATE_EVENT, onEvent)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, openWith])

  useEffect(() => {
    if (!open) return
    let active = true
    const query = draft.projectId
      ? `?projectId=${encodeURIComponent(draft.projectId)}`
      : ''
    void fetch(`/api/issues/create-options${query}`)
      .then(async (response) => {
        const body = (await response.json()) as {
          data?: QuickCreateOptions
          error?: string | { message?: string }
        }
        if (!response.ok || !body.data)
          throw new Error(
            typeof body.error === 'string'
              ? body.error
              : (body.error?.message ?? 'Issue options could not be loaded.')
          )
        return body.data
      })
      .then((data) => {
        if (active) {
          setOptions(data)
          setDraft((current) => {
            if (
              current.status &&
              !data.states.some((s) => s.key === current.status)
            ) {
              return { ...current, status: '' }
            }
            return current
          })
        }
      })
      .catch((reason: unknown) => {
        if (active)
          setOptionsError(
            reason instanceof Error
              ? reason.message
              : 'Issue options could not be loaded.'
          )
      })
    return () => {
      active = false
    }
  }, [open, draft.projectId])

  useEffect(() => {
    if (!open || !draftKeyRef.current) return
    const key = draftKeyRef.current
    try {
      if (isEmptyDraft(draft)) window.localStorage.removeItem(key)
      else window.localStorage.setItem(key, JSON.stringify(draft))
    } catch {
      // Drafts are best-effort; the dialog still works without storage.
    }
  }, [draft, open])

  const duplicateQuery = draft.title.trim()
  useEffect(() => {
    if (!open || duplicateQuery.length < 3) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void issuesClient
        .search({ q: duplicateQuery }, controller.signal)
        .then((result) => {
          if (result.data)
            setSuggestions(result.data.results.slice(0, 5))
        })
        .catch(() => {
          // Suggestions are advisory; a failed search never blocks create.
        })
    }, 250)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [duplicateQuery, open])

  function update<K extends keyof QuickDraft>(key: K, value: QuickDraft[K]) {
    if (key === 'title') setSuggestions([])
    setDraft((current) => ({ ...current, [key]: value }))
  }

  function discard() {
    try {
      window.localStorage.removeItem(draftKeyRef.current)
    } catch {
      // Nothing stored to discard.
    }
    setDraft(emptyDraft())
    setSuggestions([])
    setError(null)
  }

  async function submit() {
    if (saving) return
    const titles = (
      draft.several ? draft.titles.split(/\r?\n/) : [draft.title]
    )
      .map((title) => title.trim())
      .filter(Boolean)
    if (titles.length === 0) return

    setSaving(true)
    setError(null)
    const shared = {
      status: draft.status || undefined,
      priority: draft.priority,
      assigneeUserId: draft.assigneeUserId || null,
      projectId: draft.projectId || null,
      labelIds: draft.labelIds,
      dueDate: draft.dueDate
        ? Math.floor(Date.parse(`${draft.dueDate}T00:00:00Z`) / 1000)
        : null,
      estimate: draft.estimate === '' ? null : Number(draft.estimate),
      parentIssueId: draft.parentIssueId.trim() || null,
    }
    let failed = 0
    for (const title of titles) {
      const result = await issuesClient.create({ ...shared, title })
      if (result.error) failed += 1
    }
    setSaving(false)
    if (failed > 0) {
      setError(
        failed === titles.length
          ? 'The issue could not be created.'
          : `${failed} of ${titles.length} issues could not be created.`
      )
      return
    }
    try {
      window.localStorage.removeItem(draftKeyRef.current)
    } catch {
      // Nothing stored to clear.
    }
    setOpen(false)
    setDraft(emptyDraft())
    router.refresh()
  }

  const canSubmit =
    !saving &&
    draft.title.trim() !== '' &&
    (!draft.several || draft.titles.trim() !== '')

  return (
    <ProjectsDialog open={open} onOpenChange={setOpen}>
      <ProjectsDialogContent
        aria-label="New issue"
        className="sm:max-w-[520px]"
      >
        <ProjectsDialogHeader>
          <ProjectsDialogTitle>New issue</ProjectsDialogTitle>
          <ProjectsDialogDescription>
            Title first. Enter creates; open details only when needed.
          </ProjectsDialogDescription>
        </ProjectsDialogHeader>

        {error ? (
          <ProjectsNotice title="The issue could not be created" description={error} />
        ) : null}
        {optionsError ? (
          <ProjectsNotice
            title="Some issue options could not be loaded"
            description={optionsError}
          />
        ) : null}

        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <label className="grid gap-1">
            <span className="text-fg-muted text-caption font-medium">Title</span>
            <ProjectsInput
              aria-label="Issue title"
              autoFocus
              maxLength={300}
              value={draft.title}
              disabled={draft.several}
              onChange={(event) => update('title', event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || draft.several) return
                event.preventDefault()
                if (canSubmit) void submit()
              }}
              placeholder="What needs to be done?"
            />
          </label>

          {duplicateQuery.length >= 3 && suggestions.length > 0 ? (
            <div className="border-line rounded-[10px] border p-2.5">
              <p className="text-fg-muted text-caption mb-1 font-medium">
                Possible duplicates
              </p>
              <ul className="grid gap-1">
                {suggestions.map((suggestion) => (
                  <li key={suggestion.id} className="text-caption truncate">
                    <a
                      href={`/issues/${suggestion.identifier}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-info hover:underline"
                    >
                      {suggestion.identifier} · {suggestion.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="accent-primary size-4"
              checked={draft.several}
              onChange={(event) => update('several', event.target.checked)}
            />
            Create several
          </label>

          {draft.several ? (
            <label className="grid gap-1">
              <span className="text-fg-muted text-caption font-medium">
                Titles, one per line
              </span>
              <textarea
                aria-label="Issue titles"
                rows={4}
                value={draft.titles}
                onChange={(event) => update('titles', event.target.value)}
                className="border-line bg-surface text-fg rounded-[9px] border px-3 py-2 text-sm"
              />
            </label>
          ) : null}

          <details className="border-line rounded-[10px] border p-2.5">
            <summary className="text-fg-muted text-caption cursor-pointer font-medium">
              Add details
            </summary>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <Field label="Status">
                <ProjectsNativeSelect
                  aria-label="Status"
                  value={draft.status}
                  onChange={(event) => update('status', event.target.value)}
                  className="w-full"
                >
                  <option value="">Default</option>
                  {(options?.states ?? [])
                    .filter((state) => state.key)
                    .map((state) => (
                      <option key={state.key} value={state.key}>
                        {state.name}
                      </option>
                    ))}
                </ProjectsNativeSelect>
              </Field>
              <Field label="Priority">
                <ProjectsNativeSelect
                  aria-label="Priority"
                  value={draft.priority}
                  onChange={(event) =>
                    update('priority', event.target.value as IssuePriority)
                  }
                  className="w-full"
                >
                  <option value="none">No priority</option>
                  <option value="urgent">Urgent</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </ProjectsNativeSelect>
              </Field>
              <Field label="Assignee">
                <ProjectsNativeSelect
                  aria-label="Assignee"
                  value={draft.assigneeUserId}
                  onChange={(event) =>
                    update('assigneeUserId', event.target.value)
                  }
                  className="w-full"
                >
                  <option value="">Unassigned</option>
                  {(options?.members ?? []).map((member) => (
                    <option key={member.userId} value={member.userId}>
                      {member.label}
                    </option>
                  ))}
                </ProjectsNativeSelect>
              </Field>
              <Field label="Project">
                <ProjectsNativeSelect
                  aria-label="Project"
                  value={draft.projectId}
                  onChange={(event) => update('projectId', event.target.value)}
                  className="w-full"
                >
                  <option value="">No project</option>
                  {(options?.projects ?? []).map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </ProjectsNativeSelect>
              </Field>
              <Field label="Due date">
                <ProjectsInput
                  type="date"
                  aria-label="Due date"
                  value={draft.dueDate}
                  onChange={(event) => update('dueDate', event.target.value)}
                />
              </Field>
              <Field label="Estimate">
                <ProjectsInput
                  type="number"
                  min={0}
                  max={100}
                  aria-label="Estimate"
                  value={draft.estimate}
                  onChange={(event) => update('estimate', event.target.value)}
                />
              </Field>
              <Field label="Parent">
                <ProjectsInput
                  aria-label="Parent issue"
                  value={draft.parentIssueId}
                  onChange={(event) =>
                    update('parentIssueId', event.target.value)
                  }
                  placeholder="Issue identifier"
                />
              </Field>
              <Field label="Labels">
                <select
                  multiple
                  aria-label="Labels"
                  value={draft.labelIds}
                  onChange={(event) =>
                    update(
                      'labelIds',
                      Array.from(
                        event.target.selectedOptions,
                        (option) => option.value
                      )
                    )
                  }
                  className="border-line bg-surface text-fg min-h-8 w-full rounded-[8px] border px-1.5 py-1 text-xs"
                >
                  {(options?.labels ?? []).map((label) => (
                    <option key={label.id} value={label.id}>
                      {label.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </details>

          <ProjectsDialogFooter>
            <ProjectsButton
              type="button"
              variant="ghost"
              size="sm"
              onClick={discard}
            >
              Discard draft
            </ProjectsButton>
            <ProjectsButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setOpen(false)}
            >
              Cancel
            </ProjectsButton>
            <ProjectsButton type="submit" size="sm" disabled={!canSubmit}>
              {saving
                ? 'Creating…'
                : draft.several
                  ? 'Create issues'
                  : 'Create issue'}
            </ProjectsButton>
          </ProjectsDialogFooter>
        </form>
      </ProjectsDialogContent>
    </ProjectsDialog>
  )
}

function Field({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <label className="grid gap-1">
      <span className="text-fg-muted text-caption font-medium">{label}</span>
      {children}
    </label>
  )
}

function emptyDraft(): QuickDraft {
  return {
    title: '',
    several: false,
    titles: '',
    status: '',
    priority: 'none',
    assigneeUserId: '',
    projectId: '',
    labelIds: [],
    dueDate: '',
    estimate: '',
    parentIssueId: '',
  }
}

function isEmptyDraft(draft: QuickDraft): boolean {
  return (
    draft.title.trim() === '' &&
    draft.titles.trim() === '' &&
    !draft.several &&
    draft.status === '' &&
    draft.priority === 'none' &&
    draft.assigneeUserId === '' &&
    draft.projectId === '' &&
    draft.labelIds.length === 0 &&
    draft.dueDate === '' &&
    draft.estimate === '' &&
    draft.parentIssueId === ''
  )
}

function draftKey(
  orgId: string,
  userId: string,
  context: QuickCreateContext
): string {
  const contextKey = [
    context.projectId ?? '',
    context.status ?? '',
    context.assigneeUserId ?? '',
    context.parentIssueId ?? '',
  ].join('|')
  return `${DRAFT_PREFIX}:${orgId}:${userId}:${contextKey}`
}

function loadDraft(key: string, context: QuickCreateContext): QuickDraft {
  const fallback: QuickDraft = {
    ...emptyDraft(),
    projectId: context.projectId ?? '',
    status: context.status ?? '',
    assigneeUserId: context.assigneeUserId ?? '',
    parentIssueId: context.parentIssueId ?? '',
  }
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<QuickDraft>
    return {
      ...fallback,
      ...parsed,
      labelIds: Array.isArray(parsed.labelIds) ? parsed.labelIds : [],
      priority: isPriority(parsed.priority) ? parsed.priority : 'none',
      several: parsed.several === true,
    }
  } catch {
    return fallback
  }
}

function isPriority(value: unknown): value is Issue['priority'] {
  return (
    value === 'none' ||
    value === 'low' ||
    value === 'medium' ||
    value === 'high' ||
    value === 'urgent'
  )
}

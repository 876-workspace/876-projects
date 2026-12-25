'use client'
import { useState } from 'react'
import { ZodError } from 'zod'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { MoreHorizontalIcon } from '@/components/ui/icons'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'
import { Badge } from '@/design-system/primitives/badge'
import {
  formalIssueDocumentSchema,
  type FormalIssueDocument,
  type GitHubIssueType,
} from '@876/projects/formal-issue'
import type {
  ExternalWorkItemLink,
  GitHubPreview,
  GitHubProjectConfig,
} from '@876/projects/external-work-items'
import { client } from '@/lib/client'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'
import { Label } from '@/design-system/forms/label'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Input } from '@/design-system/forms/input'
import { Textarea } from '@/design-system/forms/textarea'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'

const fieldLabels: Record<string, string> = {
  summary: 'Summary',
  problem: 'Problem',
  desiredBehavior: 'Desired behavior',
  requirements: 'Requirements',
  scope: 'Scope',
  outOfScope: 'Out of scope',
  acceptanceCriteria: 'Acceptance criteria',
  additionalContext: 'Additional context',
  affectedArea: 'Affected area',
  currentBehavior: 'Current behavior',
  expectedBehavior: 'Expected behavior',
  reproductionSteps: 'Steps to reproduce',
  impact: 'Impact',
  objective: 'Objective',
  context: 'Context',
  completionCriteria: 'Completion criteria',
  references: 'References',
}
const fields: Record<GitHubIssueType, string[]> = {
  Feature: [
    'summary',
    'problem',
    'desiredBehavior',
    'requirements',
    'scope',
    'outOfScope',
    'acceptanceCriteria',
    'additionalContext',
  ],
  Bug: [
    'summary',
    'affectedArea',
    'currentBehavior',
    'expectedBehavior',
    'reproductionSteps',
    'impact',
    'acceptanceCriteria',
    'additionalContext',
  ],
  Task: ['objective', 'context', 'scope', 'completionCriteria', 'references'],
}
const listKeys = new Set([
  'requirements',
  'scope',
  'outOfScope',
  'acceptanceCriteria',
  'reproductionSteps',
  'completionCriteria',
  'references',
])
function formalDocument(
  type: GitHubIssueType,
  title: string,
  values: Record<string, string>
): FormalIssueDocument {
  const content = Object.fromEntries(
    fields[type].flatMap((key) => {
      const value = values[key]?.trim()
      if (!value) return []
      return [
        [
          key,
          listKeys.has(key)
            ? value
                .split('\n')
                .map((item) =>
                  item
                    .replace(/^\s*(?:-\s*(?:\[[ x]\]\s*)?|\d+\.\s*)/, '')
                    .trim()
                )
                .filter(Boolean)
            : value,
        ],
      ]
    })
  )
  return formalIssueDocumentSchema.parse({
    ...content,
    type: type.toLowerCase(),
    title,
  })
}
function resolveGitHubType(
  value: string | null | undefined
): GitHubIssueType | '' {
  return value === 'Bug' || value === 'Feature' || value === 'Task' ? value : ''
}

export function ExternalTrackingPanel({
  issueRef,
  title,
  projectId,
  links,
  config,
  repositories,
  canEdit,
  internalTypeKey,
}: {
  issueRef: string
  title: string
  projectId: string
  links: ExternalWorkItemLink[]
  config: GitHubProjectConfig
  repositories: { id: string; name: string }[]
  canEdit: boolean
  internalTypeKey?: string
}) {
  const router = useRouter()
  const [mode, setMode] = useState<'publish' | 'link' | 'update' | null>(null)
  const [repositoryId, setRepositoryId] = useState(
    config.primaryRepositoryId ??
      (repositories.length === 1 ? repositories[0].id : '')
  )
  const [type, setType] = useState<GitHubIssueType | ''>(
    config.typeMappings[internalTypeKey ?? ''] ?? ''
  )
  const [formalTitle, setFormalTitle] = useState(title)
  const [values, setValues] = useState<Record<string, string>>({})
  const [preview, setPreview] = useState<GitHubPreview | null>(null)
  const [number, setNumber] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [allowDuplicates, setAllowDuplicates] = useState(false)
  const [editing, setEditing] = useState<{
    id: string
    hash: string
    remoteBody: string
    changed: boolean
  } | null>(null)
  const [overwrite, setOverwrite] = useState(false)
  const unsaved = useUnsavedChanges()
  const close = () =>
    unsaved.requestLeave(() => {
      unsaved.markClean()
      setMode(null)
    })
  const disabled = config.publicationPolicy === 'disabled'
  const changed = () => {
    setPreview(null)
    setAllowDuplicates(false)
  }
  async function run(operation: () => Promise<void>) {
    setError('')
    setBusy(true)
    try {
      await operation()
    } catch (error) {
      setError(
        error instanceof ZodError
          ? 'Provide the required formal sections and a valid title, without sensitive information.'
          : 'The GitHub operation could not be completed. Please retry.'
      )
    } finally {
      setBusy(false)
    }
  }
  async function refresh(link: ExternalWorkItemLink) {
    await run(async () => {
      const result = await client.externalWorkItems.refresh(issueRef, link.id)
      if (result.error) setError(result.error.message)
      else {
        setNotice('GitHub snapshot refreshed.')
        router.refresh()
      }
    })
  }
  async function edit(link: ExternalWorkItemLink) {
    await run(async () => {
      const result = await client.externalWorkItems.get(issueRef, link.id)
      if (result.error) {
        setError(result.error.message)
        return
      }
      const doc = link.formalDocument
      setFormalTitle(doc?.title ?? result.data.externalIssue.title)
      setType(
        resolveGitHubType(result.data.externalIssue.type) ||
          (doc?.type === 'bug'
            ? 'Bug'
            : doc?.type === 'task'
              ? 'Task'
              : doc?.type === 'feature'
                ? 'Feature'
                : (config.typeMappings[internalTypeKey ?? ''] ?? ''))
      )
      setValues(
        doc
          ? Object.fromEntries(
              Object.entries(doc)
                .filter(([key]) => key in fieldLabels)
                .map(([key, value]) => [
                  key,
                  Array.isArray(value) ? value.join('\n') : String(value),
                ])
            )
          : {}
      )
      setEditing({
        id: link.id,
        hash: result.data.remoteBodyHash,
        remoteBody: result.data.externalIssue.body,
        changed: result.data.syncStatus !== 'current',
      })
      setOverwrite(false)
      setMode('update')
    })
  }
  async function save() {
    await run(async () => {
      if (mode === 'link') {
        const result = await client.externalWorkItems.link(issueRef, {
          repositoryId,
          githubIssueNumber: Number(number),
        })
        if (result.error) {
          setError(result.error.message)
          return
        }
      } else if (mode === 'update' && editing) {
        if (!type) {
          setError('Select the GitHub issue type before updating.')
          return
        }
        const result = await client.externalWorkItems.update(
          issueRef,
          editing.id,
          {
            document: formalDocument(type, formalTitle, values),
            expectedRemoteBodyHash: editing.hash,
            overwriteRemoteChanges: overwrite,
          }
        )
        if (result.error) {
          setError(result.error.message)
          return
        }
        setNotice(
          result.data.warnings.join(' ') || 'GitHub formal content updated.'
        )
      } else if (preview) {
        if (!type) {
          setError('Select the GitHub issue type before publishing.')
          return
        }
        const result = await client.externalWorkItems.publish(issueRef, {
          repositoryId: preview.repository.id,
          githubType: preview.githubType,
          document: preview.document,
          allowPossibleDuplicates: allowDuplicates,
        })
        if (result.error) {
          setError(result.error.message)
          return
        }
        setNotice(result.data.warnings.join(' ') || 'GitHub issue published.')
      } else return
      unsaved.markClean()
      setMode(null)
      router.refresh()
    })
  }
  return (
    <div className="min-w-0 space-y-2">
      {error ? (
        <p role="alert" className="text-bad text-xs">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="text-fg-muted text-xs">
          {notice}
        </p>
      ) : null}
      {!links.length ? (
        <div className="flex min-w-0 items-center justify-between gap-2">
          <span className="text-fg-muted text-small">Not linked</span>
          {canEdit ? (
            <DropdownMenu>
              <DropdownMenuTrigger className="focus-visible:outline-info text-fg-muted hover:text-fg hover:bg-fg/[0.06] inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs focus-visible:outline-2 focus-visible:outline-offset-2">
                Connect <span aria-hidden="true">⌄</span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  disabled={disabled || repositories.length === 0}
                  onClick={() => {
                    setError('')
                    changed()
                    setMode('publish')
                  }}
                >
                  Publish to GitHub
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    setError('')
                    setMode('link')
                  }}
                >
                  Link existing issue
                </DropdownMenuItem>
                <DropdownMenuItem
                  render={
                    <Link
                      href={`/settings/github?project=${encodeURIComponent(projectId)}`}
                    />
                  }
                >
                  Configure GitHub
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      ) : (
        <div className="space-y-1.5">
          {links.map((link) => (
            <div key={link.id} className="flex min-w-0 items-center gap-1.5">
              {/^https?:\/\//i.test(link.url) ? (
                <a
                  className="focus-visible:outline-info min-w-0 flex-1 truncate rounded-sm font-mono text-xs hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {link.repository} #{link.externalNumber}
                </a>
              ) : (
                <span className="min-w-0 flex-1 truncate font-mono text-xs">
                  {link.repository} #{link.externalNumber}
                </span>
              )}
              <Badge
                variant="dot"
                tone={link.externalState === 'closed' ? 'positive' : 'neutral'}
                className="text-caption shrink-0 capitalize"
              >
                {link.externalState ?? 'Unknown'}
              </Badge>
              {canEdit &&
              link.provider === 'github' &&
              link.repositoryId !== null &&
              link.externalNumber !== null ? (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    aria-label={`Manage GitHub issue ${link.externalNumber}`}
                    className="focus-visible:outline-info text-fg-muted hover:text-fg hover:bg-fg/[0.06] inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    <MoreHorizontalIcon aria-hidden="true" className="size-4" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      disabled={busy}
                      onClick={() => void refresh(link)}
                    >
                      Refresh
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={busy || disabled}
                      onClick={() => void edit(link)}
                    >
                      Update from Projects
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          const result = await client.externalWorkItems.unlink(
                            issueRef,
                            link.id
                          )
                          if (result.error) setError(result.error.message)
                          else {
                            setNotice('GitHub issue unlinked.')
                            router.refresh()
                          }
                        })
                      }
                    >
                      Unlink
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </div>
          ))}
        </div>
      )}
      <Dialog
        open={mode !== null}
        onOpenChange={(open) => {
          if (!open) close()
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {mode === 'link'
                ? 'Link existing GitHub issue'
                : mode === 'update'
                  ? 'Update GitHub issue'
                  : 'Publish to GitHub'}
            </DialogTitle>
            <DialogDescription>
              Review repository-facing content. Your internal description and
              Delivery records remain in Projects.
            </DialogDescription>
          </DialogHeader>
          {unsaved.prompt}
          {/* Any edit in here is an unsaved change; `contents` keeps the layout. */}
          <div
            className="contents"
            onInput={unsaved.formProps.onInput}
            onChange={unsaved.formProps.onChange}
          >
            {error && (
              <p role="alert" className="text-bad text-small">
                {error}
              </p>
            )}
            {mode !== 'update' && (
              <label className="grid gap-1.5">
                <Label>Repository</Label>
                <NativeSelect
                  value={repositoryId}
                  onChange={(event) => {
                    setRepositoryId(event.target.value)
                    changed()
                  }}
                  className="w-full"
                >
                  <option value="">Select repository</option>
                  {repositories.map((repository) => (
                    <option key={repository.id} value={repository.id}>
                      {repository.name}
                    </option>
                  ))}
                </NativeSelect>
              </label>
            )}
            {mode === 'link' ? (
              <label className="grid gap-1.5">
                <Label>GitHub issue number</Label>
                <Input
                  type="number"
                  min={1}
                  value={number}
                  onChange={(event) => setNumber(event.target.value)}
                />
              </label>
            ) : (
              <>
                <label className="grid gap-1.5">
                  <Label>GitHub issue type</Label>
                  <NativeSelect
                    value={type}
                    onChange={(event) => {
                      setType(resolveGitHubType(event.target.value))
                      changed()
                    }}
                    className="w-full"
                  >
                    <option value="">Select a type</option>
                    {['Bug', 'Feature', 'Task'].map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </NativeSelect>
                </label>
                <label className="grid gap-1.5">
                  <Label>Title</Label>
                  <Input
                    value={formalTitle}
                    onChange={(event) => {
                      setFormalTitle(event.target.value)
                      changed()
                    }}
                  />
                </label>
                {type ? (
                  fields[type].map((key) => (
                    <label className="grid gap-1.5" key={key}>
                      <Label>{fieldLabels[key]}</Label>
                      {listKeys.has(key) && (
                        <span className="text-fg-muted text-caption">
                          One result or item per line
                        </span>
                      )}
                      <Textarea
                        value={values[key] ?? ''}
                        onChange={(event) => {
                          setValues({ ...values, [key]: event.target.value })
                          changed()
                        }}
                      />
                    </label>
                  ))
                ) : (
                  <p className="text-fg-muted text-small">
                    Choose a mapped or explicit GitHub type to edit the formal
                    sections.
                  </p>
                )}
              </>
            )}
            {mode === 'publish' && (
              <ActionButton
                variant="secondary"
                busy={busy}
                disabled={!repositoryId || !type}
                onClick={() =>
                  void run(async () => {
                    if (!type) {
                      setError(
                        'Select the GitHub issue type before previewing.'
                      )
                      return
                    }
                    const result = await client.externalWorkItems.preview(
                      issueRef,
                      {
                        repositoryId,
                        githubType: type,
                        document: formalDocument(type, formalTitle, values),
                      }
                    )
                    if (result.error) setError(result.error.message)
                    else {
                      setPreview(result.data)
                      setAllowDuplicates(false)
                    }
                  })
                }
              >
                Review publication preview
              </ActionButton>
            )}
            {preview && mode === 'publish' && (
              <div className="space-y-3">
                <p className="text-fg text-small font-medium">
                  {preview.repository.name} · {preview.githubType}
                </p>
                <pre className="bg-filled text-fg text-caption rounded-[9px] p-3 whitespace-pre-wrap">
                  {preview.body}
                </pre>
                <p className="text-fg-muted text-caption">
                  {preview.publicationRecommendation?.recommendation ??
                    'needs-review'}
                  :{' '}
                  {preview.publicationRecommendation?.reasons.join(' ') ??
                    'Confirm independently meaningful repository work.'}
                </p>
                <p className="text-fg-muted text-caption">
                  Labels: {preview.labels.join(', ') || 'None'}
                </p>
                <p className="text-fg-muted text-caption">
                  Mapped fields:{' '}
                  {preview.fields.length
                    ? preview.fields
                        .map((field) => `${field.id}: ${field.value}`)
                        .join(', ')
                    : 'None'}
                </p>
                {preview.warnings.map((warning) => (
                  <p
                    key={warning}
                    role="status"
                    className="text-fg-muted text-caption"
                  >
                    {warning}
                  </p>
                ))}
                {!!preview.potentialDuplicates.length && (
                  <div>
                    <h3 className="text-fg text-small font-medium">
                      Possible duplicates (open and closed)
                    </h3>
                    {preview.potentialDuplicates.map((candidate) => (
                      <div key={candidate.externalId}>
                        <a
                          href={candidate.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-fg underline underline-offset-2"
                        >
                          #{candidate.number} {candidate.title} (
                          {candidate.state})
                        </a>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setNumber(String(candidate.number))
                            setMode('link')
                          }}
                        >
                          Link this issue
                        </Button>
                      </div>
                    ))}
                    <label className="text-fg-muted text-caption flex gap-2">
                      <input
                        type="checkbox"
                        checked={allowDuplicates}
                        onChange={(event) =>
                          setAllowDuplicates(event.target.checked)
                        }
                      />
                      I reviewed these candidates and want to create a separate
                      issue.
                    </label>
                  </div>
                )}
              </div>
            )}
            {mode === 'update' && editing && (
              <div>
                <h3 className="text-fg text-small mb-2 font-medium">
                  Current GitHub body
                </h3>
                <pre className="bg-filled text-fg text-caption rounded-[9px] p-3 whitespace-pre-wrap">
                  {editing.remoteBody}
                </pre>
                {editing.changed && (
                  <label className="text-fg-muted text-caption flex gap-2">
                    <input
                      type="checkbox"
                      checked={overwrite}
                      onChange={(event) => setOverwrite(event.target.checked)}
                    />
                    GitHub has independent content. I reviewed it and explicitly
                    approve replacement with these formal sections.
                  </label>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="secondary" disabled={busy} onClick={close}>
              Cancel
            </Button>
            <Button
              loading={busy}
              disabled={
                (mode === 'publish' &&
                  (!type ||
                    !preview ||
                    (!!preview.potentialDuplicates.length &&
                      !allowDuplicates))) ||
                (mode === 'link' &&
                  (!repositoryId ||
                    !Number.isInteger(Number(number)) ||
                    Number(number) < 1)) ||
                (mode === 'update' &&
                  (!type || (!!editing?.changed && !overwrite)))
              }
              onClick={() => void save()}
            >
              {mode === 'link'
                ? 'Link issue'
                : mode === 'update'
                  ? 'Update GitHub issue'
                  : 'Publish'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

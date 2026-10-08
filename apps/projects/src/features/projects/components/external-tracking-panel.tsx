'use client'
import { useState } from 'react'
import { ZodError } from 'zod'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button } from '@876/ui/button'
import { Badge } from '@876/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@876/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@876/ui/dropdown-menu'
import { MoreHorizontalIcon } from '@876/ui/icons'
import { Input } from '@876/ui/input'
import { NativeSelect } from '@876/ui/native-select'
import { Textarea } from '@876/ui/textarea'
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
      setMode(null)
      router.refresh()
    })
  }
  return (
    <div className="min-w-0 space-y-2">
      {error ? (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="text-muted-foreground text-xs">
          {notice}
        </p>
      ) : null}
      {!links.length ? (
        <div className="flex min-w-0 items-center justify-between gap-2">
          <span className="text-muted-foreground text-sm">Not linked</span>
          {canEdit ? (
            <DropdownMenu>
              <DropdownMenuTrigger className="text-info hover:bg-muted inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs">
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
              <a
                className="text-info min-w-0 flex-1 truncate font-mono text-xs hover:underline"
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {link.repository} #{link.externalNumber}
              </a>
              <Badge
                variant={
                  link.externalState === 'closed' ? 'secondary' : 'outline'
                }
                className="shrink-0 px-1.5 py-0 text-[0.6875rem] capitalize"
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
                    className="text-muted-foreground hover:bg-muted inline-flex size-7 shrink-0 items-center justify-center rounded-md"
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
          if (!open) setMode(null)
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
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
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          {mode !== 'update' && (
            <label className="grid gap-1">
              Repository
              <NativeSelect
                value={repositoryId}
                onChange={(event) => {
                  setRepositoryId(event.target.value)
                  changed()
                }}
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
            <label className="grid gap-1">
              GitHub issue number
              <Input
                type="number"
                min={1}
                value={number}
                onChange={(event) => setNumber(event.target.value)}
              />
            </label>
          ) : (
            <>
              <label className="grid gap-1">
                GitHub issue type
                <NativeSelect
                  value={type}
                  onChange={(event) => {
                    setType(resolveGitHubType(event.target.value))
                    changed()
                  }}
                >
                  <option value="">Select a type</option>
                  {['Bug', 'Feature', 'Task'].map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </NativeSelect>
              </label>
              <label className="grid gap-1">
                Title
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
                  <label className="grid gap-1" key={key}>
                    {fieldLabels[key]}
                    {listKeys.has(key) && (
                      <span className="text-muted-foreground text-xs">
                        One outcome or item per line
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
                <p className="text-muted-foreground text-sm">
                  Choose a mapped or explicit GitHub type to edit the formal
                  sections.
                </p>
              )}
            </>
          )}
          {mode === 'publish' && (
            <Button
              variant="outline"
              disabled={busy || !repositoryId || !type}
              onClick={() =>
                void run(async () => {
                  if (!type) {
                    setError('Select the GitHub issue type before previewing.')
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
            </Button>
          )}
          {preview && mode === 'publish' && (
            <div className="space-y-3">
              <p>
                {preview.repository.name} · {preview.githubType}
              </p>
              <pre className="bg-muted rounded p-3 text-sm whitespace-pre-wrap">
                {preview.body}
              </pre>
              <p>
                {preview.publicationRecommendation?.recommendation ??
                  'needs-review'}
                :{' '}
                {preview.publicationRecommendation?.reasons.join(' ') ??
                  'Confirm independently meaningful repository work.'}
              </p>
              <p>Labels: {preview.labels.join(', ') || 'None'}</p>
              <p>
                Mapped fields:{' '}
                {preview.fields.length
                  ? preview.fields
                      .map((field) => `${field.id}: ${field.value}`)
                      .join(', ')
                  : 'None'}
              </p>
              {preview.warnings.map((warning) => (
                <p key={warning} role="status">
                  {warning}
                </p>
              ))}
              {!!preview.potentialDuplicates.length && (
                <div>
                  <h3 className="font-medium">
                    Possible duplicates (open and closed)
                  </h3>
                  {preview.potentialDuplicates.map((candidate) => (
                    <div key={candidate.externalId}>
                      <a
                        href={candidate.url}
                        target="_blank"
                        rel="noreferrer"
                        className="underline"
                      >
                        #{candidate.number} {candidate.title} ({candidate.state}
                        )
                      </a>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setNumber(String(candidate.number))
                          setMode('link')
                        }}
                      >
                        Link this issue
                      </Button>
                    </div>
                  ))}
                  <label className="flex gap-2">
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
              <h3>Current GitHub body</h3>
              <pre className="bg-muted rounded p-3 text-sm whitespace-pre-wrap">
                {editing.remoteBody}
              </pre>
              {editing.changed && (
                <label className="flex gap-2">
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
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setMode(null)}
            >
              Cancel
            </Button>
            <Button
              disabled={
                busy ||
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
              {busy
                ? 'Working…'
                : mode === 'link'
                  ? 'Link issue'
                  : mode === 'update'
                    ? 'Update GitHub issue'
                    : 'Publish'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

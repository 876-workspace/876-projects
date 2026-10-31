'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { StatusUpdate, StatusUpdateComment } from '@876/projects/contracts'

import { StatusChip } from '@/design-system/data/status-dot'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsTextarea } from '@/design-system/primitives/projects-textarea'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { formatDateTime } from '@/features/projects/format-date'
import { request } from '@/lib/client/request'

import {
  HEALTH_LABEL,
  initiativeHealthTone,
  progressText,
} from './initiative-display'

type Health = 'on-track' | 'at-risk' | 'off-track'
const HEALTHS: Health[] = ['on-track', 'at-risk', 'off-track']

/** Who wrote an Update and who published it, in words. */
export function provenanceText(
  update: Pick<
    StatusUpdate,
    | 'source'
    | 'authorUserId'
    | 'authorExecutionId'
    | 'publishedByUserId'
    | 'publishedAt'
  >,
  people: Readonly<Record<string, string>>
): string {
  const name = (id: string | null) =>
    id ? (people[id] ?? 'Former member') : null
  const author = name(update.authorUserId)
  const publisher = name(update.publishedByUserId)
  if (update.source === 'agent-draft') {
    const drafted = update.authorExecutionId
      ? `Drafted by an agent (execution ${update.authorExecutionId})`
      : 'Drafted by an agent'
    return update.publishedAt
      ? `${drafted}, published by ${publisher ?? 'a person'}`
      : `${drafted}. Not published.`
  }
  if (update.source === 'automation') return 'Posted by automation'
  return `Posted by ${author ?? publisher ?? 'a person'}`
}

function snapshotPercentage(update: StatusUpdate): string | null {
  const progress = update.progress as { percentage?: number | null } | null
  if (!progress || !('percentage' in progress)) return null
  return progressText({ percentage: progress.percentage ?? null })
}

function Comments({
  initiativeId,
  updateId,
  canEdit,
  people,
}: {
  initiativeId: string
  updateId: string
  canEdit: boolean
  people: Readonly<Record<string, string>>
}) {
  const [comments, setComments] = useState<StatusUpdateComment[] | null>(null)
  const [body, setBody] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const url = `/api/initiatives/${encodeURIComponent(initiativeId)}/updates/${encodeURIComponent(updateId)}/comments`

  async function load() {
    const result = await request<{ data: StatusUpdateComment[] }>(url, {
      method: 'GET',
    })
    if (result.error) return setError(result.error.message)
    setComments(result.data?.data ?? [])
  }

  if (comments === null)
    return (
      <div className="flex flex-col gap-1">
        <ProjectsButton
          type="button"
          variant="secondary"
          className="min-h-11 self-start"
          onClick={() => void load()}
        >
          Show comments
        </ProjectsButton>
        {error ? (
          <ProjectsNotice title="Comments not loaded" description={error} />
        ) : null}
      </div>
    )

  return (
    <div className="flex flex-col gap-2" aria-label="Comments">
      {comments.length === 0 ? (
        <p className="text-fg-muted text-caption">No comments yet.</p>
      ) : null}
      <ul className="flex flex-col gap-2">
        {comments.map((comment) => (
          <li key={comment.id} className="text-small">
            <span className="text-fg font-medium">
              {comment.authorUserId
                ? (people[comment.authorUserId] ?? 'Former member')
                : 'Agent'}
            </span>{' '}
            <span className="text-fg-muted text-caption">
              {formatDateTime(comment.createdAt)}
            </span>
            <p className="[overflow-wrap:anywhere] whitespace-pre-wrap">
              {comment.body}
            </p>
          </li>
        ))}
      </ul>
      {error ? (
        <ProjectsNotice title="Comment not posted" description={error} />
      ) : null}
      {canEdit ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={async (event) => {
            event.preventDefault()
            if (pending || !body.trim()) return
            setPending(true)
            setError(null)
            const result = await request<StatusUpdateComment>(url, {
              method: 'POST',
              body: JSON.stringify({ body }),
            })
            setPending(false)
            if (result.error || !result.data)
              return setError(result.error?.message ?? 'Not posted.')
            setComments((current) => [...(current ?? []), result.data!])
            setBody('')
          }}
        >
          <label className="flex flex-col gap-1">
            <span className="text-fg-muted text-caption">Add a comment</span>
            <ProjectsTextarea
              rows={2}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </label>
          <ProjectsButton
            type="submit"
            disabled={pending || !body.trim()}
            className="min-h-11 self-start"
          >
            Comment
          </ProjectsButton>
        </form>
      ) : null}
    </div>
  )
}

/**
 * The only place Initiative health changes: posting an Update. There is
 * deliberately no stand-alone health control anywhere on this page.
 */
export function InitiativeUpdates({
  initiativeId,
  published,
  drafts,
  people,
  canEdit,
}: {
  initiativeId: string
  published: readonly StatusUpdate[]
  drafts: readonly StatusUpdate[]
  people: Readonly<Record<string, string>>
  canEdit: boolean
}) {
  const router = useRouter()
  const [health, setHealth] = useState<Health>('on-track')
  const [body, setBody] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const base = `/api/initiatives/${encodeURIComponent(initiativeId)}/updates`

  async function run(url: string, payload?: unknown) {
    if (pending) return false
    setPending(true)
    setError(null)
    const result = await request(url, {
      method: 'POST',
      body: payload === undefined ? undefined : JSON.stringify(payload),
    })
    setPending(false)
    if (result.error) {
      setError(result.error.message)
      return false
    }
    router.refresh()
    return true
  }

  const entry = (update: StatusUpdate, isDraft: boolean) => (
    <li key={update.id} className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <StatusChip tone={initiativeHealthTone(update.health)}>
          {HEALTH_LABEL[update.health]}
        </StatusChip>
        <span className="text-fg-muted text-caption">
          {isDraft ? 'Draft' : formatDateTime(update.publishedAt)}
        </span>
        {snapshotPercentage(update) ? (
          <span className="text-fg-muted text-caption">
            Progress then: {snapshotPercentage(update)}
          </span>
        ) : null}
      </div>
      <p className="text-fg-muted text-caption">
        {provenanceText(update, people)}
      </p>
      {update.body ? (
        <p className="text-fg text-small [overflow-wrap:anywhere] whitespace-pre-wrap">
          {update.body}
        </p>
      ) : null}
      {isDraft ? (
        canEdit ? (
          <ProjectsButton
            type="button"
            className="min-h-11 self-start"
            disabled={pending}
            onClick={() =>
              void run(`${base}/${encodeURIComponent(update.id)}/publish`)
            }
          >
            Publish
          </ProjectsButton>
        ) : null
      ) : (
        <Comments
          initiativeId={initiativeId}
          updateId={update.id}
          canEdit={canEdit}
          people={people}
        />
      )}
    </li>
  )

  return (
    <section aria-label="Updates" className="flex flex-col gap-3">
      <h2 className="text-fg text-small font-semibold">Updates</h2>
      {error ? (
        <ProjectsNotice title="Update not saved" description={error} />
      ) : null}
      {canEdit ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={async (event) => {
            event.preventDefault()
            if (await run(base, { health, body: body.trim() || undefined }))
              setBody('')
          }}
        >
          <label className="flex flex-col gap-1">
            <span className="text-fg-muted text-caption">Health</span>
            <ProjectsNativeSelect
              value={health}
              onChange={(e) => setHealth(e.target.value as Health)}
            >
              {HEALTHS.map((value) => (
                <option key={value} value={value}>
                  {HEALTH_LABEL[value]}
                </option>
              ))}
            </ProjectsNativeSelect>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-fg-muted text-caption">What changed?</span>
            <ProjectsTextarea
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </label>
          <ProjectsButton
            type="submit"
            disabled={pending}
            className="min-h-11 self-start"
          >
            Post update
          </ProjectsButton>
        </form>
      ) : null}
      {canEdit && drafts.length > 0 ? (
        <div>
          <h3 className="text-fg-muted text-caption">Drafts awaiting review</h3>
          <ul className="divide-line divide-y">
            {drafts.map((u) => entry(u, true))}
          </ul>
        </div>
      ) : null}
      {published.length === 0 ? (
        <p className="text-fg-muted text-small">
          No Updates have been published.
        </p>
      ) : (
        <ul className="divide-line divide-y">
          {published.map((u) => entry(u, false))}
        </ul>
      )}
    </section>
  )
}

'use client'

import { ReactionBar } from '@/features/collaboration/components/reaction-bar'
import type { StatusUpdate, StatusUpdateComment } from '@876/projects/contracts'
import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'

import { Markdown } from '@/components/ui/components/markdown'
import { formatAge, describeAuthor, presentHealth } from './overview-model.js'
import { Badge } from '@/design-system/primitives/badge'
import { projectHealthTone } from '@/features/projects/status-tones'
import {
  UpdateChangeFactsPanel,
  UpdateChangePreview,
} from './update-change-facts.js'
import { projectOverviewClient } from './project-client.js'
import { Textarea } from '@/design-system/forms/textarea'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'
import { useDraftGuard } from '@/design-system/adaptive/form/use-draft-guard'

type Health = 'on-track' | 'at-risk' | 'off-track'
const HEALTHS: ReadonlyArray<{ value: Health; label: string }> = [
  { value: 'on-track', label: 'On track' },
  { value: 'at-risk', label: 'At risk' },
  { value: 'off-track', label: 'Off track' },
]
const MOTION_SAFE = 'motion-reduce:animate-none motion-reduce:duration-0'

/**
 * Posts (or edits) an Update. Health is chosen here, with the radio preselected
 * when the caller arrived from a health change; nothing is saved until Post.
 */
export function UpdateComposer({
  projectId,
  initialHealth,
  edit,
  onDone,
  onCancel,
}: {
  projectId: string
  initialHealth: Health | null
  edit?: StatusUpdate
  onDone: () => void
  onCancel: () => void
}) {
  const unsaved = useUnsavedChanges()
  const [health, setHealth] = useState<Health | null>(
    edit?.health ?? initialHealth
  )
  const [body, setBody] = useState(edit?.body ?? '')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    if (!health) return setError('Choose a health before posting.')
    if (body.trim() === '') return setError('Write what changed.')
    setPending(true)
    setError(null)
    const result = edit
      ? await projectOverviewClient.editUpdate(projectId, edit.id, {
          health,
          body,
          contentFormat: 'markdown',
        })
      : await projectOverviewClient.postUpdate(projectId, {
          health,
          body,
          contentFormat: 'markdown',
        })
    setPending(false)
    // On failure the draft stays in the field so nothing is lost.
    if (result.error) return setError(result.error.message)
    unsaved.markClean()
    onDone()
  }

  return (
    <form
      {...unsaved.formProps}
      aria-label={edit ? 'Edit update' : 'Post an update'}
      className="border-line rounded-card flex flex-col gap-3 border p-3"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      {unsaved.prompt}
      <fieldset className="flex flex-wrap gap-2">
        <legend className="text-fg text-small mb-1 font-medium">Health</legend>
        {HEALTHS.map((item) => (
          <label
            key={item.value}
            className="border-line text-small has-[:checked]:border-fg has-[:checked]:bg-fg/[0.06] flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 md:min-h-9"
          >
            <input
              type="radio"
              name={`health-${edit?.id ?? 'new'}`}
              value={item.value}
              checked={health === item.value}
              onChange={() => setHealth(item.value)}
            />
            {item.label}
          </label>
        ))}
      </fieldset>
      <label className="text-small flex flex-col gap-1 font-medium">
        Update (Markdown)
        <Textarea
          value={body}
          rows={5}
          disabled={pending}
          onChange={(event) => setBody(event.target.value)}
        />
      </label>
      {edit && edit.publishedAt !== null ? (
        <UpdateChangeFactsPanel facts={edit.changeFacts} />
      ) : (
        <UpdateChangePreview
          endpoint={`/api/projects/${encodeURIComponent(projectId)}/updates/change-preview`}
        />
      )}
      {error ? (
        <p role="alert" className="text-bad text-caption">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <ActionButton type="submit" className="max-sm:min-h-11" busy={pending}>
          {edit ? 'Save update' : 'Post update'}
        </ActionButton>
        <Button
          type="button"
          variant="secondary"
          className="max-sm:min-h-11"
          onClick={onCancel}
        >
          Cancel
        </Button>
      </div>
    </form>
  )
}

function Comments({
  projectId,
  updateId,
  canEdit,
  memberLabels,
}: {
  projectId: string
  updateId: string
  canEdit: boolean
  memberLabels: Readonly<Record<string, string>>
}) {
  const [comments, setComments] = useState<StatusUpdateComment[] | null>(null)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [posting, setPosting] = useState(false)
  const postingRef = useRef(false)
  const unsaved = useDraftGuard(draft.trim() !== '')

  async function load() {
    const result = await projectOverviewClient.listComments(projectId, updateId)
    if (result.error) setError(result.error.message)
    else setComments(result.data?.data ?? [])
  }

  if (comments === null)
    return (
      <div>
        <Button
          size="sm"
          variant="ghost"
          className="max-sm:min-h-11"
          onClick={() => void load()}
        >
          Show comments
        </Button>
        {error ? (
          <p role="alert" className="text-bad text-caption">
            {error}
          </p>
        ) : null}
      </div>
    )
  return (
    <section aria-label="Update comments" className="flex flex-col gap-2">
      {comments.length === 0 ? (
        <p className="text-fg-muted text-small">No comments yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {comments.map((comment) => (
            <li key={comment.id} className="text-small">
              <span className="text-fg-muted text-caption block">
                {describeAuthor(
                  { ...comment, source: 'manual', authorExecutionId: null },
                  memberLabels
                )}
              </span>
              {comment.body}
              <ReactionBar
                subjectType="status_update_comment"
                subjectId={comment.id}
                reactions={comment.reactions}
                userLabels={memberLabels}
              />
            </li>
          ))}
        </ul>
      )}
      {canEdit ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={async (event) => {
            event.preventDefault()
            if (draft.trim() === '' || postingRef.current) return
            postingRef.current = true
            setPosting(true)
            const result = await projectOverviewClient.postComment(
              projectId,
              updateId,
              draft.trim()
            )
            postingRef.current = false
            setPosting(false)
            if (result.error) return setError(result.error.message)
            setDraft('')
            setError(null)
            await load()
          }}
        >
          {unsaved.prompt}
          <Textarea
            aria-label="Comment on this update"
            rows={2}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button
            type="submit"
            size="sm"
            className="w-fit max-sm:min-h-11"
            loading={posting}
          >
            Comment
          </Button>
          {error ? (
            <p role="alert" className="text-bad text-caption">
              {error}
            </p>
          ) : null}
        </form>
      ) : null}
    </section>
  )
}

export function UpdateCard({
  projectId,
  update,
  canEdit,
  memberLabels,
  now,
  draft = false,
}: {
  projectId: string
  update: StatusUpdate
  canEdit: boolean
  memberLabels: Readonly<Record<string, string>>
  now: number
  draft?: boolean
}) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const when = update.publishedAt ?? update.createdAt
  const health = presentHealth(update.health, when, now)

  async function run(
    action: () => Promise<{ error: { message: string } | null }>
  ) {
    setPending(true)
    setError(null)
    const result = await action()
    setPending(false)
    if (result.error) {
      setError(result.error.message)
      return false
    }
    router.refresh()
    return true
  }

  if (editing)
    return (
      <UpdateComposer
        projectId={projectId}
        initialHealth={update.health}
        edit={update}
        onCancel={() => setEditing(false)}
        onDone={() => {
          setEditing(false)
          router.refresh()
        }}
      />
    )

  return (
    <article
      aria-label={`${draft ? 'Draft update' : 'Update'}, ${health.label}`}
      className="border-line rounded-card flex flex-col gap-2 border p-3"
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Badge tone={projectHealthTone(update.health)}>{health.label}</Badge>
        <span className="text-fg-muted text-caption">
          {draft ? 'Draft, not published' : formatAge(when, now)}
          {update.editedAt ? ' · Edited' : ''}
        </span>
      </header>
      <p className="text-fg-muted text-caption">
        {describeAuthor(update, memberLabels)}
      </p>
      <Markdown content={update.body} />
      {draft ? (
        canEdit && (
          <UpdateChangePreview
            endpoint={`/api/projects/${encodeURIComponent(projectId)}/updates/change-preview`}
          />
        )
      ) : (
        <UpdateChangeFactsPanel facts={update.changeFacts} />
      )}
      {draft ? null : (
        <ReactionBar
          subjectType="status_update"
          subjectId={update.id}
          reactions={update.reactions}
          userLabels={memberLabels}
        />
      )}
      {error ? (
        <p role="alert" className="text-bad text-caption">
          {error}
        </p>
      ) : null}
      {canEdit ? (
        <div className="flex flex-wrap gap-2">
          {draft ? (
            <ActionButton
              size="sm"
              className="max-sm:min-h-11"
              busy={pending}
              onClick={() =>
                void run(() =>
                  projectOverviewClient.publishUpdate(projectId, update.id)
                )
              }
            >
              Publish
            </ActionButton>
          ) : null}
          <Button
            size="sm"
            variant="secondary"
            className="max-sm:min-h-11"
            onClick={() => setEditing(true)}
          >
            Edit
          </Button>
          <Button
            size="sm"
            variant="secondary"
            className="max-sm:min-h-11"
            onClick={() => setConfirmDelete(true)}
          >
            Delete
          </Button>
        </div>
      ) : null}
      {draft ? null : (
        <Comments
          projectId={projectId}
          updateId={update.id}
          canEdit={canEdit}
          memberLabels={memberLabels}
        />
      )}
      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent className={MOTION_SAFE}>
          <DialogHeader>
            <DialogTitle>Delete this update?</DialogTitle>
            <DialogDescription>
              The update and its comments are removed. Project health is not
              rewritten by deleting an update.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="secondary"
              className="max-sm:min-h-11"
              onClick={() => setConfirmDelete(false)}
            >
              Keep update
            </Button>
            <ActionButton
              className="max-sm:min-h-11"
              busy={pending}
              onClick={async () => {
                if (
                  await run(() =>
                    projectOverviewClient.deleteUpdate(projectId, update.id)
                  )
                )
                  setConfirmDelete(false)
              }}
            >
              Delete update
            </ActionButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </article>
  )
}

/**
 * Latest Update, composer, agent drafts and history. `limit` trims the
 * history on the overview; the Updates tab passes every loaded Update.
 */
export function UpdatesPanel({
  projectId,
  canEdit,
  updates,
  drafts,
  memberLabels,
  now,
  composerHealth,
  composerOpen,
  onComposerChange,
  limit,
}: {
  projectId: string
  canEdit: boolean
  updates: readonly StatusUpdate[]
  drafts: readonly StatusUpdate[]
  memberLabels: Readonly<Record<string, string>>
  now: number
  composerHealth: Health | null
  composerOpen: boolean
  onComposerChange: (open: boolean) => void
  limit?: number
}) {
  const router = useRouter()
  const shown = limit ? updates.slice(0, limit) : updates
  return (
    <section aria-label="Updates" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-fg text-small font-semibold">Latest update</h2>
        {canEdit && !composerOpen ? (
          <Button
            size="sm"
            className="max-sm:min-h-11"
            onClick={() => onComposerChange(true)}
          >
            Post update
          </Button>
        ) : null}
      </div>
      {composerOpen && canEdit ? (
        <UpdateComposer
          projectId={projectId}
          initialHealth={composerHealth}
          onCancel={() => onComposerChange(false)}
          onDone={() => {
            onComposerChange(false)
            router.refresh()
          }}
        />
      ) : null}
      {shown.length === 0 ? (
        <p className="text-fg-muted text-small">
          No update yet. Post one to give this Project a health signal.
        </p>
      ) : (
        shown.map((update, index) => (
          <div key={update.id} className="flex flex-col gap-1">
            {index === 1 ? (
              <h3 className="text-fg-muted text-caption mt-2">
                Earlier updates
              </h3>
            ) : null}
            <UpdateCard
              projectId={projectId}
              update={update}
              canEdit={canEdit}
              memberLabels={memberLabels}
              now={now}
            />
          </div>
        ))
      )}
      {canEdit && drafts.length > 0 ? (
        <section
          aria-label="Agent drafts"
          className="flex flex-col gap-2 border-t pt-3"
        >
          <h3 className="text-fg text-small font-semibold">
            Agent drafts ({drafts.length})
          </h3>
          <p className="text-fg-muted text-caption">
            Drafts do not change Project health until published.
          </p>
          {drafts.map((draft) => (
            <UpdateCard
              key={draft.id}
              projectId={projectId}
              update={draft}
              canEdit={canEdit}
              memberLabels={memberLabels}
              now={now}
              draft
            />
          ))}
        </section>
      ) : null}
    </section>
  )
}

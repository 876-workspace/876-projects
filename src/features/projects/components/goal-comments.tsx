'use client'

import type { GoalComment } from '@876/projects/contracts'
import { Markdown } from '@/components/ui/components/markdown'
import { MarkdownEditor } from '@/components/ui/components/markdown-editor'
import { useState } from 'react'
import {
  isCommentSendKey,
  useInteractionPreferences,
} from '@/features/projects/shortcuts/interaction-preferences'

import { formatDateTime } from '@/features/projects/format-date'
import { ClientVisibleToggle } from '@/features/collaboration/components/client-visible-toggle'
import { goalsClient } from '@/lib/client'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { Callout } from '@/design-system/data/callout'
import { useDraftGuard } from '@/design-system/adaptive/form/use-draft-guard'

export function GoalComments({
  goalId,
  comments,
  currentUserId,
  userLabels,
  canEdit,
  clientVisibilityById,
  commentVisibilityBasePath,
  canToggleClientVisibility,
}: {
  goalId: string
  comments: readonly GoalComment[]
  currentUserId: string
  userLabels: Readonly<Record<string, string>>
  canEdit: boolean
  clientVisibilityById?: Readonly<Record<string, boolean>>
  commentVisibilityBasePath?: string
  canToggleClientVisibility?: boolean
}) {
  const preferences = useInteractionPreferences()
  const [items, setItems] = useState([...comments])
  const [body, setBody] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code: string; message: string } | null>(
    null
  )

  const [prevComments, setPrevComments] = useState(comments)
  if (prevComments !== comments) {
    setPrevComments(comments)
    setItems([...comments])
  }

  const composer = useDraftGuard(body.trim() !== '')
  const edited = items.find((comment) => comment.id === editingId)
  const editor = useDraftGuard(edited !== undefined && draft !== edited.body)

  async function create() {
    const trimmed = body.trim()
    if (!trimmed || pending || !canEdit) return
    setPending(true)
    setError(null)
    const result = await goalsClient.comments.create(goalId, trimmed)
    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/comment-create-failed',
          message: 'Comment could not be added.',
        }
      )
      return
    }
    setItems((current) => [...current, result.data as GoalComment])
    setBody('')
  }

  async function save(commentId: string) {
    const trimmed = draft.trim()
    if (!trimmed || pending) return
    setPending(true)
    setError(null)
    const result = await goalsClient.comments.update(goalId, commentId, trimmed)
    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/comment-update-failed',
          message: 'Comment could not be updated.',
        }
      )
      return
    }
    setItems((current) =>
      current.map((comment) =>
        comment.id === commentId ? (result.data as GoalComment) : comment
      )
    )
    setEditingId(null)
    setDraft('')
  }

  async function remove(commentId: string) {
    if (pending) return
    setPending(true)
    setError(null)
    const result = await goalsClient.comments.delete(goalId, commentId)
    setPending(false)
    if (result.error || !result.data?.deleted) {
      setError(
        result.error ?? {
          code: 'projects/comment-delete-failed',
          message: 'Comment could not be deleted.',
        }
      )
      return
    }
    setItems((current) => current.filter((comment) => comment.id !== commentId))
  }

  return (
    <section
      aria-label="Goal comments"
      className="flex flex-col gap-4"
      data-comment-links={preferences.commentLinks}
      data-comment-caret={preferences.commentCaret}
    >
      {composer.prompt}
      {editor.prompt}
      <h2 className="text-fg text-small mb-3 font-medium">
        Comments ({items.length})
      </h2>
      {items.length === 0 ? (
        <div className="border-line text-fg-muted rounded-[14px] border border-dashed p-6 text-center text-xs">
          No comments yet.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((comment) => {
            const own = comment.authorUserId === currentUserId
            const editing = editingId === comment.id
            return (
              <article
                key={comment.id}
                className="border-line border-b py-4 first:pt-0 last:border-b-0"
              >
                <div className="text-fg-muted text-caption flex flex-wrap items-center justify-between gap-2">
                  <span className="text-fg text-small font-medium">
                    {comment.authorUserId
                      ? (userLabels[comment.authorUserId] ??
                        comment.authorUserId)
                      : 'Unknown'}
                  </span>
                  <span className="text-fg-muted">
                    {formatDateTime(comment.createdAt)}
                  </span>
                </div>
                {editing ? (
                  <div className="mt-3 space-y-3">
                    <MarkdownEditor
                      value={draft}
                      onValueChange={setDraft}
                      minRows={4}
                      disabled={pending}
                      id={`goal-comment-${comment.id}`}
                      name="body"
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={pending}
                        onClick={() =>
                          editor.requestLeave(() => {
                            setEditingId(null)
                            setDraft('')
                          })
                        }
                      >
                        Cancel
                      </Button>
                      <ActionButton
                        type="button"
                        size="sm"
                        busy={pending}
                        disabled={!draft.trim()}
                        onClick={() => save(comment.id)}
                      >
                        Save
                      </ActionButton>
                    </div>
                  </div>
                ) : (
                  <>
                    <div data-comment-content>
                      <Markdown content={comment.body} className="mt-2" />
                    </div>
                    {canToggleClientVisibility &&
                    commentVisibilityBasePath &&
                    clientVisibilityById?.[comment.id] !== undefined ? (
                      <div className="mt-3">
                        <ClientVisibleToggle
                          endpoint={`${commentVisibilityBasePath.replace(/\/+$/, '')}/${encodeURIComponent(comment.id)}/visibility`}
                          initialVisible={
                            clientVisibilityById[comment.id] ?? false
                          }
                          label={`Comment ${comment.id}`}
                        />
                      </div>
                    ) : null}
                    {own && canEdit ? (
                      <div className="mt-3 flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={pending}
                          onClick={() => {
                            setEditingId(comment.id)
                            setDraft(comment.body)
                          }}
                        >
                          Edit
                        </Button>
                        <ActionButton
                          type="button"
                          variant="secondary"
                          size="sm"
                          busy={pending}
                          onClick={() => remove(comment.id)}
                        >
                          Delete
                        </ActionButton>
                      </div>
                    ) : null}
                  </>
                )}
              </article>
            )
          })}
        </div>
      )}

      {error ? (
        <div className="mt-3">
          <Callout tone="negative" role="alert" label="Comment action failed">
            {error.message}
          </Callout>
        </div>
      ) : null}

      {canEdit ? (
        <div className="border-line border-t pt-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-fg text-small font-medium">Add a comment</h3>
            <span className="text-fg-muted text-caption">
              Markdown supported
            </span>
          </div>
          <MarkdownEditor
            value={body}
            onValueChange={setBody}
            onSendKey={(event) => {
              if (
                !canEdit ||
                !body.trim() ||
                pending ||
                !isCommentSendKey(event, preferences.commentSend)
              )
                return false
              void create()
              return true
            }}
            minRows={4}
            disabled={pending}
            placeholder="Add a goal comment…"
            id="goal-comment-body"
            name="body"
          />
          <div className="mt-3 flex justify-end">
            <Button
              type="button"
              loading={pending}
              disabled={!body.trim()}
              onClick={create}
            >
              Comment
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  )
}

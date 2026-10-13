'use client'

import type { MilestoneComment } from '@876/projects/contracts'
import { Markdown } from '@876/ui/markdown'
import { MarkdownEditor } from '@876/ui/markdown-editor'
import { useState } from 'react'

import { formatDateTime } from '@876/projects-ui/format-date'
import { ClientVisibleToggle } from '@/features/collaboration/components/client-visible-toggle'
import { milestonesClient } from '@/lib/client'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export function MilestoneComments({
  milestoneId,
  comments,
  currentUserId,
  userLabels,
  canEdit,
  clientVisibilityById,
  commentVisibilityBasePath,
  canToggleClientVisibility,
}: {
  milestoneId: string
  comments: readonly MilestoneComment[]
  currentUserId: string
  userLabels: Readonly<Record<string, string>>
  canEdit: boolean
  clientVisibilityById?: Readonly<Record<string, boolean>>
  commentVisibilityBasePath?: string
  canToggleClientVisibility?: boolean
}) {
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

  async function create() {
    const trimmed = body.trim()
    if (!trimmed || pending || !canEdit) return
    setPending(true)
    setError(null)
    const result = await milestonesClient.comments.create(milestoneId, trimmed)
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
    setItems((current) => [...current, result.data as MilestoneComment])
    setBody('')
  }

  async function save(commentId: string) {
    const trimmed = draft.trim()
    if (!trimmed || pending) return
    setPending(true)
    setError(null)
    const result = await milestonesClient.comments.update(
      milestoneId,
      commentId,
      trimmed
    )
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
        comment.id === commentId ? (result.data as MilestoneComment) : comment
      )
    )
    setEditingId(null)
    setDraft('')
  }

  async function remove(commentId: string) {
    if (pending) return
    setPending(true)
    setError(null)
    const result = await milestonesClient.comments.delete(
      milestoneId,
      commentId
    )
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
    <section aria-label="Milestone comments" className="flex flex-col gap-4">
      <h2 className="text-fg mb-3 text-[13.5px] font-medium">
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
                <div className="text-fg-muted flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                  <span className="text-fg text-[12.5px] font-medium">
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
                      id={`milestone-comment-${comment.id}`}
                      name="body"
                    />
                    <div className="flex justify-end gap-2">
                      <ProjectsButton
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={pending}
                        onClick={() => {
                          setEditingId(null)
                          setDraft('')
                        }}
                      >
                        Cancel
                      </ProjectsButton>
                      <ProjectsButton
                        type="button"
                        size="sm"
                        disabled={pending || !draft.trim()}
                        onClick={() => save(comment.id)}
                      >
                        Save
                      </ProjectsButton>
                    </div>
                  </div>
                ) : (
                  <>
                    <Markdown content={comment.body} className="mt-2" />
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
                        <ProjectsButton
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
                        </ProjectsButton>
                        <ProjectsButton
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={pending}
                          onClick={() => remove(comment.id)}
                        >
                          Delete
                        </ProjectsButton>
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
          <ProjectsNotice
            title="Comment action failed"
            description={error.message}
          />
        </div>
      ) : null}

      {canEdit ? (
        <div className="border-line border-t pt-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-fg text-[13px] font-medium">Add a comment</h3>
            <span className="text-fg-muted text-[11.5px]">
              Markdown supported
            </span>
          </div>
          <MarkdownEditor
            value={body}
            onValueChange={setBody}
            minRows={4}
            disabled={pending}
            placeholder="Add a milestone comment…"
            id="milestone-comment-body"
            name="body"
          />
          <div className="mt-3 flex justify-end">
            <ProjectsButton
              type="button"
              disabled={pending || !body.trim()}
              onClick={create}
            >
              {pending ? 'Commenting…' : 'Comment'}
            </ProjectsButton>
          </div>
        </div>
      ) : null}
    </section>
  )
}

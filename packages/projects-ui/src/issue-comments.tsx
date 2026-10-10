'use client'

import type { Comment } from '@876/projects/contracts'
import { validateRichDoc, type RichDoc } from '@876/projects/richdoc'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@876/ui/alert-dialog'
import { AppError, type AppErrorValue } from '@876/ui/app-error'
import { Button } from '@876/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@876/ui/dropdown-menu'
import { MoreHorizontalIcon, Pencil, Trash } from '@876/ui/icons'
import { Markdown } from '@876/ui/markdown'
import { MarkdownEditor } from '@876/ui/markdown-editor'
import { useState } from 'react'

import { formatDateTime } from './format-date'
import {
  RichDocField,
  richDocFieldIsEmpty,
  type RichDocFieldValue,
} from './richdoc/field'
import { RichDocReader } from './richdoc/reader'
import { ReferenceEnhancer, type ReferenceResolver } from './richdoc/references'
import type { PickedReference, RichDocEditorMember } from './richdoc/editor'

type CommentResult = {
  data: Comment | null
  error: { code: string; message: string } | null
}

type DeleteResult = {
  data: { object: string; id: string; deleted: true } | null
  error: { code: string; message: string } | null
}

export type IssueCommentInput =
  | { contentFormat: 'markdown'; body: string }
  | { contentFormat: 'richdoc'; content: RichDoc }

export type IssueCommentsProps = {
  comments: readonly Comment[]
  currentUserId?: string | null
  userLabels?: Readonly<Record<string, string>>
  members?: readonly RichDocEditorMember[]
  onCreateComment: (input: IssueCommentInput) => Promise<CommentResult>
  onUpdateComment?: (
    commentId: string,
    input: IssueCommentInput
  ) => Promise<CommentResult>
  onDeleteComment?: (commentId: string) => Promise<DeleteResult>
  onPickReference?: () => Promise<PickedReference | null>
  resolveReference?: ReferenceResolver
}

function storedRichDoc(comment: Comment): RichDoc | null {
  if (comment.contentFormat !== 'richdoc' || comment.content == null)
    return null
  const validated = validateRichDoc(comment.content)
  return validated.success ? validated.doc : null
}

function CommentBody({
  comment,
  resolveReference,
}: {
  comment: Comment
  resolveReference?: ReferenceResolver
}) {
  const rich = storedRichDoc(comment)
  if (!rich) return <Markdown content={comment.body} className="mt-2" />
  const reader = <RichDocReader value={rich} />
  if (!resolveReference) return <div className="mt-2">{reader}</div>
  return (
    <div className="mt-2">
      <ReferenceEnhancer value={rich} resolve={resolveReference}>
        {reader}
      </ReferenceEnhancer>
    </div>
  )
}

export function IssueComments({
  comments,
  currentUserId,
  userLabels = {},
  members = [],
  onCreateComment,
  onUpdateComment,
  onDeleteComment,
  onPickReference,
  resolveReference,
}: IssueCommentsProps) {
  const [items, setItems] = useState([...comments])
  const [lastComments, setLastComments] = useState(comments)
  if (comments !== lastComments) {
    setLastComments(comments)
    setItems([...comments])
  }
  const [body, setBody] = useState('')
  const [richMode, setRichMode] = useState(false)
  const [fieldValue, setFieldValue] = useState<RichDocFieldValue>({
    contentFormat: 'markdown',
    body: '',
  })
  const [formKey, setFormKey] = useState(0)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<AppErrorValue | null>(null)

  const canSubmit = richMode
    ? !richDocFieldIsEmpty(fieldValue)
    : body.trim() !== ''

  async function submit() {
    if (!canSubmit || pending) return

    setPending(true)
    setError(null)
    const input: IssueCommentInput = richMode
      ? fieldValue.contentFormat === 'richdoc'
        ? { contentFormat: 'richdoc', content: fieldValue.content }
        : { contentFormat: 'markdown', body: fieldValue.body.trim() }
      : { contentFormat: 'markdown', body: body.trim() }
    const result = await onCreateComment(input)
    setPending(false)

    if (!result.data || result.error) {
      setError({
        code: result.error?.code ?? 'projects/comment-create-failed',
        message: result.error?.message ?? 'Comment could not be added.',
      })
      return
    }

    setItems((current) => [...current, result.data as Comment])
    setBody('')
    setFieldValue({ contentFormat: 'markdown', body: '' })
    setFormKey((key) => key + 1)
  }

  function replaceComment(comment: Comment) {
    setItems((current) =>
      current.map((c) => (c.id === comment.id ? comment : c))
    )
  }

  function removeComment(commentId: string) {
    setItems((current) => current.filter((c) => c.id !== commentId))
  }

  return (
    <section className="space-y-5" aria-label="Comments">
      {items.length === 0 ? (
        <div className="876-card text-muted-foreground p-5 text-sm">
          No comments yet. Start the discussion below.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((comment) => (
            <CommentItem
              key={comment.id}
              comment={comment}
              canModify={
                currentUserId != null && comment.authorUserId === currentUserId
              }
              authorLabel={
                comment.authorUserId
                  ? (userLabels[comment.authorUserId] ?? 'Unknown member')
                  : 'Unknown member'
              }
              members={members}
              onUpdateComment={onUpdateComment}
              onDeleteComment={onDeleteComment}
              onUpdated={replaceComment}
              onDeleted={removeComment}
              onPickReference={onPickReference}
              resolveReference={resolveReference}
            />
          ))}
        </div>
      )}
      <section
        aria-label="Add a comment"
        className="border-border/60 bg-muted/20 rounded-xl border p-3 sm:p-4"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-medium">Add a comment</h3>
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground text-xs">
              {richMode ? 'Rich text' : 'Markdown supported'}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() => {
                if (richMode && fieldValue.contentFormat === 'markdown')
                  setBody(fieldValue.body)
                setRichMode((mode) => !mode)
              }}
            >
              {richMode ? 'Use Markdown' : 'Use rich editor'}
            </Button>
          </div>
        </div>
        {richMode ? (
          <RichDocField
            key={formKey}
            id="comment-body-rich"
            label="Comment"
            profile="comment"
            initialFormat="markdown"
            markdown={body}
            members={members}
            disabled={pending}
            rows={6}
            onPickReference={onPickReference}
            onChange={setFieldValue}
          />
        ) : (
          <MarkdownEditor
            value={body}
            onValueChange={setBody}
            placeholder="Add a comment in Markdown…"
            disabled={pending}
            minRows={4}
            id="comment-body"
            name="body"
          />
        )}
        {error ? (
          <div className="mt-3">
            <AppError
              title="Comment not added"
              error={error}
              variant="banner"
            />
          </div>
        ) : null}
        <div className="mt-3 flex justify-end">
          <Button
            type="button"
            variant="info"
            onClick={submit}
            disabled={!canSubmit || pending}
          >
            {pending ? 'Adding comment…' : 'Add comment'}
          </Button>
        </div>
      </section>
    </section>
  )
}

function CommentItem({
  comment,
  canModify,
  authorLabel,
  members,
  onUpdateComment,
  onDeleteComment,
  onUpdated,
  onDeleted,
  onPickReference,
  resolveReference,
}: {
  comment: Comment
  canModify: boolean
  authorLabel: string
  members: readonly RichDocEditorMember[]
  onUpdateComment?: (
    commentId: string,
    input: IssueCommentInput
  ) => Promise<CommentResult>
  onDeleteComment?: (commentId: string) => Promise<DeleteResult>
  onUpdated: (comment: Comment) => void
  onDeleted: (commentId: string) => void
  onPickReference?: () => Promise<PickedReference | null>
  resolveReference?: ReferenceResolver
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(comment.body)
  const [richEdit, setRichEdit] = useState(
    () => storedRichDoc(comment) !== null
  )
  const [fieldValue, setFieldValue] = useState<RichDocFieldValue | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<AppErrorValue | null>(null)
  const [deleteError, setDeleteError] = useState<AppErrorValue | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  const canEdit = canModify && Boolean(onUpdateComment)
  const canDelete = canModify && Boolean(onDeleteComment)

  function beginEdit() {
    setDraft(comment.body)
    setRichEdit(storedRichDoc(comment) !== null)
    setFieldValue(null)
    setError(null)
    setEditing(true)
  }

  const canSave = richEdit
    ? fieldValue !== null && !richDocFieldIsEmpty(fieldValue)
    : draft.trim() !== ''

  async function saveEdit() {
    if (!canSave || pending || !onUpdateComment) return

    setPending(true)
    setError(null)
    const input: IssueCommentInput =
      richEdit && fieldValue
        ? fieldValue.contentFormat === 'richdoc'
          ? { contentFormat: 'richdoc', content: fieldValue.content }
          : { contentFormat: 'markdown', body: fieldValue.body.trim() }
        : { contentFormat: 'markdown', body: draft.trim() }
    const result = await onUpdateComment(comment.id, input)
    setPending(false)

    if (!result.data || result.error) {
      setError({
        code: result.error?.code ?? 'projects/comment-update-failed',
        message: result.error?.message ?? 'Comment could not be updated.',
      })
      return
    }

    onUpdated(result.data)
    setEditing(false)
  }

  async function confirmDelete() {
    if (pending || !onDeleteComment) return
    setPending(true)
    setDeleteError(null)
    const result = await onDeleteComment(comment.id)
    setPending(false)
    if (!result.data?.deleted || result.error) {
      setDeleteError({
        code: result.error?.code ?? 'projects/comment-delete-failed',
        message: result.error?.message ?? 'Comment could not be deleted.',
      })
      return
    }
    setConfirmingDelete(false)
    onDeleted(comment.id)
  }

  return (
    <article className="876-card p-4">
      <div className="text-muted-foreground flex items-center justify-between gap-2 text-xs">
        <span className="text-foreground font-medium">{authorLabel}</span>
        <div className="flex items-center gap-2">
          <time
            dateTime={new Date(comment.createdAt * 1000).toISOString()}
            title={new Date(comment.createdAt * 1000).toLocaleString()}
          >
            {formatDateTime(comment.createdAt)}
          </time>
          {(canEdit || canDelete) && !editing ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label="Comment actions"
                className="text-muted-foreground hover:text-foreground focus-visible:ring-ring flex size-6 items-center justify-center rounded-md focus-visible:ring-2 focus-visible:outline-hidden"
              >
                <MoreHorizontalIcon aria-hidden="true" className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-36">
                {canEdit ? (
                  <DropdownMenuItem onClick={beginEdit}>
                    <Pencil aria-hidden="true" className="size-4" />
                    Edit
                  </DropdownMenuItem>
                ) : null}
                {canDelete ? (
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => {
                      setDeleteError(null)
                      setConfirmingDelete(true)
                    }}
                  >
                    <Trash aria-hidden="true" className="size-4" />
                    Delete
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          {canDelete ? (
            <AlertDialog
              open={confirmingDelete}
              onOpenChange={(open) => {
                setConfirmingDelete(open)
                if (!open) setDeleteError(null)
              }}
            >
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete comment</AlertDialogTitle>
                  <AlertDialogDescription>
                    This cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                {deleteError ? (
                  <AppError
                    title="Comment not deleted"
                    error={deleteError}
                    variant="banner"
                  />
                ) : null}
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={confirmDelete}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    {pending ? 'Deleting…' : 'Delete'}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : null}
        </div>
      </div>
      {editing ? (
        <section
          aria-label="Edit comment"
          className="border-border/60 bg-muted/20 mt-3 space-y-3 rounded-lg border p-3"
        >
          {storedRichDoc(comment) === null ? (
            <div className="flex justify-end">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={() => {
                  if (richEdit && fieldValue?.contentFormat === 'markdown')
                    setDraft(fieldValue.body)
                  setRichEdit((value) => !value)
                  setFieldValue(null)
                }}
              >
                {richEdit ? 'Use Markdown' : 'Use rich editor'}
              </Button>
            </div>
          ) : null}
          {richEdit ? (
            <RichDocField
              id={`comment-edit-${comment.id}`}
              label="Comment"
              profile="comment"
              initialFormat={storedRichDoc(comment) ? 'richdoc' : 'markdown'}
              markdown={draft}
              richdoc={storedRichDoc(comment)}
              members={members}
              disabled={pending}
              rows={6}
              onPickReference={onPickReference}
              onChange={setFieldValue}
            />
          ) : (
            <MarkdownEditor
              value={draft}
              onValueChange={setDraft}
              disabled={pending}
              minRows={4}
              id={`comment-edit-${comment.id}`}
              name="body"
            />
          )}
          {error ? (
            <AppError
              title="Comment not updated"
              error={error}
              variant="banner"
            />
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setEditing(false)
                setError(null)
              }}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="info"
              onClick={saveEdit}
              disabled={!canSave || pending}
            >
              {pending ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </section>
      ) : (
        <CommentBody comment={comment} resolveReference={resolveReference} />
      )}
    </article>
  )
}

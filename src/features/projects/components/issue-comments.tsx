'use client'

import type { Comment, IssueEvent } from '@876/projects/contracts'
import {
  activityAgentLabels,
  issueEventExecutionId,
  resolveActivityAgentIcon,
  type ActivityAgentIdentity,
} from '@/features/projects/activity-agent'
import {
  buildIssueTimeline,
  issueEventActor,
  issueEventGroupText,
} from '@/features/projects/issue-timeline'
import { ActivityAgentMark } from './activity-agent-mark.js'
import { validateRichDoc, type RichDoc } from '@876/projects/richdoc'
import { formatDateTime } from '@/features/projects/format-date'
import {
  RichDocField,
  richDocFieldIsEmpty,
  type RichDocFieldValue,
} from '@/features/richdoc/field'
import { RichDocReader } from '@/features/richdoc/reader'
import {
  ReferenceEnhancer,
  type ReferenceResolver,
} from '@/features/richdoc/references'
import type {
  PickedReference,
  RichDocEditorMember,
} from '@/features/richdoc/editor'
import { MoreHorizontalIcon, Pencil, Trash } from '@/components/ui/icons'
import { Markdown } from '@/components/ui/components/markdown'
import { MarkdownEditor } from '@/components/ui/components/markdown-editor'
import { useState } from 'react'
import {
  isCommentSendKey,
  useInteractionPreferences,
} from '@/features/projects/shortcuts/interaction-preferences'

import { ReactionBar } from '@/features/collaboration/components/reaction-bar'
import { Section, SectionHeader } from '@/components/patterns/section'
import { Card, CardContent } from '@/design-system/data/card'
import { Button } from '@/design-system/primitives/button'
import { Callout } from '@/design-system/data/callout'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'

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
  events?: readonly IssueEvent[]
  agentLabels?: Readonly<Record<string, string>>
  agentActors?: Readonly<Record<string, ActivityAgentIdentity>>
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
  if (!rich)
    return (
      <div data-comment-content>
        <Markdown content={comment.body} className="mt-2" />
      </div>
    )
  const reader = <RichDocReader value={rich} />
  if (!resolveReference)
    return (
      <div data-comment-content className="mt-2">
        {reader}
      </div>
    )
  return (
    <div data-comment-content className="mt-2">
      <ReferenceEnhancer value={rich} resolve={resolveReference}>
        {reader}
      </ReferenceEnhancer>
    </div>
  )
}

export function IssueComments({
  comments,
  events = [],
  agentLabels = {},
  agentActors = {},
  currentUserId,
  userLabels = {},
  members = [],
  onCreateComment,
  onUpdateComment,
  onDeleteComment,
  onPickReference,
  resolveReference,
}: IssueCommentsProps) {
  const preferences = useInteractionPreferences()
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
  const [error, setError] = useState<{
    code: string
    message: string
  } | null>(null)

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

  function sendKey(event: KeyboardEvent): boolean {
    if (
      !canSubmit ||
      pending ||
      !isCommentSendKey(event, preferences.commentSend)
    )
      return false
    void submit()
    return true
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
    <Section
      aria-label={events.length ? 'Timeline' : 'Comments'}
      data-comment-links={preferences.commentLinks}
      data-comment-caret={preferences.commentCaret}
    >
      <SectionHeader title={events.length ? 'Timeline' : 'Comments'} />
      <Card>
        <CardContent className="space-y-4">
          {items.length === 0 && events.length === 0 ? (
            <p className="text-fg-muted text-small">
              No comments yet. Start the discussion below.
            </p>
          ) : (
            <div>
              {(() => {
                const mergedAgentLabels = {
                  ...activityAgentLabels(agentActors),
                  ...agentLabels,
                }
                return buildIssueTimeline(events, items).map((entry) => {
                  if (entry.kind === 'event') {
                    const first = entry.events[0]
                    const actorText = issueEventActor(
                      first,
                      userLabels,
                      mergedAgentLabels
                    )
                    const executionId = issueEventExecutionId(first)
                    const agentMark =
                      first.actorType === 'agent'
                        ? resolveActivityAgentIcon({
                            actor: executionId
                              ? agentActors[executionId]
                              : null,
                            label:
                              (executionId
                                ? mergedAgentLabels[executionId]
                                : null) ?? issueEventActor(first, {}, mergedAgentLabels),
                            metadata: first.metadata,
                          })
                        : null
                    return (
                      <article
                        key={`event-${first.id}`}
                        className="border-line border-b py-4 first:pt-0 last:border-b-0"
                      >
                        <div className="flex items-baseline justify-between gap-3">
                          <p className="text-fg text-small">
                            <span className="inline-flex items-center gap-1.5 font-medium">
                              {agentMark ? (
                                <ActivityAgentMark
                                  iconKey={agentMark.iconKey}
                                  name={agentMark.iconName}
                                  announce={Boolean(first.actorUserId && userLabels[first.actorUserId])}
                                />
                              ) : null}
                              {actorText}
                            </span>{' '}
                            {issueEventGroupText(entry.events)}
                          </p>
                          <time
                            className="text-fg-muted text-caption shrink-0"
                            dateTime={new Date(
                              entry.createdAt * 1000
                            ).toISOString()}
                          >
                            {formatDateTime(entry.createdAt)}
                          </time>
                        </div>
                      </article>
                    )
                  }
                  return (
                    <CommentItem
                      key={entry.comment.id}
                      comment={entry.comment}
                      canModify={
                        currentUserId != null &&
                        entry.comment.authorUserId === currentUserId
                      }
                      authorLabel={
                        entry.comment.authorUserId
                          ? (userLabels[entry.comment.authorUserId] ??
                            'Unknown member')
                          : 'Unknown member'
                      }
                      members={members}
                      userLabels={userLabels}
                      currentUserId={currentUserId}
                      onUpdateComment={onUpdateComment}
                      onDeleteComment={onDeleteComment}
                      onUpdated={replaceComment}
                      onDeleted={removeComment}
                      onPickReference={onPickReference}
                      resolveReference={resolveReference}
                    />
                  )
                })
              })()}
            </div>
          )}
          <section
            aria-label="Add a comment"
            className="border-line border-t pt-5"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-fg text-small font-medium">Add a comment</h3>
              <div className="flex items-center gap-2">
                <span className="text-fg-muted text-caption">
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
                onSendKey={sendKey}
                onChange={setFieldValue}
              />
            ) : (
              <MarkdownEditor
                value={body}
                onValueChange={setBody}
                onSendKey={sendKey}
                placeholder="Add a comment in Markdown…"
                disabled={pending}
                minRows={4}
                id="comment-body"
                name="body"
              />
            )}
            {error ? (
              <div className="mt-3">
                <Callout tone="negative" role="alert" label="Comment not added">
                  {error.message}
                </Callout>
              </div>
            ) : null}
            <div className="mt-3 flex justify-end">
              <Button
                type="button"
                onClick={() => void submit()}
                disabled={!canSubmit || pending}
              >
                {pending ? 'Adding comment…' : 'Add comment'}
              </Button>
            </div>
          </section>
        </CardContent>
      </Card>
    </Section>
  )
}

function CommentItem({
  comment,
  canModify,
  authorLabel,
  members,
  userLabels,
  currentUserId,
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
  userLabels: Readonly<Record<string, string>>
  currentUserId?: string | null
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
  const [error, setError] = useState<{
    code: string
    message: string
  } | null>(null)
  const [deleteError, setDeleteError] = useState<{
    code: string
    message: string
  } | null>(null)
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
    <article className="border-line border-b py-4 first:pt-0 last:border-b-0">
      <div className="text-fg-muted text-caption flex items-center justify-between gap-2">
        <span className="text-fg text-small font-medium">{authorLabel}</span>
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
                className="focus-visible:outline-info text-fg-muted hover:text-fg hover:bg-fg/[0.06] flex size-6 cursor-pointer items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <MoreHorizontalIcon aria-hidden="true" className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-36">
                {canEdit ? (
                  <DropdownMenuItem onClick={beginEdit}>
                    <Pencil aria-hidden="true" />
                    Edit
                  </DropdownMenuItem>
                ) : null}
                {canDelete ? (
                  <DropdownMenuItem
                    onClick={() => {
                      setDeleteError(null)
                      setConfirmingDelete(true)
                    }}
                    className="text-bad"
                  >
                    <Trash aria-hidden="true" />
                    Delete
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          {canDelete ? (
            <Dialog
              open={confirmingDelete}
              onOpenChange={(open) => {
                setConfirmingDelete(open)
                if (!open) setDeleteError(null)
              }}
            >
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Delete comment</DialogTitle>
                  <DialogDescription>This cannot be undone.</DialogDescription>
                </DialogHeader>
                {deleteError ? (
                  <Callout
                    tone="negative"
                    role="alert"
                    label="Comment not deleted"
                  >
                    {deleteError.message}
                  </Callout>
                ) : null}
                <DialogFooter>
                  <DialogClose
                    render={
                      <Button type="button" variant="secondary">
                        Cancel
                      </Button>
                    }
                  />
                  <Button
                    type="button"
                    onClick={() => void confirmDelete()}
                    className="bg-bad hover:bg-bad/90"
                    disabled={pending}
                  >
                    {pending ? 'Deleting…' : 'Delete'}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          ) : null}
        </div>
      </div>
      {editing ? (
        <section
          aria-label="Edit comment"
          className="border-line bg-filled/50 mt-3 space-y-3 rounded-[14px] border p-3"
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
            <Callout tone="negative" role="alert" label="Comment not updated">
              {error.message}
            </Callout>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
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
              onClick={() => void saveEdit()}
              disabled={!canSave || pending}
            >
              {pending ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </section>
      ) : (
        <>
          <CommentBody comment={comment} resolveReference={resolveReference} />
          <ReactionBar
            subjectType="issue_comment"
            subjectId={comment.id}
            reactions={comment.reactions}
            userLabels={userLabels}
            currentUserId={currentUserId}
          />
        </>
      )}
    </article>
  )
}

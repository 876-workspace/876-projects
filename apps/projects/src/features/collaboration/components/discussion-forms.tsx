'use client'

import { validateRichDoc } from '@876/projects/richdoc'
import {
  RichDocField,
  richDocFieldIsEmpty,
  type RichDocFieldValue,
} from '@876/projects-ui/richdoc/field'
import { RichDocReader } from '@876/projects-ui/richdoc/reader'
import {
  ReferenceEnhancer,
  type ReferenceResolver,
} from '@876/projects-ui/richdoc/references'
import { Markdown } from '@876/ui/markdown'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'

import { discussionsClient } from '@/lib/client/collaboration'
import { createReferenceResolver } from '@/lib/client/references'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { stripMentionTokens } from '../mentions'
import { ClientVisibleToggle } from './client-visible-toggle'
import { MentionInput } from './mention-input'
import type {
  UiDiscussion,
  UiDiscussionPost,
  MentionMember,
} from '@/types/collaboration'

export function NewDiscussionForm({
  projectId,
  members,
}: {
  projectId: string
  members: readonly MentionMember[]
}) {
  const router = useRouter()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (pending || !title.trim() || !body.trim()) return
    setPending(true)
    setError(null)
    const result = await discussionsClient.create(projectId, {
      title: title.trim(),
      body: body.trim(),
    })
    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/discussion-create-failed',
          message: 'The discussion could not be started.',
        }
      )
      return
    }
    router.push(
      `/projects/${encodeURIComponent(projectId)}/discussions/${encodeURIComponent(result.data.id)}`
    )
    router.refresh()
  }

  return (
    <section aria-labelledby="start-discussion-title">
      <ProjectsCard>
        <form
          data-slot="new-discussion-form"
          onSubmit={submit}
          className="flex flex-col gap-3"
        >
          <ProjectsSectionHeading
            id="start-discussion-title"
            title="Start a discussion"
          />
          {error ? (
            <ProjectsNotice
              title="The discussion was not started"
              description={error.message}
            />
          ) : null}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="discussion-title"
              className="text-fg text-[12.5px] font-medium"
            >
              Title
            </label>
            <ProjectsInput
              id="discussion-title"
              value={title}
              disabled={pending}
              maxLength={300}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="What should the team discuss?"
            />
          </div>
          <div className="flex flex-col gap-1">
            <span
              id="discussion-body-label"
              className="text-fg text-[12.5px] font-medium"
            >
              Opening post
            </span>
            <MentionInput
              id="discussion-body"
              name="body"
              value={body}
              onValueChange={setBody}
              members={members}
              disabled={pending}
            />
          </div>
          <div className="flex justify-end">
            <ProjectsButton
              type="submit"
              size="md"
              disabled={pending || !title.trim() || !body.trim()}
            >
              {pending ? 'Starting…' : 'Start discussion'}
            </ProjectsButton>
          </div>
        </form>
      </ProjectsCard>
    </section>
  )
}

export function DiscussionControls({
  projectId,
  discussion,
}: {
  projectId: string
  discussion: UiDiscussion
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)

  async function setFlag(flag: 'pinned' | 'locked', value: boolean) {
    if (pending) return
    setPending(true)
    const result = await discussionsClient.update(projectId, discussion.id, {
      [flag]: value,
    })
    setPending(false)
    if (result.error || !result.data) return
    router.refresh()
  }

  return (
    <div
      data-slot="discussion-controls"
      className="flex flex-wrap items-center gap-1.5"
    >
      <ProjectsButton
        type="button"
        variant="secondary"
        size="sm"
        disabled={pending}
        aria-pressed={discussion.pinned}
        onClick={() => setFlag('pinned', !discussion.pinned)}
      >
        {discussion.pinned ? 'Unpin' : 'Pin'}
      </ProjectsButton>
      <ProjectsButton
        type="button"
        variant="secondary"
        size="sm"
        disabled={pending}
        aria-pressed={discussion.locked}
        onClick={() => setFlag('locked', !discussion.locked)}
      >
        {discussion.locked ? 'Unlock' : 'Lock'}
      </ProjectsButton>
      <ClientVisibleToggle
        endpoint={`/api/projects/${encodeURIComponent(projectId)}/discussions/${encodeURIComponent(discussion.id)}/visibility`}
        initialVisible={discussion.clientVisible}
        label={discussion.title}
      />
    </div>
  )
}

export function DiscussionReplyForm({
  projectId,
  discussionId,
  locked,
  members,
}: {
  projectId: string
  discussionId: string
  locked: boolean
  members: readonly MentionMember[]
}) {
  const router = useRouter()
  const [body, setBody] = useState('')
  const [richMode, setRichMode] = useState(false)
  const [fieldValue, setFieldValue] = useState<RichDocFieldValue>({
    contentFormat: 'markdown',
    body: '',
  })
  const [formKey, setFormKey] = useState(0)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )

  const canSubmit = richMode
    ? !richDocFieldIsEmpty(fieldValue)
    : body.trim() !== ''

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (pending || locked || !canSubmit) return
    setPending(true)
    setError(null)
    const input =
      richMode && fieldValue.contentFormat === 'richdoc'
        ? { contentFormat: 'richdoc' as const, content: fieldValue.content }
        : {
            body: (richMode && fieldValue.contentFormat === 'markdown'
              ? fieldValue.body
              : body
            ).trim(),
          }
    const result = await discussionsClient.reply(projectId, discussionId, input)
    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/discussion-reply-failed',
          message: 'The reply could not be posted.',
        }
      )
      return
    }
    setBody('')
    setFieldValue({ contentFormat: 'markdown', body: '' })
    setFormKey((key) => key + 1)
    router.refresh()
  }

  return (
    <ProjectsCard>
      <form
        data-slot="discussion-reply-form"
        onSubmit={submit}
        className="flex flex-col gap-3"
      >
        {error ? (
          <ProjectsNotice
            title="The reply was not posted"
            description={error.message}
          />
        ) : null}
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <span
              id="reply-body-label"
              className="text-fg text-[12.5px] font-medium"
            >
              Reply
            </span>
            <ProjectsButton
              type="button"
              variant="ghost"
              size="sm"
              disabled={pending || locked}
              onClick={() => {
                if (richMode && fieldValue.contentFormat === 'markdown')
                  setBody(fieldValue.body)
                setRichMode((mode) => !mode)
              }}
            >
              {richMode ? 'Use Markdown' : 'Use rich editor'}
            </ProjectsButton>
          </div>
          {richMode ? (
            <RichDocField
              key={formKey}
              id="reply-body-rich"
              label="Reply"
              profile="comment"
              initialFormat="markdown"
              markdown={body}
              members={members}
              disabled={pending || locked}
              rows={6}
              onChange={setFieldValue}
            />
          ) : (
            <MentionInput
              id="reply-body"
              name="body"
              value={body}
              onValueChange={setBody}
              members={members}
              disabled={pending || locked}
            />
          )}
        </div>
        {locked ? (
          <p className="text-fg-muted text-[12.5px]">
            This discussion is locked.
          </p>
        ) : null}
        <div className="flex justify-end">
          <ProjectsButton
            type="submit"
            disabled={pending || locked || !canSubmit}
          >
            {pending ? 'Posting…' : 'Reply'}
          </ProjectsButton>
        </div>
      </form>
    </ProjectsCard>
  )
}

function DiscussionPostBody({
  post,
  resolve,
}: {
  post: UiDiscussionPost
  resolve: ReferenceResolver
}) {
  const rich =
    post.contentFormat === 'richdoc' && post.content !== undefined
      ? validateRichDoc(post.content)
      : null
  if (!rich || !rich.success)
    return (
      <Markdown
        content={stripMentionTokens(post.bodyMarkdown)}
        className="text-fg mt-2 text-[13px] leading-6 [&_p]:my-2"
      />
    )
  return (
    <div className="text-fg mt-2 text-[13px]">
      <ReferenceEnhancer value={rich.doc} resolve={resolve}>
        <RichDocReader value={rich.doc} />
      </ReferenceEnhancer>
    </div>
  )
}

export function DiscussionThreadView({
  discussion,
  posts,
}: {
  discussion: UiDiscussion
  posts: readonly UiDiscussionPost[]
}) {
  const resolve = useMemo(() => createReferenceResolver(), [])
  return (
    <section
      data-slot="discussion-thread"
      aria-label={discussion.title}
      className="flex flex-col gap-4"
    >
      {posts.length === 0 ? (
        <p className="text-fg-muted py-6 text-center text-[12.5px]">
          No posts yet
        </p>
      ) : (
        posts.map((post) => (
          <ProjectsCard key={post.id}>
            <article>
              <div className="text-fg-muted flex flex-wrap items-center gap-2 text-[11.5px]">
                <span className="text-fg text-[12.5px] font-medium">
                  {post.authorLabel}
                </span>
                {post.editedAt !== null ? <span>Edited</span> : null}
              </div>
              <DiscussionPostBody post={post} resolve={resolve} />
            </article>
          </ProjectsCard>
        ))
      )}
    </section>
  )
}

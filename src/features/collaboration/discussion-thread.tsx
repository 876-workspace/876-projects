'use client'

import { Badge } from '@/components/ui/components/badge'
import { PostSubmitButton } from '@/design-system/primitives/post-submit-button'
import { Markdown } from '@/components/ui/components/markdown'
import { Textarea } from '@/components/ui/components/textarea'
import { useId } from 'react'

import { formatDay } from '../finance/format-money.js'
import { ClientVisibleBadge } from './client-visible-badge.js'
import type { Discussion, DiscussionPost } from './types.js'
import { GuardedForm } from '@/design-system/adaptive/form/guarded-form'

type DiscussionThreadProps = {
  discussion: Discussion
  posts: readonly DiscussionPost[]
  replyAction: string
}

export function DiscussionThread({
  discussion,
  posts,
  replyAction,
}: DiscussionThreadProps) {
  const replyId = useId()

  return (
    <section data-slot="discussion-thread" className="space-y-4">
      <header className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">{discussion.title}</h2>
        {discussion.pinned ? <Badge variant="outline">Pinned</Badge> : null}
        {discussion.locked ? <Badge variant="outline">Locked</Badge> : null}
        <ClientVisibleBadge clientVisible={discussion.clientVisible} />
      </header>
      {posts.length === 0 ? (
        <p className="text-muted-foreground py-6 text-center text-sm">
          No replies yet
        </p>
      ) : (
        posts.map((post) => (
          <article key={post.id} className="rounded-md border px-4 py-3">
            <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium">{post.authorLabel}</span>
              <span>Posted {formatDay(post.createdAt)}</span>
              {post.editedAt !== null ? (
                <span>Edited {formatDay(post.editedAt)}</span>
              ) : null}
            </div>
            <Markdown content={post.bodyMarkdown} />
          </article>
        ))
      )}
      <GuardedForm action={replyAction} method="post" className="space-y-3">
        <label htmlFor={replyId} className="text-sm font-medium">
          Reply
        </label>
        <Textarea
          id={replyId}
          name="bodyMarkdown"
          required
          disabled={discussion.locked}
          rows={4}
        />
        {discussion.locked ? (
          <p className="text-muted-foreground text-sm">
            Replies are turned off for this post.
          </p>
        ) : null}
        <PostSubmitButton disabled={discussion.locked}>Reply</PostSubmitButton>
      </GuardedForm>
    </section>
  )
}

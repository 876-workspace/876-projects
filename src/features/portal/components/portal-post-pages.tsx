'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'
import type { PortalDiscussionList } from '@876/projects/portal'
import { Markdown } from '@/components/ui/components/markdown'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { request } from '@/lib/client/request'
import { stripMentionTokens } from '@/features/collaboration/mentions'
import type { PortalReplyPage, PortalReplyRow } from '../post-pages.js'

type Page<T> = { items: T[]; hasMore: boolean }
function usePortalPages<T extends { id: string }>(
  initial: Page<T>,
  load: (cursor: string) => Promise<Page<T>>
) {
  const [extra, setExtra] = useState<Page<T> | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const inFlight = useRef(false)
  const seen = new Set<string>()
  const items = [...initial.items, ...(extra?.items ?? [])].filter((item) => {
    if (seen.has(item.id)) return false
    seen.add(item.id)
    return true
  })
  async function loadMore() {
    const cursor = items.at(-1)?.id
    if (inFlight.current || !cursor) return
    inFlight.current = true
    setPending(true)
    setError('')
    try {
      const next = await load(cursor)
      if (
        next.hasMore &&
        (!next.items.length || next.items.at(-1)?.id === cursor)
      )
        throw new Error('Could not load more. Please try again.')
      setExtra((previous) => ({
        items: [...(previous?.items ?? []), ...next.items],
        hasMore: next.hasMore,
      }))
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Could not load more. Please try again.'
      )
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }
  return {
    items,
    hasMore: extra?.hasMore ?? initial.hasMore,
    pending,
    error,
    loadMore,
  }
}

export function PortalPosts({
  projectId,
  initial,
}: {
  projectId: string
  initial: PortalDiscussionList
}) {
  const page = usePortalPages(
    { items: initial.data, hasMore: initial.has_more },
    async (cursor) => {
      const result = await request<PortalDiscussionList>(
        `/api/portal/${encodeURIComponent(projectId)}/discussions?startingAfter=${encodeURIComponent(cursor)}`,
        { cache: 'no-store' }
      )
      if (result.error || !result.data)
        throw new Error(result.error?.message ?? 'Posts could not be loaded.')
      return { items: result.data.data, hasMore: result.data.has_more }
    }
  )
  return (
    <>
      {page.items.length ? (
        <ul data-slot="portal-discussions" className="flex flex-col gap-2">
          {page.items.map((post) => (
            <li key={post.id} className="border-line border-b py-4">
              {post.legacyTitle ? (
                <p className="text-fg-muted mb-1 text-xs">{post.legacyTitle}</p>
              ) : null}
              <Link
                href={`/portal/${encodeURIComponent(projectId)}/posts/${encodeURIComponent(post.id)}`}
                className="text-fg line-clamp-6 text-sm leading-6 hover:underline"
              >
                {post.body}
              </Link>
              {post.pinned ? (
                <span className="text-fg-muted ml-2 text-xs">Pinned</span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-fg-muted py-12 text-center text-sm">
          No shared posts yet
        </p>
      )}
      {page.error ? <p role="alert">{page.error}</p> : null}
      {page.hasMore ? (
        <ProjectsButton
          variant="ghost"
          className="min-h-11"
          onClick={page.loadMore}
          disabled={page.pending}
        >
          {page.pending ? 'Loading…' : 'Load more'}
        </ProjectsButton>
      ) : null}
    </>
  )
}

export function PortalPostReplies({
  projectId,
  postId,
  initial,
}: {
  projectId: string
  postId: string
  initial: PortalReplyPage
}) {
  const page = usePortalPages<PortalReplyRow>(initial, async (cursor) => {
    const result = await request<PortalReplyPage>(
      `/api/portal/${encodeURIComponent(projectId)}/discussions/${encodeURIComponent(postId)}/posts?startingAfter=${encodeURIComponent(cursor)}`,
      { cache: 'no-store' }
    )
    if (result.error || !result.data)
      throw new Error(result.error?.message ?? 'Replies could not be loaded.')
    return result.data
  })
  return (
    <section aria-label="Post replies" className="flex flex-col gap-2">
      <h2 className="text-fg text-sm font-medium">Replies</h2>
      {page.items.length ? (
        <ul className="flex flex-col gap-2">
          {page.items.map((reply) => (
            <li key={reply.id} className="border-line border-b py-4">
              <span className="text-sm font-medium">{reply.authorLabel}</span>
              {reply.ownerLabel ? (
                <p className="text-fg-muted text-xs">
                  Owner: {reply.ownerLabel}
                </p>
              ) : null}
              <Markdown
                content={stripMentionTokens(reply.body)}
                className="text-fg mt-2 text-sm leading-6"
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-fg-muted text-sm">No replies yet.</p>
      )}
      {page.error ? <p role="alert">{page.error}</p> : null}
      {page.hasMore ? (
        <ProjectsButton
          variant="ghost"
          className="min-h-11"
          onClick={page.loadMore}
          disabled={page.pending}
        >
          {page.pending ? 'Loading…' : 'Load more replies'}
        </ProjectsButton>
      ) : null}
    </section>
  )
}

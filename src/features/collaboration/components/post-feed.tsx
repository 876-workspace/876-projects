'use client'

import { recordDisplayName } from '@/lib/records/display-name'
import { personLabel } from '@/lib/people/display'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import {
  createElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type {
  Discussion,
  DiscussionList,
  DiscussionPost,
  DiscussionPostList,
} from '@876/projects'
import { Markdown } from '@/components/ui/components/markdown'
import { getPostDisplayTitle } from '@876/projects/post-display-title'
import { PlusIcon } from '@/components/ui/icons'
import { useActionCommands } from '@/design-system/adaptive/actions/action-commands'
import {
  PhoneActionsAnchor,
  usePublishPhoneActions,
} from '@/design-system/adaptive/actions/phone-actions'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { discussionsClient } from '@/lib/client/collaboration'
import { request } from '@/lib/client/request'
import { mapDiscussionPost } from '../mappers.js'
import { stripMentionTokens } from '../mentions.js'
import { PostReplyBody } from './post-body.js'
import { createReferenceResolver } from '@/lib/client/references'
import { ReactionBar } from './reaction-bar.js'
import { PostComposer } from './post-composer.js'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { PageHeader, PageTitle } from '@/design-system/layout/page'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'

type Scope = {
  orgId: string
  userId: string
  projectId: string
  canEdit: boolean
  labels: Readonly<Record<string, string>>
  avatars?: Readonly<Record<string, string | null>>
}
const path = (id: string) =>
  `/api/projects/${encodeURIComponent(id)}/discussions`
const href = (projectId: string, id: string) =>
  `/projects/${encodeURIComponent(projectId)}/posts/${encodeURIComponent(id)}`

/** New post, the feed's phone top bar primary (it replaced the floating add). */
const NEW_POST_ACTIONS: readonly PageAction[] = [
  {
    id: 'posts.new',
    kind: 'command',
    command: 'posts.new',
    label: 'New post',
    icon: createElement(PlusIcon, { 'aria-hidden': true }),
    placement: 'primary',
  },
]

/** A thread offers no create action in the phone top bar. */
const NO_ACTIONS: readonly PageAction[] = []

export function compactTime(timestamp: number, now = Date.now() / 1000) {
  const seconds = Math.max(0, now - timestamp)
  if (seconds < 60) return `${Math.floor(seconds)}s`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`
  if (seconds < 172800) return 'Yesterday'
  return new Date(timestamp * 1000).toLocaleDateString('en', {
    month: 'short',
    day: 'numeric',
  })
}
function Timestamp({ value }: { value: number }) {
  const date = new Date(value * 1000)
  return (
    <time
      dateTime={date.toISOString()}
      title={date.toLocaleString()}
      aria-label={date.toLocaleString()}
      suppressHydrationWarning
    >
      {compactTime(value)}
    </time>
  )
}
function actor(item: Discussion | DiscussionPost, labels: Scope['labels']) {
  const agent = item.actor?.kind === 'agent'
  return {
    label: agent
      ? recordDisplayName(
          item.actor?.label,
          'AI agent',
          item.actor?.agentIdentityId
        )
      : personLabel(labels, item.authorUserId, 'Unknown member'),
    owner: agent
      ? personLabel(labels, item.actor?.ownerUserId, 'Unknown member')
      : null,
    avatar: item.actor?.avatarUrl,
  }
}
function Author({
  item,
  labels,
  avatars,
}: {
  item: Discussion | DiscussionPost
  labels: Scope['labels']
  avatars?: Scope['avatars']
}) {
  const person = actor(item, labels)
  const avatar = person.avatar ?? avatars?.[item.authorUserId ?? '']
  return (
    <div className="flex items-start gap-3">
      <div
        aria-hidden="true"
        className="bg-muted text-fg-muted flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full text-sm"
      >
        {avatar ? (
          <Image
            src={avatar}
            alt=""
            width={36}
            height={36}
            unoptimized
            className="size-9 object-cover"
          />
        ) : (
          person.label.slice(0, 1).toUpperCase()
        )}
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-fg font-medium">{person.label}</span>
          <span className="text-fg-muted">
            · <Timestamp value={item.createdAt} />
          </span>
          {'editCount' in item && item.editCount > 0 ? (
            <span className="text-fg-muted text-xs">Edited</span>
          ) : null}
        </div>
        {person.owner ? (
          <p className="text-fg-muted text-xs">Owner: {person.owner}</p>
        ) : null}
      </div>
    </div>
  )
}
function useForegroundRefresh(refresh: () => void) {
  useEffect(() => {
    let last = 0
    const run = () => {
      if (document.visibilityState === 'visible' && Date.now() - last > 1000) {
        last = Date.now()
        refresh()
      }
    }
    document.addEventListener('visibilitychange', run)
    window.addEventListener('focus', run)
    return () => {
      document.removeEventListener('visibilitychange', run)
      window.removeEventListener('focus', run)
    }
  }, [refresh])
}
function PostActions({
  root,
  projectId,
  refresh,
  onDeleted,
}: {
  root: Discussion
  projectId: string
  refresh: () => Promise<void>
  onDeleted?: () => void
}) {
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  async function update(
    flag: 'pinned' | 'locked' | 'clientVisible' | 'delete'
  ) {
    if (pending) return
    setPending(true)
    setError('')
    try {
      const result =
        flag === 'delete'
          ? await discussionsClient.remove(projectId, root.id)
          : flag === 'clientVisible'
            ? await discussionsClient.setClientVisible(
                projectId,
                root.id,
                !root.clientVisible
              )
            : await discussionsClient.update(projectId, root.id, {
                [flag]: !root[flag],
              })
      if (result.error) setError(result.error.message)
      else if (flag === 'delete' && onDeleted) onDeleted()
      else await refresh()
    } catch {
      setError('The post could not be updated.')
    } finally {
      setPending(false)
    }
  }
  return (
    <details className="relative">
      <summary
        aria-label="Post actions"
        className="text-fg-muted flex size-11 cursor-pointer list-none items-center justify-center rounded-md focus-visible:outline"
      >
        ···
      </summary>
      <div className="bg-popover absolute right-0 z-10 flex min-w-48 flex-col rounded-md border p-2 shadow-sm">
        {(['pinned', 'locked', 'clientVisible', 'delete'] as const).map(
          (flag) => (
            <ActionButton
              key={flag}
              type="button"
              variant="ghost"
              busy={pending}
              onClick={() => update(flag)}
            >
              {flag === 'pinned'
                ? root.pinned
                  ? 'Unpin'
                  : 'Pin'
                : flag === 'locked'
                  ? root.locked
                    ? 'Unlock replies'
                    : 'Lock replies'
                  : flag === 'clientVisible'
                    ? root.clientVisible
                      ? 'Hide from clients'
                      : 'Make client visible'
                    : 'Delete post'}
            </ActionButton>
          )
        )}
        {error ? <p role="alert">{error}</p> : null}
      </div>
    </details>
  )
}
function PostRow({
  root,
  scope,
  full = false,
  onReply,
  refresh,
  onDeleted,
}: {
  root: Discussion
  scope: Scope
  full?: boolean
  onReply: () => void
  refresh: () => Promise<void>
  onDeleted?: () => void
}) {
  const router = useRouter()
  const [expanded, setExpanded] = useState(full)
  const bodyRef = useRef<HTMLDivElement>(null)
  const [clipped, setClipped] = useState(false)
  useEffect(() => {
    const element = bodyRef.current
    if (element) setClipped(element.scrollHeight > element.clientHeight + 1)
  }, [root.body])
  const title = root.title
  const link = href(scope.projectId, root.id)
  return (
    <article
      id={`post-${root.id}`}
      className="border-line target:bg-muted border-b py-4 transition-colors duration-700"
    >
      <div className="flex justify-between gap-2">
        <Author item={root} labels={scope.labels} avatars={scope.avatars} />
        {scope.canEdit ? (
          <PostActions
            root={root}
            projectId={scope.projectId}
            refresh={refresh}
            onDeleted={onDeleted}
          />
        ) : null}
      </div>
      <div className="pl-12">
        {title ? (
          <p className="text-fg-muted mt-2 text-sm font-medium">{title}</p>
        ) : null}
        <div
          ref={bodyRef}
          onClick={(event) => {
            if (!full && !(event.target as HTMLElement).closest('a, button'))
              router.push(link)
          }}
          className={expanded ? '' : 'line-clamp-6'}
        >
          <Markdown
            content={stripMentionTokens(root.body)}
            className="text-fg text-sm leading-6 [&_p]:my-2"
          />
        </div>
        {!full ? (
          <div className="flex items-center gap-3">
            {clipped && !expanded ? (
              <button
                type="button"
                className="text-fg-muted min-h-11 text-sm hover:underline"
                onClick={() => setExpanded(true)}
              >
                Show more
              </button>
            ) : null}
            <Link
              href={link}
              aria-label="Open post"
              className="text-fg-muted sr-only min-h-11 content-center text-xs hover:underline focus:not-sr-only"
            >
              Open post
            </Link>
          </div>
        ) : null}
        <div className="text-fg-muted flex flex-wrap gap-2 text-xs">
          {root.pinned ? <span>Pinned</span> : null}
          {root.locked ? <span>Locked</span> : null}
          {root.clientVisible ? <span>Client visible</span> : null}
          {root.updatedAt > root.createdAt ? <span>Updated</span> : null}
        </div>
        <div className="text-fg-muted flex flex-wrap items-center gap-2 text-sm">
          {root.postCount > 0 ? (
            <Link
              href={link}
              className="min-h-11 content-center hover:underline"
            >
              ↩ {root.postCount} {root.postCount === 1 ? 'reply' : 'replies'}
              {root.lastReplyAt ? (
                <>
                  {' '}
                  · last reply <Timestamp value={root.lastReplyAt} />
                </>
              ) : null}
            </Link>
          ) : null}
          {!root.locked && !full ? (
            <button
              type="button"
              className="min-h-11 px-1 hover:underline"
              onClick={onReply}
            >
              ↩ Reply
            </button>
          ) : root.locked ? (
            <p role="status" className="py-2 text-xs">
              Replies are turned off for this post.
            </p>
          ) : null}
        </div>
      </div>
    </article>
  )
}

export function PostFeed({
  initial,
  ...scope
}: Scope & { initial: DiscussionList }) {
  const [page, setPage] = useState(initial)
  const [composer, setComposer] = useState<'root' | Discussion | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [highlight, setHighlight] = useState<string | null>(null)
  const members = useMemo(
    () =>
      Object.entries(scope.labels).map(([userId, label]) => ({
        userId,
        label,
      })),
    [scope.labels]
  )
  const actionsAnchor = useRef<HTMLSpanElement>(null)
  useActionCommands({ 'posts.new': () => setComposer('root') })
  usePublishPhoneActions(NEW_POST_ACTIONS, { anchor: actionsAnchor })
  const refresh = useCallback(
    async (targetId?: string) => {
      // Reload the visible page range so focus refresh preserves loaded items.
      let after: string | undefined
      let rows: Discussion[] = []
      let latest: DiscussionList | null = null
      do {
        const result = await request<DiscussionList>(
          `${path(scope.projectId)}${after ? `?startingAfter=${encodeURIComponent(after)}` : ''}`
        )
        if (result.error || !result.data) {
          setError('Posts could not be loaded.')
          return
        }
        latest = result.data
        rows = [...rows, ...latest.data]
        after = latest.data.at(-1)?.id
      } while (
        latest.has_more &&
        (rows.length < page.data.length ||
          (targetId && !rows.some((row) => row.id === targetId))) &&
        after
      )
      if (latest) {
        setPage({ ...latest, data: rows })
        setError('')
      }
    },
    [scope.projectId, page.data.length]
  )
  useForegroundRefresh(
    useCallback(() => {
      void refresh()
    }, [refresh])
  )
  async function loadMore() {
    if (loading) return
    setLoading(true)
    try {
      const result = await request<DiscussionList>(
        `${path(scope.projectId)}?startingAfter=${encodeURIComponent(page.data.at(-1)?.id ?? '')}`
      )
      if (result.error || !result.data) setError('Posts could not be loaded.')
      else
        setPage({
          ...result.data,
          data: [
            ...page.data,
            ...result.data.data.filter(
              (row) => !page.data.some((old) => old.id === row.id)
            ),
          ],
        })
    } catch {
      setError('Posts could not be loaded.')
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    if (!highlight) return
    const element = document.getElementById(`post-${highlight}`)
    element?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    element?.classList.add('bg-muted')
    const timer = setTimeout(() => {
      element?.classList.remove('bg-muted')
      setHighlight(null)
    }, 2500)
    return () => clearTimeout(timer)
  }, [highlight, page])
  return (
    <div className="mx-auto w-full max-w-3xl pb-28">
      <PhoneActionsAnchor ref={actionsAnchor} />
      <PageHeader
        className="mb-4"
        actions={
          <Button
            className="hidden min-h-11 sm:inline-flex"
            onClick={() => setComposer('root')}
          >
            New post
          </Button>
        }
      >
        <PageTitle>Posts</PageTitle>
      </PageHeader>
      {page.data.length ? (
        page.data.map((root) => (
          <PostRow
            key={root.id}
            root={root}
            scope={scope}
            refresh={refresh}
            onReply={() => setComposer(root)}
          />
        ))
      ) : (
        <div className="text-fg-muted py-10">
          <p>No posts yet.</p>
          <p className="mt-1 text-sm">Share something with your team.</p>
        </div>
      )}
      {error ? <p role="alert">{error}</p> : null}
      {page.has_more ? (
        <Button variant="ghost" loading={loading} onClick={loadMore}>
          Load more
        </Button>
      ) : null}
      {composer ? (
        <PostComposer
          key={`${scope.orgId}:${scope.userId}:${scope.projectId}`}
          {...scope}
          members={members}
          {...(composer !== 'root'
            ? {
                parent: {
                  id: composer.id,
                  author: actor(composer, scope.labels).label,
                  body: stripMentionTokens(composer.body),
                },
              }
            : {})}
          onClose={() => setComposer(null)}
          onSuccess={async (id) => {
            await refresh(composer === 'root' ? id : undefined)
            if (composer === 'root') setHighlight(id)
          }}
        />
      ) : null}
    </div>
  )
}

export function PostThread({
  root,
  initialReplies,
  ...scope
}: Scope & { root: Discussion; initialReplies: DiscussionPostList }) {
  const router = useRouter()
  const [page, setPage] = useState(initialReplies)
  const [compose, setCompose] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const resolve = useMemo(() => createReferenceResolver(), [])
  const members = useMemo(
    () =>
      Object.entries(scope.labels).map(([userId, label]) => ({
        userId,
        label,
      })),
    [scope.labels]
  )
  const actionsAnchor = useRef<HTMLSpanElement>(null)
  usePublishPhoneActions(NO_ACTIONS, { anchor: actionsAnchor })
  const refresh = useCallback(async () => {
    let after: string | undefined
    let rows: DiscussionPost[] = []
    let latest: DiscussionPostList | null = null
    do {
      const result = await request<DiscussionPostList>(
        `${path(scope.projectId)}/${encodeURIComponent(root.id)}/posts${after ? `?startingAfter=${encodeURIComponent(after)}` : ''}`
      )
      if (result.error || !result.data) {
        setError('Replies could not be loaded.')
        return
      }
      latest = result.data
      rows = [...rows, ...latest.data]
      after = latest.data.at(-1)?.id
    } while (latest.has_more && rows.length < page.data.length && after)
    if (latest) setPage({ ...latest, data: rows })
    router.refresh()
  }, [router, scope.projectId, root.id, page.data.length])
  useForegroundRefresh(
    useCallback(() => {
      void refresh()
    }, [refresh])
  )
  async function loadMore() {
    if (loading) return
    setLoading(true)
    try {
      const result = await request<DiscussionPostList>(
        `${path(scope.projectId)}/${encodeURIComponent(root.id)}/posts?startingAfter=${encodeURIComponent(page.data.at(-1)?.id ?? '')}`
      )
      if (result.error || !result.data) setError('Replies could not be loaded.')
      else
        setPage({
          ...result.data,
          data: [
            ...page.data,
            ...result.data.data.filter(
              (row) => !page.data.some((old) => old.id === row.id)
            ),
          ],
        })
    } catch {
      setError('Replies could not be loaded.')
    } finally {
      setLoading(false)
    }
  }
  return (
    <div
      className="mx-auto w-full max-w-3xl pb-32"
      aria-label={getPostDisplayTitle(root)}
    >
      <PhoneActionsAnchor ref={actionsAnchor} />
      <RecordDetail.Header
        className="mb-4"
        title={getPostDisplayTitle(root)}
        back={{
          href: `/projects/${encodeURIComponent(scope.projectId)}/posts`,
          label: 'Posts',
        }}
      />
      <PostRow
        root={root}
        scope={scope}
        full
        onReply={() => setCompose(true)}
        refresh={refresh}
        onDeleted={() => {
          router.push(`/projects/${encodeURIComponent(scope.projectId)}/posts`)
          router.refresh()
        }}
      />
      <section aria-label="Replies" className="border-line ml-4 border-l pl-3">
        {page.data.map((reply) => (
          <article key={reply.id} className="border-line border-b py-4">
            <Author
              item={reply}
              labels={scope.labels}
              avatars={scope.avatars}
            />
            <div className="pl-12">
              <PostReplyBody
                post={mapDiscussionPost(reply, scope.labels)}
                resolve={resolve}
              />
              <ReactionBar
                subjectType="discussion_post"
                subjectId={reply.id}
                reactions={reply.reactions}
                userLabels={scope.labels}
                currentUserId={scope.userId}
              />
            </div>
          </article>
        ))}
      </section>
      {page.has_more ? (
        <Button variant="ghost" loading={loading} onClick={loadMore}>
          Load more replies
        </Button>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
      <div className="bg-background border-line sticky bottom-[calc(var(--projects-mobile-fab-bottom)+0.5rem)] mt-4 border-t py-3 sm:bottom-0">
        {root.locked ? (
          <p role="status" className="text-fg-muted text-sm">
            Replies are turned off for this post.
          </p>
        ) : (
          <Button
            variant="secondary"
            className="min-h-11 w-full justify-start"
            onClick={() => setCompose(true)}
          >
            Reply…
          </Button>
        )}
      </div>
      {compose ? (
        <PostComposer
          key={`${scope.orgId}:${scope.userId}:${scope.projectId}`}
          {...scope}
          members={members}
          parent={{
            id: root.id,
            author: actor(root, scope.labels).label,
            body: stripMentionTokens(root.body),
          }}
          onClose={() => setCompose(false)}
          onSuccess={refresh}
        />
      ) : null}
    </div>
  )
}

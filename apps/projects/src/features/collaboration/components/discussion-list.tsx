import Link from 'next/link'

import { StatusDot } from '@/design-system/data/status-dot'
import { ClientVisibleBadge } from './client-visible-badge'
import type { UiDiscussion } from '@/types/collaboration'

export function DiscussionList({
  discussions,
  hrefBase,
}: {
  discussions: readonly UiDiscussion[]
  hrefBase: string
}) {
  if (discussions.length === 0) {
    return (
      <p className="text-fg-muted py-12 text-center text-[12.5px]">
        No discussions yet
      </p>
    )
  }

  return (
    <ul data-slot="discussion-list" className="flex flex-col gap-2">
      {discussions.map((discussion) => (
        <li
          key={discussion.id}
          className="border-line rounded-[10px] border px-4 py-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`${hrefBase.replace(/\/+$/, '')}/${encodeURIComponent(discussion.id)}`}
              className="focus-visible:outline-info text-fg rounded-sm text-[12.5px] font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {discussion.title}
            </Link>
            {discussion.pinned ? (
              <StatusDot tone="info">Pinned</StatusDot>
            ) : null}
            {discussion.locked ? (
              <StatusDot tone="neutral">Locked</StatusDot>
            ) : null}
            <ClientVisibleBadge clientVisible={discussion.clientVisible} />
          </div>
          <div className="text-fg-muted mt-2 flex flex-wrap gap-3 text-[11.5px]">
            <span>
              {discussion.postCount}{' '}
              {discussion.postCount === 1 ? 'post' : 'posts'}
            </span>
          </div>
        </li>
      ))}
    </ul>
  )
}

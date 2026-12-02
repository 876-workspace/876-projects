import Link from 'next/link'

import { formatDay } from '@/features/finance/format-money'
import type { ProjectNotification } from '@/features/automation/types'

import { Badge } from '@/design-system/primitives/badge'

export type ProjectsNotificationListProps = {
  notifications: readonly ProjectNotification[]
  /** Maps a notification subject type to the base href its subject links to. */
  hrefFor: Record<string, string>
}

function subjectHref(
  hrefFor: Record<string, string>,
  subjectType: string,
  subjectId: string
): string | null {
  const base = hrefFor[subjectType]
  if (!base) return null
  return `${base.replace(/\/$/, '')}/${encodeURIComponent(subjectId)}`
}

/** Projects-owned notification feed: quiet rows, unread dot + tint. */
export function ProjectsNotificationList({
  notifications,
  hrefFor,
}: ProjectsNotificationListProps) {
  if (notifications.length === 0) {
    return (
      <p
        data-slot="notification-list-empty"
        className="text-fg-muted text-small py-12 text-center"
      >
        No notifications yet
      </p>
    )
  }

  return (
    <ul data-slot="notification-list" className="flex flex-col">
      {notifications.map((notification) => {
        const href =
          notification.href ??
          subjectHref(hrefFor, notification.subjectType, notification.subjectId)
        return (
          <li
            key={notification.id}
            data-slot="notification-list-item"
            data-read={notification.read ? 'true' : 'false'}
            className={
              notification.read
                ? 'border-line border-b py-3'
                : 'border-line bg-data-soft/40 -mx-2 border-b px-2 py-3'
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              {href ? (
                <Link
                  href={href}
                  className={
                    notification.read
                      ? 'text-fg-muted focus-visible:outline-info text-small rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2'
                      : 'text-fg focus-visible:outline-info text-small rounded-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2'
                  }
                >
                  {notification.title}
                </Link>
              ) : (
                <span
                  className={
                    notification.read
                      ? 'text-fg-muted text-small'
                      : 'text-fg text-small font-medium'
                  }
                >
                  {notification.title}
                </span>
              )}
              <span className="flex items-center gap-2">
                {notification.read ? null : (
                  <Badge variant="dot" tone="info">
                    Unread
                  </Badge>
                )}
                <span className="text-fg-muted text-caption whitespace-nowrap">
                  {formatDay(notification.createdAt)}
                </span>
              </span>
            </div>
            {notification.body ? (
              <p
                className={
                  notification.read
                    ? 'text-fg-muted text-caption mt-1'
                    : 'text-fg text-caption mt-1'
                }
              >
                {notification.body}
              </p>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}

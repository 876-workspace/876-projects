import Link from 'next/link'

import { formatDay } from '@876/projects-ui/finance/format-money'
import type { ProjectNotification } from '@876/projects-ui/automation/types'

import { StatusDot } from '@/design-system/data/status-dot'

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
        className="text-fg-muted py-12 text-center text-[12.5px]"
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
                : 'border-line bg-info-soft/40 -mx-2 border-b px-2 py-3'
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              {href ? (
                <Link
                  href={href}
                  className={
                    notification.read
                      ? 'text-fg-muted focus-visible:outline-info rounded-sm text-[12.5px] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2'
                      : 'text-fg focus-visible:outline-info rounded-sm text-[12.5px] font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2'
                  }
                >
                  {notification.title}
                </Link>
              ) : (
                <span
                  className={
                    notification.read
                      ? 'text-fg-muted text-[12.5px]'
                      : 'text-fg text-[12.5px] font-medium'
                  }
                >
                  {notification.title}
                </span>
              )}
              <span className="flex items-center gap-2">
                {notification.read ? null : (
                  <StatusDot tone="info">Unread</StatusDot>
                )}
                <span className="text-fg-muted text-[11.5px] whitespace-nowrap">
                  {formatDay(notification.createdAt)}
                </span>
              </span>
            </div>
            {notification.body ? (
              <p
                className={
                  notification.read
                    ? 'text-fg-muted mt-1 text-[11.5px]'
                    : 'text-fg mt-1 text-[11.5px]'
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

'use client'

import type { ProjectNotification } from '@/features/automation/types'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useState } from 'react'

import { notificationsClient } from '@/lib/client'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { ProjectsNotificationList } from './notification-list.js'

type Props = {
  initial: readonly ProjectNotification[]
  hrefFor: Record<string, string>
}

export function NotificationsManager({ initial, hrefFor }: Props) {
  const [notifications, setNotifications] =
    useState<readonly ProjectNotification[]>(initial)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [error, setError] = useState<ClientAppError | null>(null)

  const unread = notifications.filter((notification) => !notification.read)

  async function markRead(id: string) {
    if (pendingId) return
    setPendingId(id)
    setError(null)
    const result = await notificationsClient.markRead(id)
    setPendingId(null)
    if (result.error || !result.data) {
      setError({
        code: result.error?.code ?? 'projects/notification-update-failed',
        message:
          result.error?.message ?? 'The notification could not be updated.',
      })
      return
    }
    setNotifications((current) =>
      current.map((notification) =>
        notification.id === id ? { ...notification, read: true } : notification
      )
    )
  }

  async function markAllRead() {
    if (pendingId) return
    for (const notification of unread) {
      await markRead(notification.id)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {error ? (
        <ProjectsNotice
          title="Notification not updated"
          description={error.message}
        />
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-fg-muted text-small">
          {unread.length === 0
            ? 'All caught up'
            : `${unread.length} unread notification${unread.length === 1 ? '' : 's'}`}
        </p>
        {unread.length > 0 ? (
          <ProjectsButton
            type="button"
            variant="secondary"
            size="sm"
            disabled={pendingId !== null}
            onClick={() => void markAllRead()}
          >
            Mark all as read
          </ProjectsButton>
        ) : null}
      </div>
      <ProjectsCard>
        <ProjectsNotificationList
          notifications={notifications}
          hrefFor={hrefFor}
        />
      </ProjectsCard>
      {unread.length > 0 ? (
        <section
          aria-label="Mark notifications read"
          className="flex flex-col gap-2"
        >
          {unread.map((notification) => (
            <div
              key={notification.id}
              className="flex flex-wrap items-center gap-2"
            >
              <span className="text-fg-muted text-caption min-w-0 flex-1 truncate">
                {notification.title}
              </span>
              <ProjectsButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={pendingId === notification.id}
                onClick={() => void markRead(notification.id)}
              >
                Mark &ldquo;{notification.title}&rdquo; as read
              </ProjectsButton>
            </div>
          ))}
        </section>
      ) : null}
    </div>
  )
}

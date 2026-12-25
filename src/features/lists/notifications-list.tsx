'use client'

import { useMemo, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import type { NotificationListRow } from '@876/projects/contracts'

import { useActionCommands } from '@/design-system/adaptive/actions/action-commands'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { formatDate } from '@/features/projects/format-date'
import { notificationsClient } from '@/lib/client/notifications'
import type { ServedRows } from '@/lib/views/view-list-request'

import { choiceLabel, DateCell, RecordName, StatusCell } from './list-cells'
import { useListContext } from './list-context'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'

const RESOURCE = 'projects.notifications'
const MARK_ALL = 'notifications.mark-all-read'
const PAGE = 100

const ACTIONS: PageAction[] = [
  {
    id: MARK_ALL,
    kind: 'command',
    command: MARK_ALL,
    label: 'Mark all as read',
    placement: 'secondary',
  },
]

const isUnread = ({ readAt }: NotificationListRow) => readAt === null

const SUBJECT_PATHS: Readonly<Record<string, string>> = {
  'work-item': '/issues',
  goal: '/goals',
  project: '/projects',
  event: '/calendar/events',
}

/** Where the notification leads; some name a record without a page. */
function notificationHref({
  href,
  subjectType,
  subjectId,
}: NotificationListRow): string | undefined {
  if (href) return href
  const path =
    subjectType && Object.hasOwn(SUBJECT_PATHS, subjectType)
      ? SUBJECT_PATHS[subjectType]
      : null
  return path && subjectId
    ? `${path}/${encodeURIComponent(subjectId)}`
    : undefined
}

const definition: ListDefinition<NotificationListRow> = {
  copy: {
    section: 'Notifications',
    noun: 'notifications',
    empty: { title: 'No notifications yet' },
    noResults: { title: 'No notifications match' },
    error: { title: 'Notifications could not be loaded' },
  },
  searchPlaceholder: 'Search notifications…',
  href: notificationHref,
  columns: () => ({
    notification: {
      cell: (row) => (
        <span className={isUnread(row) ? 'font-medium' : undefined}>
          <RecordName name={row.title} href={notificationHref(row)} />
        </span>
      ),
    },
    kind: {
      cell: ({ kind }) => choiceLabel(RESOURCE, 'kind', kind),
      cellClassName: 'text-fg-muted',
    },
    status: {
      cell: (row) =>
        isUnread(row) ? (
          <StatusCell label="Unread" tone="info" />
        ) : (
          <span className="text-fg-muted">Read</span>
        ),
    },
    created: {
      cell: ({ createdAt }) => <DateCell value={createdAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
  }),
  phoneRow: () => ({
    label: ({ title }) => `Open ${title}`,
    primary: ({ title }) => title,
    secondary: (row) => [
      isUnread(row) ? 'Unread' : null,
      choiceLabel(RESOURCE, 'kind', row.kind),
    ],
    meta: ({ createdAt }) => formatDate(createdAt),
  }),
  groupValue: (row, field) =>
    field === 'status'
      ? isUnread(row)
        ? 'unread'
        : 'read'
      : field === 'kind'
        ? row.kind
        : null,
}

/** Marks them read; says how many it could not, and why. */
async function markRead(rows: readonly { id: string }[]): Promise<boolean> {
  const results = await Promise.all(
    rows.map(({ id }) => notificationsClient.markRead(id))
  )
  const failed = results.filter(({ error }) => error)
  if (failed.length === 0) return true
  toast.error(
    rows.length === 1
      ? 'The notification was not marked as read'
      : `${failed.length} of ${rows.length} notifications were not marked as read`,
    { description: failed[0]!.error!.message }
  )
  return false
}

export function NotificationsList({
  served,
}: {
  served: ServedRows<ListPage<NotificationListRow>>
}) {
  const router = useRouter()
  const { api } = useListContext()
  const markingAll = useRef(false)

  async function markAllRead() {
    if (markingAll.current) return
    markingAll.current = true
    for (;;) {
      // Each page read leaves the view, so the next one is always the first.
      const page = await api.list<ListPage<NotificationListRow>>({
        view: 'system:unread',
        limit: PAGE,
      })
      if (page.error) {
        toast.error('Notifications could not be loaded', {
          description: page.error.message,
        })
        break
      }
      if (page.data.data.length === 0 || !(await markRead(page.data.data)))
        break
    }
    markingAll.current = false
    router.refresh()
  }
  useActionCommands({ [MARK_ALL]: () => void markAllRead() })

  const withActions = useMemo<ListDefinition<NotificationListRow>>(() => {
    const read = async (rows: NotificationListRow[]) => {
      await markRead(rows)
      router.refresh()
    }
    return {
      ...definition,
      rowActions: (row) =>
        isUnread(row)
          ? [{ label: 'Mark as read', onSelect: () => void read([row]) }]
          : [],
      bulkActions: [
        {
          id: 'notifications.mark-read',
          label: 'Mark as read',
          eligible: isUnread,
          async onSelect(rows, clear) {
            await read(rows)
            clear()
          },
        },
      ],
    }
  }, [router])
  return (
    <ListSection definition={withActions} served={served} actions={ACTIONS} />
  )
}

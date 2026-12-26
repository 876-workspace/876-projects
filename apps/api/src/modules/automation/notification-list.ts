import type { NotificationListRow } from '@876/projects/contracts'
import { notificationViews } from '@876/projects/views'

import { prisma } from '../../db/index.js'
import {
  dateColumn,
  derivedCondition,
  derivedCounts,
  searchColumns,
} from '../../platform/views/list-condition.js'
import {
  resourceListHandlers,
  type ListRequest,
} from '../list-views/resource-list.js'
import { getRequestProjectAccessScope } from '../software/project-access.js'
import { notificationVisibleInScope } from './notification-scope.js'
import { inboxWhere } from './automation.repository.js'
import { presentNotifications } from './automation.service.js'

const STATUSES = {
  unread: { readAt: null },
  read: { readAt: { not: null } },
}

/** The caller's own Inbox, without items about records hidden from them. */
async function visible(request: ListRequest) {
  const { tenantId, organizationId, res, viewer } = request
  // Without a person there is nobody whose notifications these could be.
  const own = { tenantId, userId: viewer.userId ?? '', ...inboxWhere() }
  const scope = getRequestProjectAccessScope(res)
  if (!scope || scope.unrestricted) return own
  const rows = await prisma.notification.findMany({
    where: own,
    select: { id: true, subjectType: true, subjectId: true },
  })
  const shown = await notificationVisibleInScope(organizationId, scope, rows)
  return {
    ...own,
    id: { in: rows.filter((_, index) => shown.has(index)).map(({ id }) => id) },
  }
}

export const notificationList = resourceListHandlers<
  object,
  NotificationListRow
>({
  resource: notificationViews,
  model: () => prisma.notification,
  where: async (request, { q }) => ({
    data: { AND: [await visible(request), searchColumns(q, 'title')] },
    error: null,
  }),
  fieldMap: () => ({
    title: { path: 'title', type: 'text' },
    status: derivedCondition(STATUSES),
    kind: { path: 'kind' },
    createdAt: dateColumn('createdAt'),
  }),
  sortMap: { createdAt: 'createdAt' },
  groups: {
    status: derivedCounts(STATUSES, (where) =>
      prisma.notification.count({ where })
    ),
    kind: 'kind',
  },
  items: async ({ tenantId }, ids) =>
    presentNotifications(
      tenantId,
      await prisma.notification.findMany({
        where: { tenantId, id: { in: ids } },
      })
    ),
})

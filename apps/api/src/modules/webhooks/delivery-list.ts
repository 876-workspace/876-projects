import type { WebhookDeliveryListRow } from '@876/projects/contracts'
import { webhookDeliveryViews } from '@876/projects/views'

import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import {
  dateColumn,
  derivedCondition,
  derivedCounts,
  searchColumns,
} from '../../platform/views/list-condition.js'
import {
  resourceListHandlers,
  scopeIdSchema,
} from '../list-views/resource-list.js'
import { serializeWebhookDelivery } from './webhooks.serializers.js'

/** A delivery waiting for a retry is still pending to the person reading. */
const STATUSES = {
  pending: { status: { in: ['pending', 'scheduled'] } },
  succeeded: { status: { in: ['delivered', 'succeeded'] } },
  failed: { status: 'failed' },
}

/** The deliveries of one endpoint; the request must name it. */
export const webhookDeliveryList = resourceListHandlers<
  { endpoint?: string },
  WebhookDeliveryListRow
>({
  resource: webhookDeliveryViews,
  long: true,
  scope: { endpoint: scopeIdSchema },
  model: () => prisma.webhookDelivery,
  async where({ tenantId }, { endpoint, q }) {
    const found = endpoint
      ? await prisma.webhookEndpoint.findFirst({
          where: { tenantId, id: endpoint },
          select: { id: true },
        })
      : null
    if (!found)
      return {
        data: null,
        error: getError('projects/webhook-endpoint-not-found'),
      }
    return {
      data: {
        AND: [
          { tenantId, endpointId: found.id },
          searchColumns(q, 'eventType', 'errorCode'),
        ],
      },
      error: null,
    }
  },
  fieldMap: () => ({
    event: { path: 'eventType', type: 'text' },
    status: derivedCondition(STATUSES),
    attempt: { path: 'attempt', type: 'number' },
    createdAt: dateColumn('createdAt'),
  }),
  sortMap: { createdAt: 'createdAt' },
  groups: {
    status: derivedCounts(STATUSES, (where) =>
      prisma.webhookDelivery.count({ where })
    ),
  },
  async items({ tenantId }, ids) {
    const rows = await prisma.webhookDelivery.findMany({
      where: { tenantId, id: { in: ids } },
    })
    return rows.map((row) => ({
      ...serializeWebhookDelivery(row),
      eventType: row.eventType,
    })) as WebhookDeliveryListRow[]
  },
})

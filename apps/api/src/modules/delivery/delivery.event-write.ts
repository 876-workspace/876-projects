import {
  deliveryEventActorTypeSchema,
  deliveryEventSchema,
  deliveryEventSubjectTypeSchema,
  deliveryEventTypeSchema,
  type DeliveryEvent,
} from '@876/projects/contracts'
import { z } from 'zod'
import type { Prisma } from '../../db/generated/prisma/client.js'

import { getLogger } from '../../platform/logger.js'
import { generateId } from '../../platform/ids.js'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import * as eventRepository from './delivery.event-repository.js'
import * as deliveryRepository from './delivery.repository.js'
import type { ServiceResult } from './delivery.service.js'

const log = getLogger('delivery-events')

const recordDeliveryEventSchema = z.strictObject({
  projectId: z.string().trim().min(1),
  issueId: z.string().trim().min(1),
  runId: z.string().trim().min(1),
  subjectType: deliveryEventSubjectTypeSchema,
  subjectId: z.string().trim().min(1),
  stepId: z.string().trim().min(1).nullable().optional(),
  briefId: z.string().trim().min(1).nullable().optional(),
  executionId: z.string().trim().min(1).nullable().optional(),
  reportId: z.string().trim().min(1).nullable().optional(),
  eventType: deliveryEventTypeSchema,
  actorType: deliveryEventActorTypeSchema,
  actorUserId: z.string().trim().min(1).nullable().optional(),
  actorExecutionId: z.string().trim().min(1).nullable().optional(),
  metadata: z.record(z.string(), z.json()).nullable().optional(),
  occurredAt: z.number().int().nonnegative().optional(),
})

export type RecordDeliveryEventInput = z.infer<typeof recordDeliveryEventSchema>

export function serializeDeliveryEvent(
  row: eventRepository.DeliveryEventRow
): DeliveryEvent {
  return deliveryEventSchema.parse({
    ...row,
    object: 'projects.delivery-event',
    metadata: (row.metadata ?? null) as Record<string, unknown> | null,
    occurredAt: fromDbUnixSeconds(row.occurredAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
  })
}

export async function recordDeliveryEvent(
  tenantId: string,
  input: RecordDeliveryEventInput,
  tx?: Prisma.TransactionClient
): Promise<ServiceResult<DeliveryEvent>> {
  const body = recordDeliveryEventSchema.parse(input)
  const timestamp = toDbUnixSeconds(body.occurredAt ?? nowUnixSeconds())
  const event = {
    id: generateId('deliveryEvent'),
    tenantId,
    projectId: body.projectId,
    issueId: body.issueId,
    runId: body.runId,
    subjectType: body.subjectType,
    subjectId: body.subjectId,
    stepId: body.stepId ?? null,
    briefId: body.briefId ?? null,
    executionId: body.executionId ?? null,
    reportId: body.reportId ?? null,
    eventType: body.eventType,
    actorType: body.actorType,
    actorUserId: body.actorUserId ?? null,
    actorExecutionId: body.actorExecutionId ?? null,
    metadata: body.metadata ?? null,
    occurredAt: timestamp,
    createdAt: timestamp,
  }
  const row = tx
    ? await eventRepository.createDeliveryEvent(event, tx)
    : await eventRepository.createDeliveryEvent(event)
  const actorExecutionId = body.actorExecutionId ?? body.executionId
  if (actorExecutionId && !tx) {
    try {
      await deliveryRepository.touchExecutionActivity(
        tenantId,
        actorExecutionId,
        timestamp
      )
    } catch (error) {
      log.warn(
        { executionId: actorExecutionId, error },
        'delivery activity was recorded but execution presence could not be refreshed'
      )
    }
  }
  return { data: serializeDeliveryEvent(row), error: null }
}

export function resolveEventActor(input: {
  acceptedByUserId?: string | null
  acceptedByExecutionId?: string | null
  executionId?: string | null
}): {
  actorType: 'user' | 'execution' | 'system'
  actorUserId: string | null
  actorExecutionId: string | null
} {
  if (input.acceptedByUserId)
    return {
      actorType: 'user',
      actorUserId: input.acceptedByUserId,
      actorExecutionId: null,
    }
  if (input.acceptedByExecutionId)
    return {
      actorType: 'execution',
      actorUserId: null,
      actorExecutionId: input.acceptedByExecutionId,
    }
  if (input.executionId)
    return {
      actorType: 'execution',
      actorUserId: null,
      actorExecutionId: input.executionId,
    }
  return { actorType: 'system', actorUserId: null, actorExecutionId: null }
}

export async function emitDeliveryEvent(
  tenantId: string,
  input: RecordDeliveryEventInput
): Promise<void> {
  try {
    await recordDeliveryEvent(tenantId, input)
  } catch (error) {
    log.error(
      { eventType: input.eventType, runId: input.runId, error },
      'delivery event write failed after a committed mutation'
    )
  }
}

import { z } from 'zod'

import {
  activeDeliveryScopeKindSchema,
  activeDeliveryScopeListSchema,
  activeDeliveryScopeSchema,
} from '@876/projects/contracts'

export const activeDeliveryScopeStreamSnapshotSchema = z.strictObject({
  type: z.literal('snapshot'),
  serverTime: z.number().int().nonnegative(),
  data: activeDeliveryScopeListSchema.shape.data,
})

export const activeDeliveryScopeStreamUpsertSchema = z.strictObject({
  type: z.literal('upsert'),
  serverTime: z.number().int().nonnegative(),
  scope: activeDeliveryScopeSchema,
})

export const activeDeliveryScopeStreamRemoveSchema = z.strictObject({
  type: z.literal('remove'),
  serverTime: z.number().int().nonnegative(),
  key: z.string().min(1),
})

export const activeDeliveryScopeStreamDegradedSchema = z.strictObject({
  type: z.literal('degraded'),
  serverTime: z.number().int().nonnegative(),
})

export const activeDeliveryScopeStreamEventSchema = z.discriminatedUnion(
  'type',
  [
    activeDeliveryScopeStreamSnapshotSchema,
    activeDeliveryScopeStreamUpsertSchema,
    activeDeliveryScopeStreamRemoveSchema,
    activeDeliveryScopeStreamDegradedSchema,
  ]
)

export type ActiveDeliveryScope = z.infer<typeof activeDeliveryScopeSchema>
export type ActiveDeliveryScopeList = z.infer<
  typeof activeDeliveryScopeListSchema
>
export type ActiveDeliveryScopeKind = z.infer<
  typeof activeDeliveryScopeKindSchema
>
export type ActiveDeliveryScopeStreamEvent = z.infer<
  typeof activeDeliveryScopeStreamEventSchema
>

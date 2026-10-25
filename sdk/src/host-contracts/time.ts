/** Projects-owned time boundary. Preserve the hosted provider's existing wire values. */
import { z } from 'zod'
import type { Result } from '../types.js'

export const entriesListFilterProjectionSchema = z.object({
  workerId: z.union([z.undefined(), z.string()]).optional(),
  from: z.union([z.undefined(), z.string()]).optional(),
  to: z.union([z.undefined(), z.string()]).optional(),
  contextService: z.union([z.undefined(), z.string()]).optional(),
  contextResource: z.union([z.undefined(), z.string()]).optional(),
  contextId: z.union([z.undefined(), z.string()]).optional(),
  parentContextId: z.union([z.undefined(), z.string()]).optional(),
  timesheetId: z.union([z.undefined(), z.string()]).optional(),
  approvalStatus: z
    .union([
      z.undefined(),
      z.literal('draft'),
      z.literal('submitted'),
      z.literal('approved'),
      z.literal('rejected'),
    ])
    .optional(),
  running: z
    .union([z.undefined(), z.literal(false), z.literal(true)])
    .optional(),
  limit: z.union([z.undefined(), z.number()]).optional(),
  startingAfter: z.union([z.undefined(), z.string()]).optional(),
  endingBefore: z.union([z.undefined(), z.string()]).optional(),
})

export const entriesListDataDataItemProjectionSchema = z.object({
  object: z.literal('time-entry'),
  id: z.string(),
  organizationId: z.string(),
  workerId: z.string(),
  workDate: z.string(),
  startedAt: z.union([z.null(), z.number()]),
  endedAt: z.union([z.null(), z.number()]),
  durationMinutes: z.union([z.null(), z.number()]),
  source: z.union([
    z.literal('manual'),
    z.literal('timer'),
    z.literal('weekly-timesheet'),
    z.literal('import'),
    z.literal('api'),
    z.literal('integration'),
  ]),
  note: z.union([z.null(), z.string()]),
  contextService: z.union([z.null(), z.string()]),
  contextResource: z.union([z.null(), z.string()]),
  contextId: z.union([z.null(), z.string()]),
  parentContextResource: z.union([z.null(), z.string()]),
  parentContextId: z.union([z.null(), z.string()]),
  approvalStatus: z.union([
    z.literal('draft'),
    z.literal('submitted'),
    z.literal('approved'),
    z.literal('rejected'),
  ]),
  timesheetId: z.union([z.null(), z.string()]),
  createdBy: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
})

export const entriesListDataProjectionSchema = z.object({
  object: z.literal('list'),
  data: z.array(entriesListDataDataItemProjectionSchema),
  hasMore: z.boolean(),
  url: z.string(),
})

export const entriesListArgsSchema = z.tuple([
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    entriesListFilterProjectionSchema.optional()
  ),
])

export const entriesListDataSchema = entriesListDataProjectionSchema

export const entriesRetrieveArgsSchema = z.tuple([z.string(), z.string()])

export const entriesRetrieveDataSchema = entriesListDataDataItemProjectionSchema

export const entriesCreateInputProjectionSchema = z.object({
  workerId: z.union([z.undefined(), z.string()]).optional(),
  workDate: z.union([z.undefined(), z.string()]).optional(),
  startedAt: z.union([z.undefined(), z.number()]).optional(),
  endedAt: z.union([z.undefined(), z.number()]).optional(),
  durationMinutes: z.union([z.undefined(), z.number()]).optional(),
  source: z
    .union([
      z.undefined(),
      z.literal('manual'),
      z.literal('timer'),
      z.literal('weekly-timesheet'),
      z.literal('import'),
      z.literal('api'),
      z.literal('integration'),
    ])
    .optional(),
  note: z.union([z.undefined(), z.null(), z.string()]).optional(),
  contextService: z.union([z.undefined(), z.string()]).optional(),
  contextResource: z.union([z.undefined(), z.string()]).optional(),
  contextId: z.union([z.undefined(), z.string()]).optional(),
  parentContextResource: z.union([z.undefined(), z.string()]).optional(),
  parentContextId: z.union([z.undefined(), z.string()]).optional(),
})

export const entriesCreateArgsSchema = z.tuple([
  z.string(),
  entriesCreateInputProjectionSchema,
])

export const entriesCreateDataSchema = entriesListDataDataItemProjectionSchema

export const entriesUpdateInputProjectionSchema = z.object({
  workDate: z.union([z.undefined(), z.string()]).optional(),
  startedAt: z.union([z.undefined(), z.null(), z.number()]).optional(),
  endedAt: z.union([z.undefined(), z.null(), z.number()]).optional(),
  durationMinutes: z.union([z.undefined(), z.null(), z.number()]).optional(),
  note: z.union([z.undefined(), z.null(), z.string()]).optional(),
  contextService: z.union([z.undefined(), z.null(), z.string()]).optional(),
  contextResource: z.union([z.undefined(), z.null(), z.string()]).optional(),
  contextId: z.union([z.undefined(), z.null(), z.string()]).optional(),
  parentContextResource: z
    .union([z.undefined(), z.null(), z.string()])
    .optional(),
  parentContextId: z.union([z.undefined(), z.null(), z.string()]).optional(),
})

export const entriesUpdateArgsSchema = z.tuple([
  z.string(),
  z.string(),
  entriesUpdateInputProjectionSchema,
])

export const entriesUpdateDataSchema = entriesListDataDataItemProjectionSchema

export const entriesDeleteInputProjectionSchema = z.object({
  deletionReason: z.union([z.undefined(), z.string()]).optional(),
})

export const entriesDeleteDataProjectionSchema = z.object({
  object: z.literal('time-entry'),
  id: z.string(),
  deleted: z.literal(true),
})

export const entriesDeleteArgsSchema = z.tuple([
  z.string(),
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    entriesDeleteInputProjectionSchema.optional()
  ),
])

export const entriesDeleteDataSchema = entriesDeleteDataProjectionSchema

export const timersRetrieveInputProjectionSchema = z.object({
  workerId: z.union([z.undefined(), z.string()]).optional(),
})

export const timersRetrieveArgsSchema = z.tuple([
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    timersRetrieveInputProjectionSchema.optional()
  ),
])

export const timersRetrieveDataSchema = z.union([
  z.null(),
  entriesListDataDataItemProjectionSchema,
])

export const timersStartInputProjectionSchema = z.object({
  workerId: z.union([z.undefined(), z.string()]).optional(),
  note: z.union([z.undefined(), z.null(), z.string()]).optional(),
  contextService: z.union([z.undefined(), z.string()]).optional(),
  contextResource: z.union([z.undefined(), z.string()]).optional(),
  contextId: z.union([z.undefined(), z.string()]).optional(),
  parentContextResource: z.union([z.undefined(), z.string()]).optional(),
  parentContextId: z.union([z.undefined(), z.string()]).optional(),
})

export const timersStartDataProjectionSchema = z.object({
  stopped: z.union([z.null(), entriesListDataDataItemProjectionSchema]),
  started: entriesListDataDataItemProjectionSchema,
})

export const timersStartArgsSchema = z.tuple([
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    timersStartInputProjectionSchema.optional()
  ),
])

export const timersStartDataSchema = timersStartDataProjectionSchema

export const timersStopArgsSchema = z.tuple([
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    timersRetrieveInputProjectionSchema.optional()
  ),
])

export const timersStopDataSchema = entriesListDataDataItemProjectionSchema

export const timersDiscardDataProjectionSchema = z.object({
  object: z.literal('time-entry'),
  id: z.string(),
  deleted: z.literal(true),
})

export const timersDiscardArgsSchema = z.tuple([
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    timersRetrieveInputProjectionSchema.optional()
  ),
])

export const timersDiscardDataSchema = timersDiscardDataProjectionSchema

export const timesheetsListFilterProjectionSchema = z.object({
  workerId: z.union([z.undefined(), z.string()]).optional(),
  status: z
    .union([
      z.undefined(),
      z.literal('draft'),
      z.literal('submitted'),
      z.literal('approved'),
      z.literal('rejected'),
    ])
    .optional(),
  limit: z.union([z.undefined(), z.number()]).optional(),
  startingAfter: z.union([z.undefined(), z.string()]).optional(),
  endingBefore: z.union([z.undefined(), z.string()]).optional(),
})

export const timesheetsListDataDataItemProjectionSchema = z.object({
  object: z.literal('timesheet'),
  id: z.string(),
  organizationId: z.string(),
  workerId: z.string(),
  periodStart: z.string(),
  periodEnd: z.string(),
  status: z.union([
    z.literal('draft'),
    z.literal('submitted'),
    z.literal('approved'),
    z.literal('rejected'),
  ]),
  submittedAt: z.union([z.null(), z.number()]),
  decidedAt: z.union([z.null(), z.number()]),
  decidedBy: z.union([z.null(), z.string()]),
  note: z.union([z.null(), z.string()]),
  rejectionReason: z.union([z.null(), z.string()]),
  createdAt: z.number(),
  updatedAt: z.number(),
})

export const timesheetsListDataProjectionSchema = z.object({
  object: z.literal('list'),
  data: z.array(timesheetsListDataDataItemProjectionSchema),
  hasMore: z.boolean(),
  url: z.string(),
})

export const timesheetsListArgsSchema = z.tuple([
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    timesheetsListFilterProjectionSchema.optional()
  ),
])

export const timesheetsListDataSchema = timesheetsListDataProjectionSchema

export const timesheetsRetrieveArgsSchema = z.tuple([z.string(), z.string()])

export const timesheetsRetrieveDataSchema =
  timesheetsListDataDataItemProjectionSchema

export const timesheetsCreateInputProjectionSchema = z.object({
  periodStart: z.string(),
  periodEnd: z.string(),
  workerId: z.union([z.undefined(), z.string()]).optional(),
  note: z.union([z.undefined(), z.null(), z.string()]).optional(),
})

export const timesheetsCreateArgsSchema = z.tuple([
  z.string(),
  timesheetsCreateInputProjectionSchema,
])

export const timesheetsCreateDataSchema =
  timesheetsListDataDataItemProjectionSchema

export const timesheetsSubmitInputProjectionSchema = z.object({
  note: z.union([z.undefined(), z.null(), z.string()]).optional(),
  rejectionReason: z.union([z.undefined(), z.null(), z.string()]).optional(),
})

export const timesheetsSubmitArgsSchema = z.tuple([
  z.string(),
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    timesheetsSubmitInputProjectionSchema.optional()
  ),
])

export const timesheetsSubmitDataSchema =
  timesheetsListDataDataItemProjectionSchema

export const timesheetsRecallArgsSchema = z.tuple([
  z.string(),
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    timesheetsSubmitInputProjectionSchema.optional()
  ),
])

export const timesheetsRecallDataSchema =
  timesheetsListDataDataItemProjectionSchema

export const timesheetsApproveArgsSchema = z.tuple([
  z.string(),
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    timesheetsSubmitInputProjectionSchema.optional()
  ),
])

export const timesheetsApproveDataSchema =
  timesheetsListDataDataItemProjectionSchema

export const timesheetsRejectArgsSchema = z.tuple([
  z.string(),
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    timesheetsSubmitInputProjectionSchema.optional()
  ),
])

export const timesheetsRejectDataSchema =
  timesheetsListDataDataItemProjectionSchema

export const timesheetEventsListDataDataItemProjectionSchema = z.object({
  object: z.literal('timesheet-event'),
  id: z.string(),
  organizationId: z.string(),
  timesheetId: z.string(),
  actorUserId: z.string(),
  fromStatus: z.union([
    z.literal('draft'),
    z.literal('submitted'),
    z.literal('approved'),
    z.literal('rejected'),
  ]),
  toStatus: z.union([
    z.literal('draft'),
    z.literal('submitted'),
    z.literal('approved'),
    z.literal('rejected'),
  ]),
  note: z.union([z.null(), z.string()]),
  createdAt: z.number(),
})

export const timesheetEventsListDataProjectionSchema = z.object({
  object: z.literal('list'),
  data: z.array(timesheetEventsListDataDataItemProjectionSchema),
  hasMore: z.boolean(),
  url: z.string(),
})

export const timesheetEventsListArgsSchema = z.tuple([z.string(), z.string()])

export const timesheetEventsListDataSchema =
  timesheetEventsListDataProjectionSchema

export const summariesRetrieveFilterProjectionSchema = z.object({
  from: z.string(),
  to: z.string(),
  workerId: z.union([z.undefined(), z.string()]).optional(),
  contextService: z.union([z.undefined(), z.string()]).optional(),
  contextResource: z.union([z.undefined(), z.string()]).optional(),
  contextId: z.union([z.undefined(), z.string()]).optional(),
})

export const summariesRetrieveDataByWorkerItemProjectionSchema = z.object({
  key: z.string(),
  minutes: z.number(),
})

export const summariesRetrieveDataProjectionSchema = z.object({
  object: z.literal('time-summary'),
  from: z.string(),
  to: z.string(),
  totalMinutes: z.number(),
  byWorker: z.array(summariesRetrieveDataByWorkerItemProjectionSchema),
  byDay: z.array(summariesRetrieveDataByWorkerItemProjectionSchema),
  byContext: z.array(summariesRetrieveDataByWorkerItemProjectionSchema),
  byStatus: z.array(summariesRetrieveDataByWorkerItemProjectionSchema),
})

export const summariesRetrieveArgsSchema = z.tuple([
  z.string(),
  summariesRetrieveFilterProjectionSchema,
])

export const summariesRetrieveDataSchema = summariesRetrieveDataProjectionSchema

export type TimeOperations = {
  entries: {
    list: (
      ...args: z.output<typeof entriesListArgsSchema>
    ) => Promise<Result<z.output<typeof entriesListDataSchema>>>
    retrieve: (
      ...args: z.output<typeof entriesRetrieveArgsSchema>
    ) => Promise<Result<z.output<typeof entriesRetrieveDataSchema>>>
    create: (
      ...args: z.output<typeof entriesCreateArgsSchema>
    ) => Promise<Result<z.output<typeof entriesCreateDataSchema>>>
    update: (
      ...args: z.output<typeof entriesUpdateArgsSchema>
    ) => Promise<Result<z.output<typeof entriesUpdateDataSchema>>>
    delete: (
      ...args: z.output<typeof entriesDeleteArgsSchema>
    ) => Promise<Result<z.output<typeof entriesDeleteDataSchema>>>
  }
  timers: {
    retrieve: (
      ...args: z.output<typeof timersRetrieveArgsSchema>
    ) => Promise<Result<z.output<typeof timersRetrieveDataSchema>>>
    start: (
      ...args: z.output<typeof timersStartArgsSchema>
    ) => Promise<Result<z.output<typeof timersStartDataSchema>>>
    stop: (
      ...args: z.output<typeof timersStopArgsSchema>
    ) => Promise<Result<z.output<typeof timersStopDataSchema>>>
    discard: (
      ...args: z.output<typeof timersDiscardArgsSchema>
    ) => Promise<Result<z.output<typeof timersDiscardDataSchema>>>
  }
  timesheets: {
    list: (
      ...args: z.output<typeof timesheetsListArgsSchema>
    ) => Promise<Result<z.output<typeof timesheetsListDataSchema>>>
    retrieve: (
      ...args: z.output<typeof timesheetsRetrieveArgsSchema>
    ) => Promise<Result<z.output<typeof timesheetsRetrieveDataSchema>>>
    create: (
      ...args: z.output<typeof timesheetsCreateArgsSchema>
    ) => Promise<Result<z.output<typeof timesheetsCreateDataSchema>>>
    submit: (
      ...args: z.output<typeof timesheetsSubmitArgsSchema>
    ) => Promise<Result<z.output<typeof timesheetsSubmitDataSchema>>>
    recall: (
      ...args: z.output<typeof timesheetsRecallArgsSchema>
    ) => Promise<Result<z.output<typeof timesheetsRecallDataSchema>>>
    approve: (
      ...args: z.output<typeof timesheetsApproveArgsSchema>
    ) => Promise<Result<z.output<typeof timesheetsApproveDataSchema>>>
    reject: (
      ...args: z.output<typeof timesheetsRejectArgsSchema>
    ) => Promise<Result<z.output<typeof timesheetsRejectDataSchema>>>
  }
  timesheetEvents: {
    list: (
      ...args: z.output<typeof timesheetEventsListArgsSchema>
    ) => Promise<Result<z.output<typeof timesheetEventsListDataSchema>>>
  }
  summaries: {
    retrieve: (
      ...args: z.output<typeof summariesRetrieveArgsSchema>
    ) => Promise<Result<z.output<typeof summariesRetrieveDataSchema>>>
  }
}

import { z } from 'zod'

const idSchema = z.string().trim().min(1)
const unixSecondsSchema = z.number().int().nonnegative()
export const dateOnlySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
export const timeSourceSchema = z.enum([
  'manual',
  'timer',
  'weekly-timesheet',
  'import',
  'api',
  'integration',
])
export const approvalStatusSchema = z.enum([
  'draft',
  'submitted',
  'approved',
  'rejected',
])
export type ApprovalStatus = z.infer<typeof approvalStatusSchema>
export const contextResourceSchema = z
  .string()
  .trim()
  .min(1)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)

export const timeEntrySchema = z.object({
  object: z.literal('time-entry'),
  id: idSchema,
  organizationId: idSchema,
  workerId: idSchema,
  workDate: dateOnlySchema,
  startedAt: unixSecondsSchema.nullable(),
  endedAt: unixSecondsSchema.nullable(),
  durationMinutes: z.number().int().nonnegative().nullable(),
  source: timeSourceSchema,
  note: z.string().nullable(),
  contextService: z.string().nullable(),
  contextResource: contextResourceSchema.nullable(),
  contextId: z.string().nullable(),
  parentContextResource: contextResourceSchema.nullable(),
  parentContextId: z.string().nullable(),
  approvalStatus: approvalStatusSchema,
  timesheetId: z.string().nullable(),
  createdBy: idSchema,
  createdAt: unixSecondsSchema,
  updatedAt: unixSecondsSchema,
})
export type TimeEntry = z.infer<typeof timeEntrySchema>

export const timesheetSchema = z.object({
  object: z.literal('timesheet'),
  id: idSchema,
  organizationId: idSchema,
  workerId: idSchema,
  periodStart: dateOnlySchema,
  periodEnd: dateOnlySchema,
  status: approvalStatusSchema,
  submittedAt: unixSecondsSchema.nullable(),
  decidedAt: unixSecondsSchema.nullable(),
  decidedBy: z.string().nullable(),
  note: z.string().nullable(),
  rejectionReason: z.string().nullable(),
  createdAt: unixSecondsSchema,
  updatedAt: unixSecondsSchema,
})
export type Timesheet = z.infer<typeof timesheetSchema>

export const timesheetEventSchema = z.object({
  object: z.literal('timesheet-event'),
  id: idSchema,
  organizationId: idSchema,
  timesheetId: idSchema,
  actorUserId: idSchema,
  fromStatus: approvalStatusSchema,
  toStatus: approvalStatusSchema,
  note: z.string().nullable(),
  createdAt: unixSecondsSchema,
})
export type TimesheetEvent = z.infer<typeof timesheetEventSchema>

export const timePreferencesSchema = z.object({
  object: z.literal('time-preferences'),
  organizationId: idSchema,
  timeZone: z.string().min(1),
  weekStartsOn: z.number().int().min(0).max(6),
  roundingIncrementMinutes: z.union([
    z.literal(0),
    z.literal(5),
    z.literal(6),
    z.literal(10),
    z.literal(15),
    z.literal(30),
  ]),
  approvalRequired: z.boolean(),
  allowTimers: z.boolean(),
  maxMinutesPerDay: z.number().int().positive(),
})
export type TimePreferences = z.infer<typeof timePreferencesSchema>

export const defaultTimePreferences: Omit<TimePreferences, 'organizationId'> = {
  object: 'time-preferences',
  timeZone: 'America/Jamaica',
  weekStartsOn: 1,
  roundingIncrementMinutes: 0,
  approvalRequired: true,
  allowTimers: true,
  maxMinutesPerDay: 1440,
}

export const createTimeEntryInputSchema = z.strictObject({
  workerId: idSchema.optional(),
  workDate: dateOnlySchema.optional(),
  startedAt: unixSecondsSchema.optional(),
  endedAt: unixSecondsSchema.optional(),
  durationMinutes: z.number().int().positive().optional(),
  source: timeSourceSchema.default('manual'),
  note: z.string().max(10_000).nullable().optional(),
  contextService: z.string().trim().min(1).optional(),
  contextResource: contextResourceSchema.optional(),
  contextId: idSchema.optional(),
  parentContextResource: contextResourceSchema.optional(),
  parentContextId: idSchema.optional(),
})
export type CreateTimeEntryInput = z.input<typeof createTimeEntryInputSchema>

export const updateTimeEntryInputSchema = z.strictObject({
  workDate: dateOnlySchema.optional(),
  startedAt: unixSecondsSchema.nullable().optional(),
  endedAt: unixSecondsSchema.nullable().optional(),
  durationMinutes: z.number().int().positive().nullable().optional(),
  note: z.string().max(10_000).nullable().optional(),
  contextService: z.string().trim().min(1).nullable().optional(),
  contextResource: contextResourceSchema.nullable().optional(),
  contextId: idSchema.nullable().optional(),
  parentContextResource: contextResourceSchema.nullable().optional(),
  parentContextId: idSchema.nullable().optional(),
})
export type UpdateTimeEntryInput = z.infer<typeof updateTimeEntryInputSchema>

export const startTimerInputSchema = z.strictObject({
  workerId: idSchema.optional(),
  note: z.string().max(10_000).nullable().optional(),
  contextService: z.string().trim().min(1).optional(),
  contextResource: contextResourceSchema.optional(),
  contextId: idSchema.optional(),
  parentContextResource: contextResourceSchema.optional(),
  parentContextId: idSchema.optional(),
})
export type StartTimerInput = z.infer<typeof startTimerInputSchema>

export const workerInputSchema = z.strictObject({
  workerId: idSchema.optional(),
})
export type WorkerInput = z.infer<typeof workerInputSchema>

export const createTimesheetInputSchema = z.strictObject({
  workerId: idSchema.optional(),
  periodStart: dateOnlySchema,
  periodEnd: dateOnlySchema,
  note: z.string().max(10_000).nullable().optional(),
})
export type CreateTimesheetInput = z.infer<typeof createTimesheetInputSchema>

export const transitionTimesheetInputSchema = z.strictObject({
  note: z.string().max(10_000).nullable().optional(),
  rejectionReason: z.string().max(10_000).nullable().optional(),
})
export type TransitionTimesheetInput = z.infer<
  typeof transitionTimesheetInputSchema
>

export const updateTimePreferencesInputSchema = timePreferencesSchema
  .omit({ object: true, organizationId: true })
  .partial()
  .strict()
export type UpdateTimePreferencesInput = z.infer<
  typeof updateTimePreferencesInputSchema
>

export const timeEntryListFilterSchema = z.strictObject({
  workerId: idSchema.optional(),
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
  contextService: z.string().optional(),
  contextResource: contextResourceSchema.optional(),
  contextId: idSchema.optional(),
  parentContextId: idSchema.optional(),
  timesheetId: idSchema.optional(),
  approvalStatus: approvalStatusSchema.optional(),
  running: z.boolean().optional(),
  limit: z.number().int().min(1).max(100).optional(),
  startingAfter: idSchema.optional(),
  endingBefore: idSchema.optional(),
})
export type TimeEntryListFilter = z.infer<typeof timeEntryListFilterSchema>

export const timesheetListFilterSchema = z.strictObject({
  workerId: idSchema.optional(),
  status: approvalStatusSchema.optional(),
  limit: z.number().int().min(1).max(100).optional(),
  startingAfter: idSchema.optional(),
  endingBefore: idSchema.optional(),
})
export type TimesheetListFilter = z.infer<typeof timesheetListFilterSchema>

export const summaryFilterSchema = z.strictObject({
  from: dateOnlySchema,
  to: dateOnlySchema,
  workerId: idSchema.optional(),
  contextService: z.string().optional(),
  contextResource: contextResourceSchema.optional(),
  contextId: idSchema.optional(),
})
export type SummaryFilter = z.infer<typeof summaryFilterSchema>

const summaryGroupSchema = z.object({
  key: z.string(),
  minutes: z.number().int().nonnegative(),
})
export const timeSummarySchema = z.object({
  object: z.literal('time-summary'),
  from: dateOnlySchema,
  to: dateOnlySchema,
  totalMinutes: z.number().int().nonnegative(),
  byWorker: z.array(summaryGroupSchema),
  byDay: z.array(summaryGroupSchema),
  byContext: z.array(summaryGroupSchema),
  byStatus: z.array(summaryGroupSchema),
})
export type TimeSummary = z.infer<typeof timeSummarySchema>

export function listSchema<T extends z.ZodType>(item: T) {
  return z.object({
    object: z.literal('list'),
    data: z.array(item),
    hasMore: z.boolean(),
    url: z.string(),
  })
}

export type TimeResult<T> =
  | { data: T; error: null }
  | { data: null; error: { code: string; message: string } }

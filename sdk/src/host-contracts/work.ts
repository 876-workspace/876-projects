/** Projects-owned work boundary. Preserve the hosted provider's existing wire values. */
import { z } from 'zod'
import type { Result } from '../types.js'

export type WorkEventResource = z.output<typeof eventsRetrieveDataSchema>
export type WorkEventParticipant = z.output<
  typeof eventParticipantsCreateDataSchema
>
export type WorkRecurrenceRule = NonNullable<
  z.output<typeof eventsRecurrenceRetrieveDataSchema>
>
export type WorkRecurrenceDraft = z.output<
  typeof eventsRecurrenceSetArgsSchema
>[2]
export type WorkReminder = z.output<typeof remindersRetrieveDataSchema>

export const calendarProjectionSchema = z.object({
  object: z.literal('calendar'),
  id: z.string(),
  uid: z.string(),
  organizationId: z.string(),
  ownerUserId: z.union([z.null(), z.string()]),
  name: z.string(),
  description: z.union([z.null(), z.string()]),
  timeZone: z.string(),
  visibility: z.union([z.literal('PRIVATE'), z.literal('ORGANIZATION')]),
  kind: z.enum(['personal', 'organization']).optional(),
  isDefault: z.boolean().optional(),
  access: z.enum(['OWNER', 'EDITOR', 'VIEWER']).optional(),
  subscriptionId: z.string().nullable().optional(),
  color: z.string().nullable().optional(),
  isVisible: z.boolean().nullable().optional(),
  defaultReminderMinutes: z.array(z.number().int()).nullable().optional(),
  isPrimary: z.boolean(),
  createdBy: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
})

export const calendarsEnsurePrimaryInputProjectionSchema = z.object({
  userId: z.string(),
  timeZone: z.string(),
})

export const calendarsEnsurePrimaryArgsSchema = z.tuple([
  z.string(),
  calendarsEnsurePrimaryInputProjectionSchema,
])

export const calendarsEnsurePrimaryDataSchema = calendarProjectionSchema

export const eventsListFilterContext1ProjectionSchema = z.object({
  service: z.string(),
  resource: z.string(),
  id: z.string(),
})

/**
 * Who an event or record reminder call is for. Work refuses a call that names neither a person nor
 * a record, so every event and participant method takes one of these.
 */
export const workRecordCallerSchema = z.object({
  /** The record that owns the item. */
  context: eventsListFilterContext1ProjectionSchema,
})
export type WorkRecordCaller = z.output<typeof workRecordCallerSchema>

/** A change also names the person making it. */
export const workActingCallerSchema = workRecordCallerSchema.extend({
  actingUserId: z.string(),
})
export type WorkActingCaller = z.output<typeof workActingCallerSchema>

export const workEventResourceListFilterProjectionSchema = z.object({
  calendarId: z.union([z.undefined(), z.string()]).optional(),
  from: z.union([z.undefined(), z.number()]).optional(),
  to: z.union([z.undefined(), z.number()]).optional(),
  status: z
    .union([
      z.undefined(),
      z.literal('CANCELLED'),
      z.literal('CONFIRMED'),
      z.literal('TENTATIVE'),
    ])
    .optional(),
  limit: z.union([z.undefined(), z.number()]).optional(),
  startingAfter: z.union([z.undefined(), z.string()]).optional(),
  endingBefore: z.union([z.undefined(), z.string()]).optional(),
})

export const eventsListDataDataItemParticipantsItemProjectionSchema = z.object({
  object: z.literal('event_participant'),
  id: z.string(),
  eventId: z.string(),
  kind: z.union([z.literal('USER'), z.literal('EMAIL')]),
  participantId: z.union([z.null(), z.string()]),
  email: z.union([z.null(), z.string()]),
  name: z.union([z.null(), z.string()]),
  role: z.union([
    z.literal('CHAIR'),
    z.literal('REQUIRED'),
    z.literal('OPTIONAL'),
  ]),
  status: z.union([
    z.literal('ACCEPTED'),
    z.literal('DECLINED'),
    z.literal('TENTATIVE'),
    z.literal('NEEDS_ACTION'),
    z.literal('DELEGATED'),
  ]),
  delegatedTo: z.union([z.null(), z.string()]),
  delegatedFrom: z.union([z.null(), z.string()]),
  respondedAt: z.union([z.null(), z.number()]),
  createdAt: z.number(),
  updatedAt: z.number(),
})

export const eventsListDataDataItemProjectionSchema = z.object({
  object: z.literal('event'),
  id: z.string(),
  uid: z.string(),
  organizationId: z.string(),
  calendarId: z.string(),
  title: z.string(),
  description: z.union([z.null(), z.string()]),
  location: z.union([z.null(), z.string()]),
  meetingUrl: z.union([z.null(), z.string()]),
  status: z.union([
    z.literal('CANCELLED'),
    z.literal('CONFIRMED'),
    z.literal('TENTATIVE'),
  ]),
  busyStatus: z.union([z.literal('BUSY'), z.literal('FREE')]),
  allDay: z.boolean(),
  startAt: z.union([z.null(), z.number()]),
  endAt: z.union([z.null(), z.number()]),
  timeZone: z.union([z.null(), z.string()]),
  startDate: z.union([z.null(), z.string()]),
  endDate: z.union([z.null(), z.string()]),
  recurrenceRuleId: z.union([z.null(), z.string()]),
  recurrenceId: z.union([z.null(), z.string()]),
  seriesId: z.string().nullable().optional(),
  participants: z.array(eventsListDataDataItemParticipantsItemProjectionSchema),
  createdBy: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
  context: z.union([z.null(), eventsListFilterContext1ProjectionSchema]),
})

export const eventsListDataProjectionSchema = z.object({
  object: z.literal('list'),
  data: z.array(eventsListDataDataItemProjectionSchema),
  has_more: z.boolean(),
  total_count: z.union([z.null(), z.number()]),
  url: z.string(),
})

export const eventsListArgsSchema = z.tuple([
  z.string(),
  workEventResourceListFilterProjectionSchema,
  workRecordCallerSchema,
])

export const eventsListDataSchema = eventsListDataProjectionSchema

export const eventsRetrieveArgsSchema = z.tuple([
  z.string(),
  z.string(),
  workRecordCallerSchema,
])

export const eventsRetrieveDataSchema = eventsListDataDataItemProjectionSchema

export const eventsCreateInput0ProjectionSchema = z.object({
  calendarId: z.string(),
  title: z.string(),
  createdBy: z.string(),
  allDay: z.literal(false),
  startAt: z.number(),
  endAt: z.number(),
  timeZone: z.string(),
  description: z.union([z.undefined(), z.null(), z.string()]).optional(),
  location: z.union([z.undefined(), z.null(), z.string()]).optional(),
  meetingUrl: z.union([z.undefined(), z.null(), z.string()]).optional(),
  status: z
    .union([
      z.undefined(),
      z.literal('CANCELLED'),
      z.literal('CONFIRMED'),
      z.literal('TENTATIVE'),
    ])
    .optional(),
  busyStatus: z
    .union([z.undefined(), z.literal('BUSY'), z.literal('FREE')])
    .optional(),
  recurrenceRuleId: z.union([z.undefined(), z.null(), z.string()]).optional(),
  recurrenceId: z.union([z.undefined(), z.null(), z.string()]).optional(),
})

export const eventsCreateInput1ProjectionSchema = z.object({
  calendarId: z.string(),
  title: z.string(),
  createdBy: z.string(),
  allDay: z.literal(true),
  startDate: z.string(),
  endDate: z.string(),
  description: z.union([z.undefined(), z.null(), z.string()]).optional(),
  location: z.union([z.undefined(), z.null(), z.string()]).optional(),
  meetingUrl: z.union([z.undefined(), z.null(), z.string()]).optional(),
  status: z
    .union([
      z.undefined(),
      z.literal('CANCELLED'),
      z.literal('CONFIRMED'),
      z.literal('TENTATIVE'),
    ])
    .optional(),
  busyStatus: z
    .union([z.undefined(), z.literal('BUSY'), z.literal('FREE')])
    .optional(),
  recurrenceRuleId: z.union([z.undefined(), z.null(), z.string()]).optional(),
  recurrenceId: z.union([z.undefined(), z.null(), z.string()]).optional(),
})

export const eventsCreateArgsSchema = z.tuple([
  z.string(),
  z.union([
    eventsCreateInput0ProjectionSchema,
    eventsCreateInput1ProjectionSchema,
  ]),
  workRecordCallerSchema,
])

export const eventsCreateDataSchema = eventsListDataDataItemProjectionSchema

export const eventsUpdateInputProjectionSchema = z.object({
  calendarId: z.union([z.undefined(), z.string()]).optional(),
  title: z.union([z.undefined(), z.string()]).optional(),
  description: z.union([z.undefined(), z.null(), z.string()]).optional(),
  location: z.union([z.undefined(), z.null(), z.string()]).optional(),
  meetingUrl: z.union([z.undefined(), z.null(), z.string()]).optional(),
  status: z
    .union([
      z.undefined(),
      z.literal('CANCELLED'),
      z.literal('CONFIRMED'),
      z.literal('TENTATIVE'),
    ])
    .optional(),
  busyStatus: z
    .union([z.undefined(), z.literal('BUSY'), z.literal('FREE')])
    .optional(),
  allDay: z
    .union([z.undefined(), z.literal(false), z.literal(true)])
    .optional(),
  startAt: z.union([z.undefined(), z.null(), z.number()]).optional(),
  endAt: z.union([z.undefined(), z.null(), z.number()]).optional(),
  timeZone: z.union([z.undefined(), z.null(), z.string()]).optional(),
  startDate: z.union([z.undefined(), z.null(), z.string()]).optional(),
  endDate: z.union([z.undefined(), z.null(), z.string()]).optional(),
  recurrenceRuleId: z.union([z.undefined(), z.null(), z.string()]).optional(),
  recurrenceId: z.union([z.undefined(), z.null(), z.string()]).optional(),
})

export const eventsUpdateArgsSchema = z.tuple([
  z.string(),
  z.string(),
  eventsUpdateInputProjectionSchema,
  workActingCallerSchema,
])

export const eventsUpdateDataSchema = eventsListDataDataItemProjectionSchema

export const eventsDeleteDataProjectionSchema = z.object({
  object: z.literal('event'),
  id: z.string(),
  deleted: z.literal(true),
})

export const eventsDeleteArgsSchema = z.tuple([
  z.string(),
  z.string(),
  z.string(),
  workRecordCallerSchema,
])

export const eventsDeleteDataSchema = eventsDeleteDataProjectionSchema

export const eventsRecurrenceRetrieveData1ProjectionSchema = z.object({
  object: z.literal('recurrence_rule'),
  id: z.string(),
  organizationId: z.string(),
  frequency: z.union([
    z.literal('DAILY'),
    z.literal('WEEKLY'),
    z.literal('MONTHLY'),
    z.literal('YEARLY'),
  ]),
  interval: z.number(),
  byDay: z.array(
    z.union([
      z.literal('FR'),
      z.literal('MO'),
      z.literal('TU'),
      z.literal('WE'),
      z.literal('TH'),
      z.literal('SA'),
      z.literal('SU'),
    ])
  ),
  byMonthDay: z.array(z.number()),
  byMonth: z.array(z.number()),
  count: z.union([z.null(), z.number()]),
  untilAt: z.union([z.null(), z.number()]),
  timeZone: z.string(),
  weekStart: z.union([
    z.null(),
    z.literal('FR'),
    z.literal('MO'),
    z.literal('TU'),
    z.literal('WE'),
    z.literal('TH'),
    z.literal('SA'),
    z.literal('SU'),
  ]),
  rrule: z.string(),
  createdBy: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
})

export const eventsRecurrenceRetrieveArgsSchema = z.tuple([
  z.string(),
  z.string(),
  workRecordCallerSchema,
])

export const eventsRecurrenceRetrieveDataSchema = z.union([
  z.null(),
  eventsRecurrenceRetrieveData1ProjectionSchema,
])

export const eventsRecurrenceSetInputProjectionSchema = z.object({
  frequency: z.union([
    z.literal('DAILY'),
    z.literal('WEEKLY'),
    z.literal('MONTHLY'),
    z.literal('YEARLY'),
  ]),
  timeZone: z.string(),
  interval: z.union([z.undefined(), z.number()]).optional(),
  byDay: z
    .union([
      z.undefined(),
      z.array(
        z.union([
          z.literal('FR'),
          z.literal('MO'),
          z.literal('TU'),
          z.literal('WE'),
          z.literal('TH'),
          z.literal('SA'),
          z.literal('SU'),
        ])
      ),
    ])
    .optional(),
  byMonthDay: z.union([z.undefined(), z.array(z.number())]).optional(),
  byMonth: z.union([z.undefined(), z.array(z.number())]).optional(),
  count: z.union([z.undefined(), z.null(), z.number()]).optional(),
  untilAt: z.union([z.undefined(), z.null(), z.number()]).optional(),
  weekStart: z
    .union([
      z.undefined(),
      z.null(),
      z.literal('FR'),
      z.literal('MO'),
      z.literal('TU'),
      z.literal('WE'),
      z.literal('TH'),
      z.literal('SA'),
      z.literal('SU'),
    ])
    .optional(),
})

export const eventsRecurrenceSetArgsSchema = z.tuple([
  z.string(),
  z.string(),
  eventsRecurrenceSetInputProjectionSchema,
  workActingCallerSchema,
])

export const eventsRecurrenceSetDataSchema =
  eventsRecurrenceRetrieveData1ProjectionSchema

export const eventsRecurrenceClearArgsSchema = z.tuple([
  z.string(),
  z.string(),
  workActingCallerSchema,
])

export const eventsRecurrenceClearDataSchema =
  eventsListDataDataItemProjectionSchema

export const eventParticipantsCreateInputProjectionSchema = z.object({
  kind: z.union([z.literal('USER'), z.literal('EMAIL')]),
  participantId: z.union([z.undefined(), z.null(), z.string()]).optional(),
  email: z.union([z.undefined(), z.null(), z.string()]).optional(),
  name: z.union([z.undefined(), z.null(), z.string()]).optional(),
  role: z
    .union([
      z.undefined(),
      z.literal('CHAIR'),
      z.literal('REQUIRED'),
      z.literal('OPTIONAL'),
    ])
    .optional(),
  status: z
    .union([
      z.undefined(),
      z.literal('ACCEPTED'),
      z.literal('DECLINED'),
      z.literal('TENTATIVE'),
      z.literal('NEEDS_ACTION'),
      z.literal('DELEGATED'),
    ])
    .optional(),
  delegatedTo: z.union([z.undefined(), z.null(), z.string()]).optional(),
  delegatedFrom: z.union([z.undefined(), z.null(), z.string()]).optional(),
})

export const eventParticipantsCreateArgsSchema = z.tuple([
  z.string(),
  z.string(),
  eventParticipantsCreateInputProjectionSchema,
  workActingCallerSchema,
])

export const eventParticipantsCreateDataSchema =
  eventsListDataDataItemParticipantsItemProjectionSchema

export const eventParticipantsUpdateInputProjectionSchema = z.object({
  name: z.union([z.undefined(), z.null(), z.string()]).optional(),
  role: z
    .union([
      z.undefined(),
      z.literal('CHAIR'),
      z.literal('REQUIRED'),
      z.literal('OPTIONAL'),
    ])
    .optional(),
  status: z
    .union([
      z.undefined(),
      z.literal('ACCEPTED'),
      z.literal('DECLINED'),
      z.literal('TENTATIVE'),
      z.literal('NEEDS_ACTION'),
      z.literal('DELEGATED'),
    ])
    .optional(),
  delegatedTo: z.union([z.undefined(), z.null(), z.string()]).optional(),
  delegatedFrom: z.union([z.undefined(), z.null(), z.string()]).optional(),
})

export const eventParticipantsUpdateArgsSchema = z.tuple([
  z.string(),
  z.string(),
  z.string(),
  eventParticipantsUpdateInputProjectionSchema,
  workActingCallerSchema,
])

export const eventParticipantsUpdateDataSchema =
  eventsListDataDataItemParticipantsItemProjectionSchema

export const eventParticipantsDeleteDataProjectionSchema = z.object({
  object: z.literal('event_participant'),
  id: z.string(),
  deleted: z.literal(true),
})

export const eventParticipantsDeleteArgsSchema = z.tuple([
  z.string(),
  z.string(),
  z.string(),
  workActingCallerSchema,
])

export const eventParticipantsDeleteDataSchema =
  eventParticipantsDeleteDataProjectionSchema

/**
 * Who a read of one reminder is for: the record it is on, or the person it is
 * for, which is all a caller knows before it has read the reminder. A change
 * takes a `WorkActingCaller`, since Work lets only the record's app make it.
 */
const reminderReaderSchema = z.union([
  workActingCallerSchema,
  workRecordCallerSchema,
  workActingCallerSchema.pick({ actingUserId: true }),
])

export const workReminderListFilterProjectionSchema = z.object({
  actingUserId: z.string().optional(),
  /** Only reminders that count from this time or earlier. */
  remindThrough: z.number().optional(),
  /** Each repeating reminder comes with its rule. */
  includeRecurrence: z.boolean().optional(),
  callerService: z.literal('projects').optional(),
  callerResources: z.array(z.string()).optional(),
  context: z
    .union([z.undefined(), eventsListFilterContext1ProjectionSchema])
    .optional(),
  userId: z.union([z.undefined(), z.string()]).optional(),
  status: z
    .union([
      z.undefined(),
      z.literal('SENT'),
      z.literal('CANCELLED'),
      z.literal('SCHEDULED'),
      z.literal('DISMISSED'),
    ])
    .optional(),
  limit: z.union([z.undefined(), z.number()]).optional(),
  startingAfter: z.union([z.undefined(), z.string()]).optional(),
  endingBefore: z.union([z.undefined(), z.string()]).optional(),
})

export const remindersListDataDataItemProjectionSchema = z.object({
  object: z.literal('reminder'),
  id: z.string(),
  organizationId: z.string(),
  context: z.union([z.null(), eventsListFilterContext1ProjectionSchema]),
  title: z.string(),
  note: z.union([z.null(), z.string()]),
  remindAt: z.union([z.null(), z.number()]),
  channel: z.string(),
  timeZone: z.union([z.null(), z.string()]),
  recurrenceRuleId: z.union([z.null(), z.string()]),
  recurrenceRule: z
    .union([z.null(), eventsRecurrenceRetrieveData1ProjectionSchema])
    .optional(),
  userId: z.string(),
  status: z.union([
    z.literal('SENT'),
    z.literal('CANCELLED'),
    z.literal('SCHEDULED'),
    z.literal('DISMISSED'),
  ]),
  sentAt: z.union([z.null(), z.number()]),
  dismissedAt: z.union([z.null(), z.number()]),
  createdBy: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
})

export const remindersListDataProjectionSchema = z.object({
  object: z.literal('list'),
  data: z.array(remindersListDataDataItemProjectionSchema),
  has_more: z.boolean(),
  total_count: z.union([z.null(), z.number()]),
  url: z.string(),
})

export const remindersListArgsSchema = z.tuple([
  z.string(),
  z.preprocess(
    (value) => (value === null ? undefined : value),
    workReminderListFilterProjectionSchema.optional()
  ),
])

export const remindersListDataSchema = remindersListDataProjectionSchema

export const remindersRetrieveArgsSchema = z.tuple([
  z.string(),
  z.string(),
  reminderReaderSchema,
])

export const remindersRetrieveDataSchema =
  remindersListDataDataItemProjectionSchema

export const remindersCreateInputProjectionSchema = z.object({
  title: z.string(),
  userId: z.string(),
  createdBy: z.string(),
  context: z
    .union([z.undefined(), z.null(), eventsListFilterContext1ProjectionSchema])
    .optional(),
  note: z.union([z.undefined(), z.null(), z.string()]).optional(),
  remindAt: z.number(),
  channel: z.union([z.undefined(), z.string()]).optional(),
  timeZone: z.union([z.undefined(), z.null(), z.string()]).optional(),
  recurrenceRuleId: z.union([z.undefined(), z.null(), z.string()]).optional(),
  status: z
    .union([
      z.undefined(),
      z.literal('SENT'),
      z.literal('CANCELLED'),
      z.literal('SCHEDULED'),
      z.literal('DISMISSED'),
    ])
    .optional(),
})

export const remindersCreateArgsSchema = z.tuple([
  z.string(),
  remindersCreateInputProjectionSchema,
  workActingCallerSchema,
])

export const remindersCreateDataSchema =
  remindersListDataDataItemProjectionSchema

export const remindersUpdateInputProjectionSchema = z.object({
  context: z
    .union([z.undefined(), z.null(), eventsListFilterContext1ProjectionSchema])
    .optional(),
  title: z.union([z.undefined(), z.string()]).optional(),
  note: z.union([z.undefined(), z.null(), z.string()]).optional(),
  remindAt: z.number().optional(),
  channel: z.union([z.undefined(), z.string()]).optional(),
  timeZone: z.union([z.undefined(), z.null(), z.string()]).optional(),
  recurrenceRuleId: z.union([z.undefined(), z.null(), z.string()]).optional(),
  userId: z.union([z.undefined(), z.string()]).optional(),
  status: z
    .union([
      z.undefined(),
      z.literal('SENT'),
      z.literal('CANCELLED'),
      z.literal('SCHEDULED'),
      z.literal('DISMISSED'),
    ])
    .optional(),
})

export const remindersUpdateArgsSchema = z.tuple([
  z.string(),
  z.string(),
  remindersUpdateInputProjectionSchema,
  workActingCallerSchema,
])

export const remindersUpdateDataSchema =
  remindersListDataDataItemProjectionSchema

export const remindersDeleteDataProjectionSchema = z.object({
  object: z.literal('reminder'),
  id: z.string(),
  deleted: z.literal(true),
})

export const remindersDeleteArgsSchema = z.tuple([
  z.string(),
  z.string(),
  z.string(),
  workActingCallerSchema,
])

export const remindersDeleteDataSchema = remindersDeleteDataProjectionSchema

export const remindersRecurrenceRetrieveArgsSchema = z.tuple([
  z.string(),
  z.string(),
  reminderReaderSchema,
])

export const remindersRecurrenceRetrieveDataSchema = z.union([
  z.null(),
  eventsRecurrenceRetrieveData1ProjectionSchema,
])

export const remindersRecurrenceSetArgsSchema = z.tuple([
  z.string(),
  z.string(),
  eventsRecurrenceSetInputProjectionSchema,
  workActingCallerSchema,
])

export const remindersRecurrenceSetDataSchema =
  eventsRecurrenceRetrieveData1ProjectionSchema

export const remindersRecurrenceClearArgsSchema = z.tuple([
  z.string(),
  z.string(),
  workActingCallerSchema,
])

export const remindersRecurrenceClearDataSchema =
  remindersListDataDataItemProjectionSchema

export type WorkOperations = {
  calendars: {
    ensurePrimary: (
      ...args: z.output<typeof calendarsEnsurePrimaryArgsSchema>
    ) => Promise<Result<z.output<typeof calendarsEnsurePrimaryDataSchema>>>
  }
  events: {
    list: (
      ...args: z.output<typeof eventsListArgsSchema>
    ) => Promise<Result<z.output<typeof eventsListDataSchema>>>
    retrieve: (
      ...args: z.output<typeof eventsRetrieveArgsSchema>
    ) => Promise<Result<z.output<typeof eventsRetrieveDataSchema>>>
    create: (
      ...args: z.output<typeof eventsCreateArgsSchema>
    ) => Promise<Result<z.output<typeof eventsCreateDataSchema>>>
    update: (
      ...args: z.output<typeof eventsUpdateArgsSchema>
    ) => Promise<Result<z.output<typeof eventsUpdateDataSchema>>>
    delete: (
      ...args: z.output<typeof eventsDeleteArgsSchema>
    ) => Promise<Result<z.output<typeof eventsDeleteDataSchema>>>
    recurrence: {
      retrieve: (
        ...args: z.output<typeof eventsRecurrenceRetrieveArgsSchema>
      ) => Promise<Result<z.output<typeof eventsRecurrenceRetrieveDataSchema>>>
      set: (
        ...args: z.output<typeof eventsRecurrenceSetArgsSchema>
      ) => Promise<Result<z.output<typeof eventsRecurrenceSetDataSchema>>>
      clear: (
        ...args: z.output<typeof eventsRecurrenceClearArgsSchema>
      ) => Promise<Result<z.output<typeof eventsRecurrenceClearDataSchema>>>
    }
  }
  eventParticipants: {
    create: (
      ...args: z.output<typeof eventParticipantsCreateArgsSchema>
    ) => Promise<Result<z.output<typeof eventParticipantsCreateDataSchema>>>
    update: (
      ...args: z.output<typeof eventParticipantsUpdateArgsSchema>
    ) => Promise<Result<z.output<typeof eventParticipantsUpdateDataSchema>>>
    delete: (
      ...args: z.output<typeof eventParticipantsDeleteArgsSchema>
    ) => Promise<Result<z.output<typeof eventParticipantsDeleteDataSchema>>>
  }
  reminders: {
    list: (
      ...args: z.output<typeof remindersListArgsSchema>
    ) => Promise<Result<z.output<typeof remindersListDataSchema>>>
    retrieve: (
      ...args: z.output<typeof remindersRetrieveArgsSchema>
    ) => Promise<Result<z.output<typeof remindersRetrieveDataSchema>>>
    create: (
      ...args: z.output<typeof remindersCreateArgsSchema>
    ) => Promise<Result<z.output<typeof remindersCreateDataSchema>>>
    update: (
      ...args: z.output<typeof remindersUpdateArgsSchema>
    ) => Promise<Result<z.output<typeof remindersUpdateDataSchema>>>
    delete: (
      ...args: z.output<typeof remindersDeleteArgsSchema>
    ) => Promise<Result<z.output<typeof remindersDeleteDataSchema>>>
    recurrence: {
      retrieve: (
        ...args: z.output<typeof remindersRecurrenceRetrieveArgsSchema>
      ) => Promise<
        Result<z.output<typeof remindersRecurrenceRetrieveDataSchema>>
      >
      set: (
        ...args: z.output<typeof remindersRecurrenceSetArgsSchema>
      ) => Promise<Result<z.output<typeof remindersRecurrenceSetDataSchema>>>
      clear: (
        ...args: z.output<typeof remindersRecurrenceClearArgsSchema>
      ) => Promise<Result<z.output<typeof remindersRecurrenceClearDataSchema>>>
    }
  }
}

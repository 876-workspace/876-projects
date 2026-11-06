import { z } from 'zod'
import { timeRequest } from './request.js'
import type { TimeRuntime } from './runtime.js'
import {
  listSchema,
  timeEntrySchema,
  timesheetSchema,
  timesheetEventSchema,
  timePreferencesSchema,
  timeSummarySchema,
  type CreateTimeEntryInput,
  type CreateTimesheetInput,
  type StartTimerInput,
  type SummaryFilter,
  type TimeEntryListFilter,
  type TimesheetListFilter,
  type TransitionTimesheetInput,
  type UpdateTimeEntryInput,
  type UpdateTimePreferencesInput,
  type WorkerInput,
} from '@876/projects/shared/time/types'

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}`
}

function query(input: Record<string, unknown>) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(input))
    if (value !== undefined) params.set(key, String(value))
  const encoded = params.toString()
  return encoded ? `?${encoded}` : ''
}

export function createEntriesResource(runtime: TimeRuntime) {
  return {
    list(organizationId: string, filter: TimeEntryListFilter = {}) {
      return timeRequest(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/entries${query(filter)}`,
        },
        listSchema(timeEntrySchema)
      )
    },
    retrieve(organizationId: string, entryId: string) {
      return timeRequest(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/entries/${encodeURIComponent(entryId)}`,
        },
        timeEntrySchema
      )
    },
    create(organizationId: string, input: CreateTimeEntryInput) {
      return timeRequest(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/entries`,
          body: input,
        },
        timeEntrySchema
      )
    },
    update(
      organizationId: string,
      entryId: string,
      input: UpdateTimeEntryInput
    ) {
      return timeRequest(
        runtime,
        {
          method: 'PATCH',
          path: `${root(organizationId)}/entries/${encodeURIComponent(entryId)}`,
          body: input,
        },
        timeEntrySchema
      )
    },
    delete(
      organizationId: string,
      entryId: string,
      input: { deletionReason?: string } = {}
    ) {
      return timeRequest(
        runtime,
        {
          method: 'DELETE',
          path: `${root(organizationId)}/entries/${encodeURIComponent(entryId)}`,
          body: input,
        },
        z.object({
          object: z.literal('time-entry'),
          id: z.string(),
          deleted: z.literal(true),
        })
      )
    },
  }
}

export function createTimersResource(runtime: TimeRuntime) {
  const timerSchema = timeEntrySchema.nullable()
  return {
    retrieve(organizationId: string, input: WorkerInput = {}) {
      return timeRequest(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/timers/current${query(input)}`,
        },
        timerSchema
      )
    },
    start(organizationId: string, input: StartTimerInput = {}) {
      return timeRequest(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/timers/start`,
          body: input,
        },
        z.object({
          stopped: timeEntrySchema.nullable(),
          started: timeEntrySchema,
        })
      )
    },
    stop(organizationId: string, input: WorkerInput = {}) {
      return timeRequest(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/timers/stop`,
          body: input,
        },
        timeEntrySchema
      )
    },
    discard(organizationId: string, input: WorkerInput = {}) {
      return timeRequest(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/timers/discard`,
          body: input,
        },
        z.object({
          object: z.literal('time-entry'),
          id: z.string(),
          deleted: z.literal(true),
        })
      )
    },
  }
}

export function createTimesheetsResource(runtime: TimeRuntime) {
  return {
    list(organizationId: string, filter: TimesheetListFilter = {}) {
      return timeRequest(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/timesheets${query(filter)}`,
        },
        listSchema(timesheetSchema)
      )
    },
    retrieve(organizationId: string, timesheetId: string) {
      return timeRequest(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/timesheets/${encodeURIComponent(timesheetId)}`,
        },
        timesheetSchema
      )
    },
    create(organizationId: string, input: CreateTimesheetInput) {
      return timeRequest(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/timesheets`,
          body: input,
        },
        timesheetSchema
      )
    },
    submit: transition(runtime, 'submit'),
    recall: transition(runtime, 'recall'),
    approve: transition(runtime, 'approve'),
    reject: transition(runtime, 'reject'),
  }
}

function transition(runtime: TimeRuntime, action: string) {
  return (
    organizationId: string,
    timesheetId: string,
    input: TransitionTimesheetInput = {}
  ) =>
    timeRequest(
      runtime,
      {
        method: 'POST',
        path: `${root(organizationId)}/timesheets/${encodeURIComponent(timesheetId)}/${action}`,
        body: input,
      },
      timesheetSchema
    )
}

export function createTimesheetEventsResource(runtime: TimeRuntime) {
  return {
    list(organizationId: string, timesheetId: string) {
      return timeRequest(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/timesheets/${encodeURIComponent(timesheetId)}/events`,
        },
        listSchema(timesheetEventSchema)
      )
    },
  }
}

export function createSummariesResource(runtime: TimeRuntime) {
  return {
    retrieve(organizationId: string, filter: SummaryFilter) {
      return timeRequest(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/summaries${query(filter)}`,
        },
        timeSummarySchema
      )
    },
  }
}

export function createPreferencesResource(runtime: TimeRuntime) {
  return {
    retrieve(organizationId: string) {
      return timeRequest(
        runtime,
        { method: 'GET', path: `${root(organizationId)}/preferences` },
        timePreferencesSchema
      )
    },
    update(organizationId: string, input: UpdateTimePreferencesInput) {
      return timeRequest(
        runtime,
        {
          method: 'PATCH',
          path: `${root(organizationId)}/preferences`,
          body: input,
        },
        timePreferencesSchema
      )
    },
  }
}

export function composeTimeClient(runtime: TimeRuntime) {
  return {
    entries: createEntriesResource(runtime),
    timers: createTimersResource(runtime),
    timesheets: createTimesheetsResource(runtime),
    timesheetEvents: createTimesheetEventsResource(runtime),
    summaries: createSummariesResource(runtime),
    preferences: createPreferencesResource(runtime),
  }
}

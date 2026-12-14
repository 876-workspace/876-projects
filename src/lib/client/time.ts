'use client'

import type { Deleted } from '@876/projects/contracts'
import type { TimeEntry, Timesheet } from '@876/projects/shared/time/index'

import { request } from './request.js'

import type { CreateTimeEntryParams, TimeEntryProjectOption, UpdateTimeEntryParams } from '@/types/time'

function jsonInit(method: 'POST' | 'PATCH', payload?: unknown): RequestInit {
  return {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload ?? {}),
  }
}

function entryRoot(timeEntryId: string) {
  return `/api/time-entries/${encodeURIComponent(timeEntryId)}`
}

function timesheetAction(timesheetId: string, action: string) {
  return `/api/timesheets/${encodeURIComponent(timesheetId)}/${action}`
}

export type TimerStartResult = { stopped: TimeEntry | null; started: TimeEntry }

export const timeClient = {
  projects() {
    return request<TimeEntryProjectOption[]>('/api/timer/projects', { method: 'GET' })
  },
  currentTimer() {
    return request<TimeEntry | null>('/api/timer', { method: 'GET' })
  },
  createEntry(params: CreateTimeEntryParams) {
    return request<TimeEntry>('/api/time-entries', jsonInit('POST', params))
  },
  updateEntry(timeEntryId: string, params: UpdateTimeEntryParams) {
    return request<TimeEntry>(entryRoot(timeEntryId), jsonInit('PATCH', params))
  },
  deleteEntry(timeEntryId: string) {
    return request<Deleted>(entryRoot(timeEntryId), { method: 'DELETE' })
  },
  startTimer(params: {
    projectId: string
    issueId?: string
    note?: string | null
  }) {
    return request<TimerStartResult>(
      '/api/timer/start',
      jsonInit('POST', params)
    )
  },
  stopTimer() {
    return request<TimeEntry>('/api/timer/stop', jsonInit('POST'))
  },
  discardTimer() {
    return request<Deleted>('/api/timer/discard', jsonInit('POST'))
  },
  createTimesheet(params: {
    periodStart: number
    periodEnd: number
    note?: string | null
  }) {
    return request<Timesheet>('/api/timesheets', jsonInit('POST', params))
  },
  submitTimesheet(timesheetId: string) {
    return request<Timesheet>(
      timesheetAction(timesheetId, 'submit'),
      jsonInit('POST')
    )
  },
  recallTimesheet(timesheetId: string) {
    return request<Timesheet>(
      timesheetAction(timesheetId, 'recall'),
      jsonInit('POST')
    )
  },
  approveTimesheet(timesheetId: string, note?: string | null) {
    return request<Timesheet>(
      timesheetAction(timesheetId, 'approve'),
      jsonInit('POST', { note: note ?? null })
    )
  },
  rejectTimesheet(timesheetId: string, note: string) {
    return request<Timesheet>(
      timesheetAction(timesheetId, 'reject'),
      jsonInit('POST', { note })
    )
  },
}

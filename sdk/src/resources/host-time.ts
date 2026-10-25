import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import * as contracts from '../host-contracts/time.js'
import { contextHeaders, type HostContext } from './host-context.js'

export function createTimeOperations(
  runtime: Runtime,
  context: HostContext = {}
): contracts.TimeOperations {
  return {
    entries: {
      list: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/time/entries/list',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.entriesListDataSchema
        ),
      retrieve: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/time/entries/retrieve',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.entriesRetrieveDataSchema
        ),
      create: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/time/entries/create',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.entriesCreateDataSchema
        ),
      update: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/time/entries/update',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.entriesUpdateDataSchema
        ),
      delete: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/time/entries/delete',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.entriesDeleteDataSchema
        ),
    },
    timers: {
      retrieve: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/time/timers/retrieve',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.timersRetrieveDataSchema
        ),
      start: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/time/timers/start',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.timersStartDataSchema
        ),
      stop: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/time/timers/stop',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.timersStopDataSchema
        ),
      discard: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/time/timers/discard',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.timersDiscardDataSchema
        ),
    },
    timesheets: {
      list: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/time/timesheets/list',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.timesheetsListDataSchema
        ),
      retrieve: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/time/timesheets/retrieve',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.timesheetsRetrieveDataSchema
        ),
      create: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/time/timesheets/create',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.timesheetsCreateDataSchema
        ),
      submit: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/time/timesheets/submit',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.timesheetsSubmitDataSchema
        ),
      recall: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/time/timesheets/recall',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.timesheetsRecallDataSchema
        ),
      approve: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/time/timesheets/approve',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.timesheetsApproveDataSchema
        ),
      reject: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/time/timesheets/reject',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.timesheetsRejectDataSchema
        ),
    },
    timesheetEvents: {
      list: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/time/timesheet-events/list',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.timesheetEventsListDataSchema
        ),
    },
    summaries: {
      retrieve: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/time/summaries/retrieve',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.summariesRetrieveDataSchema
        ),
    },
  }
}
